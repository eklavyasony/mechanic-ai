import type {
  ChatMessage,
  DiagnosticInput,
  DiagnosticResponse,
  JobCard,
} from '../types/workshop';
import { buildZapierPayload, parseDiagnosticResponse } from '../utils/workshopLogic';

const REQUEST_TIMEOUT_MS = 35000;

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        typeof payload?.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : 'Something went wrong while contacting MechanicAI. Please try again.';
      const err = new Error(msg) as Error & { configured?: boolean };
      if (typeof payload?.configured === 'boolean') {
        err.configured = payload.configured;
      }
      throw err;
    }

    return payload as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The request took too long. Please check your connection and tap Retry.');
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error('Could not reach MechanicAI right now. Please tap Retry.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchHealth(): Promise<{ ok: boolean; zapierConfigured: boolean }> {
  return requestJson('/api/health', { method: 'GET' });
}

export async function fetchJobCards(): Promise<JobCard[]> {
  const data = await requestJson<{ jobs: JobCard[] }>('/api/jobs', { method: 'GET' });
  return Array.isArray(data.jobs) ? data.jobs : [];
}

export async function createJobCardApi(job: JobCard): Promise<JobCard[]> {
  const data = await requestJson<{ jobs: JobCard[] }>('/api/jobs', {
    method: 'POST',
    body: JSON.stringify(job),
  });
  return data.jobs;
}

export async function updateJobCardApi(job: JobCard): Promise<JobCard[]> {
  const data = await requestJson<{ jobs: JobCard[] }>(`/api/jobs/${encodeURIComponent(job.id)}`, {
    method: 'PUT',
    body: JSON.stringify(job),
  });
  return data.jobs;
}

export async function deleteJobCardApi(id: string): Promise<JobCard[]> {
  const data = await requestJson<{ jobs: JobCard[] }>(`/api/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return data.jobs;
}

export async function resetJobCardsApi(): Promise<JobCard[]> {
  const data = await requestJson<{ jobs: JobCard[] }>('/api/jobs/reset', {
    method: 'POST',
  });
  return data.jobs;
}

export async function requestDiagnosticGuidance(
  input: DiagnosticInput,
): Promise<DiagnosticResponse> {
  const raw = await requestJson<unknown>('/api/diagnose', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseDiagnosticResponse(raw);
}

export async function requestFollowupReply(params: {
  diagnosticInput: DiagnosticInput;
  initialAnalysis: DiagnosticResponse;
  history: ChatMessage[];
  question: string;
}): Promise<string> {
  const data = await requestJson<{ reply?: string }>('/api/followup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!data.reply || typeof data.reply !== 'string') {
    throw new Error('Received an empty follow-up response. Please tap Retry.');
  }
  return data.reply;
}

export async function requestCustomerSummary(jobCard: JobCard): Promise<string> {
  const data = await requestJson<{ summary?: string }>('/api/customer-summary', {
    method: 'POST',
    body: JSON.stringify({ jobCard }),
  });
  if (!data.summary || typeof data.summary !== 'string') {
    throw new Error('Received an empty summary. Please tap Retry.');
  }
  return data.summary;
}

export async function sendCustomerUpdateWebhook(
  jobCard: JobCard,
  summary: string,
): Promise<{ sent: boolean; sentAt: string; statusCode?: number }> {
  const payload = buildZapierPayload(jobCard, summary);
  return requestJson<{ sent: boolean; sentAt: string; statusCode?: number }>(
    '/api/send-customer-update',
    {
      method: 'POST',
      body: JSON.stringify({ payload }),
    },
  );
}
