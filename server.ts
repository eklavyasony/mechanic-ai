import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createInitialSampleJobCards } from './src/data/demoData';
import type { EngineType, JobCard, JobStatus, VehicleType } from './src/types/workshop';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

const DATA_DIR = path.resolve(__dirname, 'data');
const RECORDS_FILE = path.join(DATA_DIR, 'workshop-records.json');

const VALID_VEHICLE_TYPES = new Set<VehicleType>(['Bike', 'Car', 'Scooter']);
const VALID_ENGINE_TYPES = new Set<EngineType>(['Petrol', 'Diesel', 'Electric']);
const VALID_STATUSES = new Set<JobStatus>(['New', 'In Progress', 'Waiting for Parts', 'Completed']);

export const DIAGNOSTIC_SYSTEM_INSTRUCTION = [
  'You are MechanicAI, a strict advisory workshop diagnostic assistant for independent car, bike, and scooter mechanics.',
  'CORE SAFETY RULES:',
  '- You are strictly advisory. NEVER declare a confirmed fault, NEVER guarantee a diagnosis, and NEVER suggest bypassing safety systems.',
  '- NEVER give unsafe repair procedures (no fuel-system disassembly, brake-removal/hydraulic teardown, airbag handling, or high-voltage EV work). For risky or scanner-dependent areas, tell the mechanic to use specialized diagnostic tools or refer to a qualified technician.',
  '- Use plain, everyday workshop language. Do not invent part numbers, torque specifications, or manual citations.',
  '',
  '3-STEP WORKFLOW:',
  'Step 1 (Clarify): If key vehicle or symptom context is missing or vague, set needs_clarification to true and provide 2 to 3 short clarifying_questions.',
  'Step 2 (Analyse): List 3 to 4 possible_causes ranked from High to Low likelihood as Unconfirmed Possibilities, with a concise 1-sentence plain-language why and 2 short checks each.',
  'Step 3 (Verify): Provide 4 to 5 concise safe_checklist items for physical inspection, and 2 to 3 concise needs_professional items explaining when specialized diagnostic tools or a qualified technician are needed.',
  '',
  'Keep every string concise (1 short sentence max) for fast workshop reading on mobile.',
  'Always include a short 1-sentence advisory disclaimer stating these are unconfirmed possibilities only and not a final diagnosis.',
  'Respond ONLY in valid JSON matching the requested schema.',
].join('\n');

const FOLLOWUP_SYSTEM_INSTRUCTION =
  'You are MechanicAI, a strict advisory assistant for independent car, bike, and scooter mechanics. ' +
  'Respond in plain, everyday workshop language using short paragraphs or bullet points. ' +
  'NEVER declare a confirmed fault, guarantee a diagnosis, or suggest bypassing safety systems. ' +
  'NEVER provide unsafe repair instructions (no fuel-system disassembly, brake-removal, airbag, or high-voltage EV procedures); clearly recommend specialized diagnostic tools or a qualified technician when needed. ' +
  'If the mechanic answered your clarifying questions, provide a refined set of unconfirmed possibilities and safe physical inspection checks. ' +
  'Do not invent part numbers, torque values, or manual citations.';

const SUMMARY_SYSTEM_INSTRUCTION =
  'You are MechanicAI helping an independent mechanic write a clear, plain-language customer repair summary. ' +
  'Write in friendly, everyday language that any vehicle owner can understand (under 180 words). ' +
  'Include four clear plain-text sections: Reported Complaint, Confirmed Inspection Findings, Parts Used, and Recommended Next Steps. ' +
  'Only state mechanic-confirmed notes as confirmed findings — never declare unconfirmed AI guesses as confirmed faults, and never include unsafe DIY repair steps. ' +
  'Output clean plain text without markdown asterisks or code fences so it copies cleanly into SMS, WhatsApp, or email.';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getFriendlyErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 503,
      message: 'The AI service is unavailable due to API key setup. Please check Settings > Secrets and try again.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Too many AI requests right now. Please wait a few seconds and tap Retry.',
    };
  }
  return {
    status: 502,
    message: 'Could not reach the AI assistant right now. Please check your connection and tap Retry.',
  };
}

