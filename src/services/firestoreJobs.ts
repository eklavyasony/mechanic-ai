import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db } from '../lib/googleAuth';
import type { EngineType, JobCard, JobStatus, VehicleType } from '../types/workshop';
import { createInitialSampleJobCards } from '../data/demoData';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const VALID_VEHICLE_TYPES = new Set<VehicleType>(['Bike', 'Car', 'Scooter']);
const VALID_ENGINE_TYPES = new Set<EngineType>(['Petrol', 'Diesel', 'Electric']);
const VALID_STATUSES = new Set<JobStatus>(['New', 'In Progress', 'Waiting for Parts', 'Completed']);

function sanitizeDocId(raw: string, fallbackPrefix = 'job'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function sanitizeJobId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32);
  return cleaned || `JOB-${Math.floor(1000 + Math.random() * 9000)}`;
}

function buildSanitizedJobFields(card: JobCard) {
  const vehicleType: VehicleType = VALID_VEHICLE_TYPES.has(card.vehicleType)
    ? card.vehicleType
    : 'Scooter';
  const engineType: EngineType = VALID_ENGINE_TYPES.has(card.engineType)
    ? card.engineType
    : 'Petrol';
  const status: JobStatus = VALID_STATUSES.has(card.status) ? card.status : 'New';

  const checks = (Array.isArray(card.checks) ? card.checks : [])
    .slice(0, 30)
    .map((c, idx) => ({
      id: sanitizeDocId(String(c.id || `chk-${idx + 1}`), 'chk').slice(0, 64),
      label: String(c.label || '').trim().slice(0, 240),
      done: Boolean(c.done),
    }))
    .filter((c) => c.label.length > 0);

  const partsUsed = (Array.isArray(card.partsUsed) ? card.partsUsed : [])
    .slice(0, 30)
    .map((p) => String(p || '').trim().slice(0, 120))
    .filter(Boolean);

  return {
    customerName: (card.customerName || 'Customer').trim().slice(0, 120) || 'Customer',
    contact: (card.contact || '').trim().slice(0, 160),
    vehicleType,
    make: (card.make || '').trim().slice(0, 80),
    model: (card.model || '').trim().slice(0, 80),
    year: (card.year || '').trim().slice(0, 12),
    engineType,
    engineSpec: (card.engineSpec || '').trim().slice(0, 40),
    complaint: (card.complaint || 'General inspection').trim().slice(0, 1000) || 'General inspection',
    whenOccurs: (card.whenOccurs || '').trim().slice(0, 240),
    checks,
    confirmedNotes: (card.confirmedNotes || '').trim().slice(0, 2000),
    partsUsed,
    status,
    date: (card.date || new Date().toISOString().slice(0, 10)).trim().slice(0, 20),
    isSample: Boolean(card.isSample),
  };
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email || 'Workshop Mechanic').slice(0, 120);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserJobCards(
  uid: string,
  onData: (jobs: JobCard[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const colPath = `users/${uid}/jobCards`;
  const q = query(collection(db, 'users', uid, 'jobCards'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const parsed: JobCard[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const updatedAt =
          d.updatedAt instanceof Timestamp
            ? d.updatedAt.toDate().toISOString()
            : typeof d.updatedAt === 'string'
              ? d.updatedAt
              : new Date().toISOString();

        return {
          id: docSnap.id,
          jobId: String(d.jobId || docSnap.id),
          customerName: String(d.customerName || ''),
          contact: String(d.contact || ''),
          vehicleType: VALID_VEHICLE_TYPES.has(d.vehicleType) ? d.vehicleType : 'Scooter',
          make: String(d.make || ''),
          model: String(d.model || ''),
          year: String(d.year || ''),
          engineType: VALID_ENGINE_TYPES.has(d.engineType) ? d.engineType : 'Petrol',
          engineSpec: String(d.engineSpec || ''),
          complaint: String(d.complaint || ''),
          whenOccurs: String(d.whenOccurs || ''),
          checks: Array.isArray(d.checks) ? d.checks : [],
          confirmedNotes: String(d.confirmedNotes || ''),
          partsUsed: Array.isArray(d.partsUsed) ? d.partsUsed : [],
          status: VALID_STATUSES.has(d.status) ? d.status : 'New',
          date: String(d.date || updatedAt.slice(0, 10)),
          updatedAt,
          isSample: Boolean(d.isSample),
        };
      });

      parsed.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(parsed);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function createCloudJobCard(uid: string, card: JobCard): Promise<void> {
  const docId = sanitizeDocId(card.id, 'job');
  const path = `users/${uid}/jobCards/${docId}`;
  const fields = buildSanitizedJobFields(card);

  try {
    await setDoc(doc(db, 'users', uid, 'jobCards', docId), {
      id: docId,
      ownerId: uid,
      jobId: sanitizeJobId(card.jobId),
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudJobCard(uid: string, card: JobCard): Promise<void> {
  const docId = sanitizeDocId(card.id, 'job');
  const path = `users/${uid}/jobCards/${docId}`;
  const fields = buildSanitizedJobFields(card);

  try {
    await updateDoc(doc(db, 'users', uid, 'jobCards', docId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudJobCard(uid: string, cardId: string): Promise<void> {
  const docId = sanitizeDocId(cardId, 'job');
  const path = `users/${uid}/jobCards/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'jobCards', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedCloudSampleJobCards(uid: string): Promise<void> {
  const samples = createInitialSampleJobCards();
  const batch = writeBatch(db);
  for (const sample of samples) {
    const docId = sanitizeDocId(sample.id, 'sample');
    const fields = buildSanitizedJobFields(sample);
    batch.set(doc(db, 'users', uid, 'jobCards', docId), {
      id: docId,
      ownerId: uid,
      jobId: sanitizeJobId(sample.jobId),
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/jobCards`);
  }
}

export async function resetCloudSampleJobCards(uid: string, existingIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  for (const id of existingIds) {
    const docId = sanitizeDocId(id, 'job');
    batch.delete(doc(db, 'users', uid, 'jobCards', docId));
  }
  const samples = createInitialSampleJobCards();
  for (const sample of samples) {
    const docId = sanitizeDocId(sample.id, 'sample');
    const fields = buildSanitizedJobFields(sample);
    batch.set(doc(db, 'users', uid, 'jobCards', docId), {
      id: docId,
      ownerId: uid,
      jobId: sanitizeJobId(sample.jobId),
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/jobCards`);
  }
}
