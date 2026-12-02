import type {
  CheckItem,
  DiagnosticInput,
  DiagnosticResponse,
  JobCard,
  JobStatus,
  Likelihood,
  PossibleCause,
} from '../types/workshop';

export const ADVISORY_DISCLAIMER =
  'Unconfirmed Possibilities Only — AI is an advisory workshop assistant. Always verify with physical inspection, manufacturer guidance, or a qualified technician.';

const LIKELIHOOD_ORDER: Record<Likelihood, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

export function normalizeLikelihood(value: unknown): Likelihood {
  if (typeof value === 'string') {
    const clean = value.trim().toLowerCase();
    if (clean === 'high') return 'High';
    if (clean === 'medium') return 'Medium';
    if (clean === 'low') return 'Low';
  }
  return 'Medium';
}

export function sortCausesByLikelihood(causes: PossibleCause[]): PossibleCause[] {
  return [...causes].sort(
    (a, b) =>
      LIKELIHOOD_ORDER[normalizeLikelihood(a.likelihood)] -
      LIKELIHOOD_ORDER[normalizeLikelihood(b.likelihood)],
  );
}

export function parseDiagnosticResponse(raw: unknown): DiagnosticResponse {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const clarifying_questions = Array.isArray(data.clarifying_questions)
    ? data.clarifying_questions
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
        .slice(0, 3)
    : [];

  const rawCauses = Array.isArray(data.possible_causes) ? data.possible_causes : [];
  const possible_causes: PossibleCause[] = sortCausesByLikelihood(
    rawCauses
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        cause:
          typeof item.cause === 'string' && item.cause.trim()
            ? item.cause.trim()
            : 'Possible inspection area',
        likelihood: normalizeLikelihood(item.likelihood),
        why:
          typeof item.why === 'string' && item.why.trim()
            ? item.why.trim()
            : 'May relate to the symptom described; physical check required.',
        checks: Array.isArray(item.checks)
          ? item.checks
              .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
              .map((c) => c.trim())
          : [],
      })),
  );

  const safe_checklist = Array.isArray(data.safe_checklist)
    ? data.safe_checklist
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  const needs_professional = Array.isArray(data.needs_professional)
    ? data.needs_professional
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  const rawDisclaimer = typeof data.disclaimer === 'string' ? data.disclaimer.trim() : '';

  return {
    needs_clarification: Boolean(data.needs_clarification) && clarifying_questions.length > 0,
    clarifying_questions,
    possible_causes,
    safe_checklist,
    needs_professional,
    disclaimer: rawDisclaimer || ADVISORY_DISCLAIMER,
  };
}

export interface JobCounts {
  newCount: number;
  inProgress: number;
  waitingForParts: number;
  activeTotal: number;
  completed: number;
  total: number;
}

export function computeJobCounts(jobCards: JobCard[]): JobCounts {
  let newCount = 0;
  let inProgress = 0;
  let waitingForParts = 0;
  let completed = 0;

  for (const job of jobCards) {
    if (job.status === 'New') newCount += 1;
    else if (job.status === 'In Progress') inProgress += 1;
    else if (job.status === 'Waiting for Parts') waitingForParts += 1;
    else if (job.status === 'Completed') completed += 1;
  }

  return {
    newCount,
    inProgress,
    waitingForParts,
    activeTotal: newCount + inProgress + waitingForParts,
    completed,
    total: jobCards.length,
  };
}

export function validateSymptomInput(input: DiagnosticInput): string[] {
  const missing: string[] = [];
  if (!input.make.trim() && !input.model.trim()) {
    missing.push('Make & Model');
  }
  if (!input.complaint.trim()) {
    missing.push('Customer Complaint');
  }
  return missing;
}

export function formatVehicleSummary(input: {
  year?: string;
  make?: string;
  model?: string;
  vehicleType?: string;
  engineType?: string;
  engineSpec?: string;
}): string {
  const title = [input.year, input.make, input.model]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');
  const engine = [input.engineSpec, input.engineType]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');
  const specs = [engine, input.vehicleType]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' · ');

  if (title && specs) return `${title} (${specs})`;
  return title || specs || 'Vehicle details not specified';
}

export function collectUniqueChecks(
  analysis: DiagnosticResponse,
  checkedLabels: Record<string, boolean> = {},
): CheckItem[] {
  const seen = new Set<string>();
  const checks: CheckItem[] = [];

  const addLabel = (raw: string) => {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      checks.push({
        id: `chk-${checks.length + 1}-${key.slice(0, 12).replace(/[^a-z0-9]/g, '')}`,
        label: clean,
        done: Boolean(checkedLabels[clean]),
      });
    }
  };

  analysis.safe_checklist.forEach(addLabel);
  if (checks.length < 4) {
    for (const cause of analysis.possible_causes) {
      for (const item of cause.checks) {
        if (checks.length >= 6) break;
        addLabel(item);
      }
      if (checks.length >= 6) break;
    }
  }

  return checks;
}