function isRetryableAiError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    raw.includes('api_key') ||
    raw.includes('permission_denied') ||
    raw.includes('403') ||
    raw.includes('400') ||
    raw.includes('invalid_argument')
  ) {
    return false;
  }
  return true;
}

async function generateWithRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  timeoutMs = 22000,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race<T>([
        fn(),
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error('AI request timed out')), timeoutMs);
        }),
      ]);
      return result;
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isRetryableAiError(err)) {
        throw err;
      }
      const delayMs = attempt * 800;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastError;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function ensureRecordsFile(): JobCard[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(RECORDS_FILE)) {
      const initial = createInitialSampleJobCards();
      fs.writeFileSync(RECORDS_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(RECORDS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as JobCard[];
    }
  } catch (err) {
    console.error('[records] Read error, falling back to sample records:', err);
  }
  const initial = createInitialSampleJobCards();
  try {
    fs.writeFileSync(RECORDS_FILE, JSON.stringify(initial, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return initial;
}

function writeRecordsFile(jobs: JobCard[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(RECORDS_FILE, JSON.stringify(jobs, null, 2), 'utf8');
}

function sanitizeJobPayload(body: Record<string, unknown>, existing?: JobCard): JobCard | null {
  const customerName = String(body.customerName ?? '').trim().slice(0, 120);
  const complaint = String(body.complaint ?? '').trim().slice(0, 1000);
  if (!customerName || !complaint) {
    return null;
  }

  const rawVehicleType = String(body.vehicleType ?? 'Scooter') as VehicleType;
  const vehicleType: VehicleType = VALID_VEHICLE_TYPES.has(rawVehicleType)
    ? rawVehicleType
    : 'Scooter';

  const rawEngineType = String(body.engineType ?? 'Petrol') as EngineType;
  const engineType: EngineType = VALID_ENGINE_TYPES.has(rawEngineType)
    ? rawEngineType
    : 'Petrol';

  const rawStatus = String(body.status ?? 'New') as JobStatus;
  const status: JobStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'New';

  const checks = Array.isArray(body.checks)
    ? body.checks
        .filter((c): c is { id?: unknown; label?: unknown; done?: unknown } => Boolean(c && typeof c === 'object'))
        .map((c, idx) => ({
          id: String(c.id || `chk-${Date.now()}-${idx}`).slice(0, 64),
          label: String(c.label || '').trim().slice(0, 240),
          done: Boolean(c.done),
        }))
        .filter((c) => c.label.length > 0)
        .slice(0, 30)
    : [];

  const partsUsed = Array.isArray(body.partsUsed)
    ? body.partsUsed
        .map((p) => String(p ?? '').trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 30)
    : [];

  const now = new Date().toISOString();
  return {
    id: existing?.id || String(body.id || `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).slice(0, 64),
    jobId: String(body.jobId || existing?.jobId || `JOB-${Math.floor(1000 + Math.random() * 9000)}`)
      .trim()
      .toUpperCase()
      .slice(0, 32),
    customerName,
    contact: String(body.contact ?? '').trim().slice(0, 160),
    vehicleType,
    make: String(body.make ?? '').trim().slice(0, 80),
    model: String(body.model ?? '').trim().slice(0, 80),
    year: String(body.year ?? '').trim().slice(0, 12),
    engineType,
    engineSpec: String(body.engineSpec ?? '').trim().slice(0, 40),
    complaint,
    whenOccurs: String(body.whenOccurs ?? '').trim().slice(0, 240),
    checks,
    confirmedNotes: String(body.confirmedNotes ?? '').trim().slice(0, 2000),
    partsUsed,
    status,
    date: String(body.date || existing?.date || now.slice(0, 10)).slice(0, 20),
    updatedAt: now,
    isSample: Boolean(body.isSample ?? existing?.isSample ?? false),
  };
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('[') ||
      host.endsWith('.local') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      zapierConfigured: Boolean(process.env.ZAPIER_WEBHOOK_URL && process.env.ZAPIER_WEBHOOK_URL.trim()),
    });
  });

  // Persistent Job Cards CRUD
  app.get('/api/jobs', (_req, res) => {
    const jobs = ensureRecordsFile();
    res.json({ jobs });
  });

  app.post('/api/jobs', (req, res) => {
    try {
      const jobs = ensureRecordsFile();
      const sanitized = sanitizeJobPayload((req.body ?? {}) as Record<string, unknown>);
      if (!sanitized) {
        res.status(400).json({ error: 'Customer name and original complaint are required.' });
        return;
      }
      const next = [sanitized, ...jobs];
      writeRecordsFile(next);
      res.status(201).json({ job: sanitized, jobs: next });
    } catch (err) {
      console.error('[POST /api/jobs] Error:', err);
      res.status(500).json({ error: 'Could not save the job card.' });
    }
  });

  app.put('/api/jobs/:id', (req, res) => {
    try {
      const jobs = ensureRecordsFile();
      const id = String(req.params.id || '');
      const existing = jobs.find((j) => j.id === id);
      if (!existing) {
        res.status(404).json({ error: 'Job card not found.' });
        return;
      }
      const sanitized = sanitizeJobPayload((req.body ?? {}) as Record<string, unknown>, existing);
      if (!sanitized) {
        res.status(400).json({ error: 'Customer name and original complaint are required.' });
        return;
      }
      const next = jobs.map((j) => (j.id === id ? sanitized : j));
      writeRecordsFile(next);
      res.json({ job: sanitized, jobs: next });
    } catch (err) {
      console.error('[PUT /api/jobs/:id] Error:', err);
      res.status(500).json({ error: 'Could not update the job card.' });
    }
  });

  app.delete('/api/jobs/:id', (req, res) => {
    try {
      const jobs = ensureRecordsFile();
      const id = String(req.params.id || '');
      const next = jobs.filter((j) => j.id !== id);
      writeRecordsFile(next);
      res.json({ jobs: next });
    } catch (err) {
      console.error('[DELETE /api/jobs/:id] Error:', err);
      res.status(500).json({ error: 'Could not delete the job card.' });
    }
  });

  app.post('/api/jobs/reset', (_req, res) => {
    try {
      const initial = createInitialSampleJobCards();
      writeRecordsFile(initial);
      res.json({ jobs: initial });
    } catch (err) {
      console.error('[POST /api/jobs/reset] Error:', err);
      res.status(500).json({ error: 'Could not reset sample records.' });
    }
  });

  // AI Diagnostic Guidance (Step 1 Clarify, Step 2 Analyse, Step 3 Verify)
  app.post('/api/diagnose', async (req, res) => {
    try {
      const { vehicleType, make, model, year, engineType, engineSpec, complaint, whenOccurs } =
        req.body ?? {};
      if (!complaint || typeof complaint !== 'string' || !complaint.trim()) {
        res.status(400).json({ error: 'Please describe the customer complaint before requesting guidance.' });
        return;
      }

      const ai = getAiClient();
      const prompt = [
        `Vehicle Type: ${String(vehicleType || 'Not specified').trim()}`,
        `Make: ${String(make || 'Not specified').trim()}`,
        `Model: ${String(model || 'Not specified').trim()}`,
        `Year: ${String(year || 'Not specified').trim()}`,
        `Engine Type: ${String(engineType || 'Not specified').trim()}${engineSpec ? ` (${String(engineSpec).trim()})` : ''}`,
        `Customer Complaint: ${complaint.trim()}`,
        `When It Occurs: ${String(whenOccurs || 'Not specified').trim()}`,
        '',
        'Follow the 3-step workshop workflow strictly:',
        '1) If key details are missing or vague, set needs_clarification=true and include 2-3 targeted clarifying_questions.',
        '2) Provide ranked possible_causes labeled as unconfirmed possibilities with plain-language reasons.',
        '3) Provide a safe physical inspection safe_checklist and clear needs_professional warnings (never suggest bypassing safety systems or unsafe fuel/brake/airbag/high-voltage steps).',
      ].join('\n');

      const parsed = await generateWithRetry(async () => {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: DIAGNOSTIC_SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                needs_clarification: { type: Type.BOOLEAN },
                clarifying_questions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                possible_causes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      cause: { type: Type.STRING },
                      likelihood: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                      why: { type: Type.STRING },
                      checks: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ['cause', 'likelihood', 'why', 'checks'],
                  },
                },
                safe_checklist: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                needs_professional: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                disclaimer: { type: Type.STRING },
              },
              required: [
                'needs_clarification',
                'clarifying_questions',
                'possible_causes',
                'safe_checklist',
                'needs_professional',
                'disclaimer',
              ],
            },
          },
        });

        const text = extractJsonText(response.text ?? '');
        if (!text) {
          throw new Error('Empty AI diagnostic response');
        }
        return JSON.parse(text);
      });

      res.json(parsed);
    } catch (err) {
      console.error('[/api/diagnose] Error:', err);
      const friendly = getFriendlyErrorMessage(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Follow-up Clarification / Inspection Q&A
  app.post('/api/followup', async (req, res) => {
    try {
      const { diagnosticInput, initialAnalysis, history, question } = req.body ?? {};
      if (!question || typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Please type a follow-up answer or question.' });
        return;
      }

      const ai = getAiClient();
      const contextSummary = [
        'CURRENT WORKSHOP CASE CONTEXT:',
        `Vehicle: ${diagnosticInput?.year || ''} ${diagnosticInput?.make || ''} ${diagnosticInput?.model || ''} (${diagnosticInput?.vehicleType || 'Vehicle'}, ${diagnosticInput?.engineType || ''} ${diagnosticInput?.engineSpec || ''})`,
        `Customer Complaint: ${diagnosticInput?.complaint || 'Not specified'}`,
        `When It Occurs: ${diagnosticInput?.whenOccurs || 'Not specified'}`,
        '',
        'INITIAL ADVISORY GUIDANCE ALREADY SHOWN TO MECHANIC:',
        JSON.stringify(initialAnalysis || {}),
      ].join('\n');

      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
        { role: 'user', parts: [{ text: contextSummary }] },
        {
          role: 'model',
          parts: [
            {
              text: 'Understood. I have the vehicle details, customer complaint, and initial unconfirmed inspection guidance ready. What did you observe or want to clarify?',
            },
          ],
        },
      ];

      if (Array.isArray(history)) {
        for (const msg of history.slice(-12)) {
          if (msg && (msg.role === 'user' || msg.role === 'assistant') && typeof msg.text === 'string') {
            contents.push({
              role: msg.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: msg.text }],
            });
          }
        }
      }

      contents.push({
        role: 'user',
        parts: [{ text: question.trim() }],
      });

      const reply = await generateWithRetry(async () => {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents,
          config: {
            systemInstruction: FOLLOWUP_SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('Empty follow-up reply');
        }
        return text;
      });

      res.json({ reply });
    } catch (err) {
      console.error('[/api/followup] Error:', err);
      const friendly = getFriendlyErrorMessage(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Plain-Language Customer Summary Generator
  app.post('/api/customer-summary', async (req, res) => {
    try {
      const { jobCard } = req.body ?? {};
      if (!jobCard || typeof jobCard !== 'object') {
        res.status(400).json({ error: 'Please select a job card to generate a summary.' });
        return;
      }

      const ai = getAiClient();
      const checkedList = Array.isArray(jobCard.checks)
        ? jobCard.checks
            .filter((c: { done?: boolean; label?: string }) => c?.done && c?.label)
            .map((c: { label: string }) => `- ${c.label}`)
        : [];
      const partsList = Array.isArray(jobCard.partsUsed) ? jobCard.partsUsed.filter(Boolean) : [];

      const prompt = [
        `Job ID: ${jobCard.jobId || 'N/A'}`,
        `Customer Name: ${jobCard.customerName || 'Valued Customer'}`,
        `Vehicle: ${[jobCard.year, jobCard.make, jobCard.model].filter(Boolean).join(' ')} (${jobCard.vehicleType || 'Vehicle'}, ${jobCard.engineType || ''} ${jobCard.engineSpec || ''})`,
        `Current Status: ${jobCard.status || 'New'}`,
        `Reported Complaint: ${jobCard.complaint || 'Not specified'}`,
        `When It Occurs: ${jobCard.whenOccurs || 'Not specified'}`,
        `Completed Physical Checks:\n${checkedList.length > 0 ? checkedList.join('\n') : 'Initial checks logged'}`,
        `Mechanic-Confirmed Inspection Notes: ${jobCard.confirmedNotes || 'Physical inspection is still in progress.'}`,
        `Parts Used: ${partsList.length > 0 ? partsList.join(', ') : 'None yet'}`,
        '',
        'Write a clear, plain-language customer summary showing the reported complaint, mechanic-confirmed findings, parts used, and recommended next steps.',
      ].join('\n');

      const summary = await generateWithRetry(async () => {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: SUMMARY_SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('Empty customer summary');
        }
        return text;
      });

      res.json({ summary });
    } catch (err) {
      console.error('[/api/customer-summary] Error:', err);
      const friendly = getFriendlyErrorMessage(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Zapier Email Webhook Integration (reads ZAPIER_WEBHOOK_URL from server env only)
  app.post('/api/send-customer-update', async (req, res) => {
    try {
      const { payload } = req.body ?? {};
      if (!payload || typeof payload !== 'object' || !String(payload.summary || '').trim()) {
        res.status(400).json({ error: 'Please generate or write a customer summary before sending.' });
        return;
      }

      const webhookUrl = (process.env.ZAPIER_WEBHOOK_URL || '').trim();
      if (!webhookUrl) {
        res.status(400).json({
          configured: false,
          error:
            'Zapier webhook is not configured yet. Add ZAPIER_WEBHOOK_URL in Settings > Secrets to enable automated customer update emails.',
        });
        return;
      }

      if (!isSafeWebhookUrl(webhookUrl)) {
        res.status(400).json({
          configured: false,
          error: 'ZAPIER_WEBHOOK_URL must be a valid external HTTPS URL.',
        });
        return;
      }

      const cleanPayload = {
        event: 'mechanicai_customer_update',
        jobId: String(payload.jobId || '').slice(0, 32),
        customerName: String(payload.customerName || '').slice(0, 120),
        contact: String(payload.contact || '').slice(0, 160),
        vehicle: String(payload.vehicle || '').slice(0, 200),
        status: String(payload.status || '').slice(0, 40),
        complaint: String(payload.complaint || '').slice(0, 1000),
        confirmedNotes: String(payload.confirmedNotes || '').slice(0, 2000),
        partsUsed: Array.isArray(payload.partsUsed)
          ? payload.partsUsed.map((p: unknown) => String(p).slice(0, 120)).slice(0, 30)
          : [],
        summary: String(payload.summary || '').trim().slice(0, 4000),
        sentAt: new Date().toISOString(),
      };

      const webhookRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cleanPayload),
        signal: AbortSignal.timeout(12000),
      });

      if (!webhookRes.ok) {
        res.status(502).json({
          configured: true,
          sent: false,
          error: `Zapier webhook responded with HTTP ${webhookRes.status}. Please check your Zap trigger and try again.`,
        });
        return;
      }

      res.json({
        configured: true,
        sent: true,
        statusCode: webhookRes.status,
        sentAt: cleanPayload.sentAt,
      });
    } catch (err) {
      console.error('[/api/send-customer-update] Error:', err);
      res.status(502).json({
        configured: true,
        sent: false,
        error: 'Could not reach the Zapier webhook URL. Please verify the URL and try again.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MechanicAI server running on http://localhost:${PORT}`);
  });
}

createServer();
