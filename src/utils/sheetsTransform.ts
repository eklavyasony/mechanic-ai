import type { EngineType, JobCard, JobStatus, VehicleType } from '../types/workshop';
import { generateNextJobId } from './workshopLogic';

export const SHEET_HEADERS = [
  'Job ID',
  'Date',
  'Status',
  'Customer Name',
  'Contact',
  'Vehicle Type',
  'Make',
  'Model',
  'Year',
  'Engine Type',
  'Engine Spec',
  'Original Complaint',
  'When It Occurs',
  'Confirmed Inspection Notes',
  'Parts Used',
  'Checks Verified',
] as const;

const VALID_VEHICLE_TYPES = new Set<VehicleType>(['Bike', 'Car', 'Scooter']);
const VALID_ENGINE_TYPES = new Set<EngineType>(['Petrol', 'Diesel', 'Electric']);
const VALID_STATUSES = new Set<JobStatus>(['New', 'In Progress', 'Waiting for Parts', 'Completed']);

export function quoteSheetTabName(tabName: string): string {
  const clean = tabName.trim() || 'Sheet1';
  return `'${clean.replace(/'/g, "''")}'`;
}

export function jobCardsToSheetRows(jobs: JobCard[]): string[][] {
  const rows: string[][] = [[...SHEET_HEADERS]];

  for (const job of jobs) {
    const checksSummary = job.checks
      .filter((c) => c.done)
      .map((c) => c.label)
      .join(' | ');

    rows.push([
      job.jobId,
      job.date,
      job.status,
      job.customerName,
      job.contact,
      job.vehicleType,
      job.make,
      job.model,
      job.year,
      job.engineType,
      job.engineSpec,
      job.complaint,
      job.whenOccurs,
      job.confirmedNotes,
      job.partsUsed.join(', '),
      checksSummary,
    ]);
  }

  return rows;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseVehicleType(raw: string): VehicleType {
  const trimmed = raw.trim();
  if (VALID_VEHICLE_TYPES.has(trimmed as VehicleType)) {
    return trimmed as VehicleType;
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('bike') || lower.includes('motor')) return 'Bike';
  if (lower.includes('car') || lower.includes('suv') || lower.includes('sedan')) return 'Car';
  return 'Scooter';
}

function parseEngineType(raw: string): EngineType {
  const trimmed = raw.trim();
  if (VALID_ENGINE_TYPES.has(trimmed as EngineType)) {
    return trimmed as EngineType;
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('diesel')) return 'Diesel';
  if (lower.includes('elec') || lower.includes('ev')) return 'Electric';
  return 'Petrol';
}

function parseStatus(raw: string): JobStatus {
  const trimmed = raw.trim();
  if (VALID_STATUSES.has(trimmed as JobStatus)) {
    return trimmed as JobStatus;
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('complete') || lower.includes('done')) return 'Completed';
  if (lower.includes('wait') || lower.includes('part')) return 'Waiting for Parts';
  if (lower.includes('progress') || lower.includes('work')) return 'In Progress';
  return 'New';
}

export function sheetRowsToJobCards(
  rows: string[][],
  existingJobs: JobCard[],
  nowIso = new Date().toISOString(),
): JobCard[] {
  if (!Array.isArray(rows) || rows.length < 2) {
    return [];
  }

  const headerRow = rows[0].map((cell) => normalizeHeader(String(cell ?? '')));
  const findCol = (aliases: string[], fallbackIndex: number): number => {
    for (const alias of aliases) {
      const idx = headerRow.indexOf(alias);
      if (idx !== -1) return idx;
    }
    return fallbackIndex;
  };

  const colJobId = findCol(['jobid', 'id'], 0);
  const colDate = findCol(['date', 'visitdate'], 1);
  const colStatus = findCol(['status', 'jobstatus'], 2);
  const colCustomer = findCol(['customername', 'customer', 'owner'], 3);
  const colContact = findCol(['contact', 'phoneemail', 'phone', 'email'], 4);
  const colVehicleType = findCol(['vehicletype', 'type'], 5);
  const colMake = findCol(['make', 'brand'], 6);
  const colModel = findCol(['model'], 7);
  const colYear = findCol(['year'], 8);
  const colEngineType = findCol(['enginetype', 'engine', 'fueltype'], 9);
  const colEngineSpec = findCol(['enginespec', 'enginesize', 'cc'], 10);
  const colComplaint = findCol(['originalcomplaint', 'complaint', 'symptom'], 11);
  const colWhenOccurs = findCol(['whenitoccurs', 'whenoccurs', 'when'], 12);
  const colNotes = findCol(['confirmedinspectionnotes', 'confirmednotes', 'notes', 'findings'], 13);
  const colParts = findCol(['partsused', 'parts'], 14);
  const colChecks = findCol(['checksverified', 'checks', 'checksdone'], 15);

  const imported: JobCard[] = [];
  const runningJobs = [...existingJobs];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    const getCell = (idx: number) => String(row[idx] ?? '').trim();
    const customerName = getCell(colCustomer);
    const complaint = getCell(colComplaint);
    if (!customerName || !complaint) continue;

    const rawJobId = getCell(colJobId).toUpperCase();
    const jobId = rawJobId || generateNextJobId(runningJobs);

    const partsUsed = getCell(colParts)
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    const checks = getCell(colChecks)
      .split('|')
      .map((label, idx) => ({
        id: `sheet-chk-${i}-${idx + 1}`,
        label: label.trim(),
        done: true,
      }))
      .filter((c) => c.label.length > 0);

    const card: JobCard = {
      id: `job-sheet-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      jobId,
      customerName,
      contact: getCell(colContact),
      vehicleType: parseVehicleType(getCell(colVehicleType)),
      make: getCell(colMake),
      model: getCell(colModel),
      year: getCell(colYear),
      engineType: parseEngineType(getCell(colEngineType)),
      engineSpec: getCell(colEngineSpec),
      complaint,
      whenOccurs: getCell(colWhenOccurs),
      checks,
      confirmedNotes: getCell(colNotes),
      partsUsed,
      status: parseStatus(getCell(colStatus)),
      date: getCell(colDate) || nowIso.slice(0, 10),
      updatedAt: nowIso,
      isSample: false,
    };

    imported.push(card);
    runningJobs.push(card);
  }

  return imported;
}