export function generateNextJobId(existingJobs: JobCard[]): string {
  let maxNum = 1000;
  for (const job of existingJobs) {
    const match = /^JOB-(\d+)$/i.exec((job.jobId || '').trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `JOB-${maxNum + 1}`;
}

export function createJobCardFromDiagnostic(params: {
  id: string;
  jobId: string;
  customerName: string;
  contact: string;
  diagnosticInput: DiagnosticInput;
  checks: CheckItem[];
  confirmedNotes: string;
  partsUsed?: string[];
  status?: JobStatus;
  nowIso?: string;
}): JobCard {
  const timestamp = params.nowIso ?? new Date().toISOString();
  return {
    id: params.id,
    jobId: params.jobId,
    customerName: params.customerName.trim(),
    contact: params.contact.trim(),
    vehicleType: params.diagnosticInput.vehicleType,
    make: params.diagnosticInput.make.trim(),
    model: params.diagnosticInput.model.trim(),
    year: params.diagnosticInput.year.trim(),
    engineType: params.diagnosticInput.engineType,
    engineSpec: params.diagnosticInput.engineSpec.trim(),
    complaint: params.diagnosticInput.complaint.trim(),
    whenOccurs: params.diagnosticInput.whenOccurs.trim(),
    checks: params.checks.map((c, idx) => ({
      id: c.id || `chk-${Date.now()}-${idx}`,
      label: c.label.trim(),
      done: Boolean(c.done),
    })),
    confirmedNotes: params.confirmedNotes.trim(),
    partsUsed: (params.partsUsed ?? []).map((p) => p.trim()).filter(Boolean),
    status: params.status ?? 'New',
    date: timestamp.slice(0, 10),
    updatedAt: timestamp,
    isSample: false,
  };
}

export function mergeDiagnosticIntoJobCard(
  existing: JobCard,
  params: {
    diagnosticInput: DiagnosticInput;
    checks: CheckItem[];
    confirmedNotes: string;
    partsUsed?: string[];
    status?: JobStatus;
    nowIso?: string;
  },
): JobCard {
  const existingByLabel = new Map<string, CheckItem>();
  existing.checks.forEach((c) => {
    existingByLabel.set(c.label.trim().toLowerCase(), { ...c });
  });

  params.checks.forEach((incoming, idx) => {
    const key = incoming.label.trim().toLowerCase();
    if (!key) return;
    const prev = existingByLabel.get(key);
    if (prev) {
      prev.done = prev.done || incoming.done;
    } else {
      existingByLabel.set(key, {
        id: incoming.id || `chk-merge-${Date.now()}-${idx}`,
        label: incoming.label.trim(),
        done: Boolean(incoming.done),
      });
    }
  });

  const mergedNotes = params.confirmedNotes.trim()
    ? existing.confirmedNotes.trim()
      ? `${existing.confirmedNotes.trim()}\n${params.confirmedNotes.trim()}`
      : params.confirmedNotes.trim()
    : existing.confirmedNotes;

  const partSet = new Set(existing.partsUsed.map((p) => p.trim()).filter(Boolean));
  for (const part of params.partsUsed ?? []) {
    if (part.trim()) partSet.add(part.trim());
  }

  return {
    ...existing,
    vehicleType: params.diagnosticInput.vehicleType || existing.vehicleType,
    make: params.diagnosticInput.make.trim() || existing.make,
    model: params.diagnosticInput.model.trim() || existing.model,
    year: params.diagnosticInput.year.trim() || existing.year,
    engineType: params.diagnosticInput.engineType || existing.engineType,
    engineSpec: params.diagnosticInput.engineSpec.trim() || existing.engineSpec,
    complaint: params.diagnosticInput.complaint.trim() || existing.complaint,
    whenOccurs: params.diagnosticInput.whenOccurs.trim() || existing.whenOccurs,
    checks: Array.from(existingByLabel.values()),
    confirmedNotes: mergedNotes,
    partsUsed: Array.from(partSet),
    status: params.status ?? existing.status,
    updatedAt: params.nowIso ?? new Date().toISOString(),
  };
}

export function filterJobCards(
  jobCards: JobCard[],
  query: string,
  statusFilter: JobStatus | 'All' = 'All',
): JobCard[] {
  const normalized = query.trim().toLowerCase();
  return [...jobCards]
    .filter((job) => (statusFilter === 'All' ? true : job.status === statusFilter))
    .filter((job) => {
      if (!normalized) return true;
      const haystack = [
        job.jobId,
        job.customerName,
        job.contact,
        job.make,
        job.model,
        `${job.make} ${job.model}`,
        job.year,
        job.vehicleType,
        job.engineType,
        job.complaint,
        job.confirmedNotes,
        job.partsUsed.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalized);
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function buildZapierPayload(jobCard: JobCard, summary: string) {
  return {
    event: 'mechanicai_customer_update',
    jobId: jobCard.jobId,
    customerName: jobCard.customerName,
    contact: jobCard.contact,
    vehicle: formatVehicleSummary(jobCard),
    status: jobCard.status,
    complaint: jobCard.complaint,
    confirmedNotes: jobCard.confirmedNotes,
    partsUsed: jobCard.partsUsed,
    summary: summary.trim(),
    sentAt: new Date().toISOString(),
  };
}

export function formatDisplayDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr || 'Recent';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
