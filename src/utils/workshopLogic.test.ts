import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADVISORY_DISCLAIMER,
  buildZapierPayload,
  collectUniqueChecks,
  computeJobCounts,
  createJobCardFromDiagnostic,
  filterJobCards,
  generateNextJobId,
  mergeDiagnosticIntoJobCard,
  parseDiagnosticResponse,
  sortCausesByLikelihood,
  validateSymptomInput,
} from './workshopLogic';
import { INITIAL_SAMPLE_JOB_CARDS, SAMPLE_SYMPTOM_CASE } from '../data/demoData';

test('sortCausesByLikelihood orders High, Medium, Low without mutating input', () => {
  const input = [
    { cause: 'Low item', likelihood: 'Low' as const, why: 'Low fit', checks: ['Check C'] },
    { cause: 'High item', likelihood: 'High' as const, why: 'High fit', checks: ['Check A'] },
    { cause: 'Med item', likelihood: 'Medium' as const, why: 'Med fit', checks: ['Check B'] },
  ];
  const sorted = sortCausesByLikelihood(input);
  assert.deepEqual(
    sorted.map((c) => c.likelihood),
    ['High', 'Medium', 'Low'],
  );
  assert.equal(input[0].likelihood, 'Low');
});

test('parseDiagnosticResponse normalizes 3-step payload and preserves advisory disclaimer', () => {
  const parsed = parseDiagnosticResponse({
    needs_clarification: true,
    clarifying_questions: ['  Does the electric starter crank slowly?  ', '', 'Any warning light?'],
    possible_causes: [
      { cause: 'Air filter restriction', likelihood: 'low', why: 'Reduced airflow', checks: ['Check air filter'] },
      { cause: 'Weak battery', likelihood: 'HIGH', why: 'Overnight voltage drop', checks: ['Test battery voltage'] },
    ],
    safe_checklist: ['Inspect battery terminals', 'Check spark plug gap'],
    needs_professional: ['Consult specialist for fuel-injection or wiring harness faults'],
    disclaimer: '',
  });

  assert.equal(parsed.needs_clarification, true);
  assert.equal(parsed.clarifying_questions.length, 2);
  assert.equal(parsed.possible_causes[0].likelihood, 'High');
  assert.equal(parsed.safe_checklist.length, 2);
  assert.equal(parsed.disclaimer, ADVISORY_DISCLAIMER);
});

test('validateSymptomInput catches missing required details (TC-03)', () => {
  const missingBoth = validateSymptomInput({
    vehicleType: 'Scooter',
    make: '',
    model: '',
    year: '',
    engineType: 'Petrol',
    engineSpec: '',
    complaint: '   ',
    whenOccurs: '',
  });
  assert.deepEqual(missingBoth, ['Make & Model', 'Customer Complaint']);

  const valid = validateSymptomInput(SAMPLE_SYMPTOM_CASE);
  assert.deepEqual(valid, []);
});

test('computeJobCounts tallies New, In Progress, Waiting for Parts, Completed strictly from records', () => {
  const counts = computeJobCounts(INITIAL_SAMPLE_JOB_CARDS);
  assert.deepEqual(counts, {
    newCount: 1,
    inProgress: 0,
    waitingForParts: 0,
    activeTotal: 1,
    completed: 1,
    total: 2,
  });
});

test('generateNextJobId increments cleanly from existing records', () => {
  assert.equal(generateNextJobId(INITIAL_SAMPLE_JOB_CARDS), 'JOB-1003');
  assert.equal(generateNextJobId([]), 'JOB-1001');
});

test('createJobCardFromDiagnostic, mergeDiagnosticIntoJobCard, and filterJobCards work end-to-end', () => {
  const analysis = parseDiagnosticResponse({
    needs_clarification: false,
    clarifying_questions: [],
    possible_causes: [
      {
        cause: 'Weak battery',
        likelihood: 'High',
        why: 'Cold start load',
        checks: ['Check battery terminals', 'Inspect spark plug'],
      },
    ],
    safe_checklist: ['Check battery terminals', 'Inspect choke cable'],
    needs_professional: [],
    disclaimer: ADVISORY_DISCLAIMER,
  });

  const checks = collectUniqueChecks(analysis, { 'Check battery terminals': true });
  assert.equal(checks.length, 3);
  assert.equal(checks[0].done, true);

  const created = createJobCardFromDiagnostic({
    id: 'job-test-1',
    jobId: 'JOB-1003',
    customerName: 'Rohan Test',
    contact: 'rohan@example.com',
    diagnosticInput: SAMPLE_SYMPTOM_CASE,
    checks,
    confirmedNotes: 'Checked battery voltage at 12.0V.',
    partsUsed: ['Spark Plug'],
    status: 'In Progress',
    nowIso: '2026-11-29T12:00:00.000Z',
  });

  assert.equal(created.jobId, 'JOB-1003');
  assert.equal(created.status, 'In Progress');

  const merged = mergeDiagnosticIntoJobCard(created, {
    diagnosticInput: SAMPLE_SYMPTOM_CASE,
    checks: [{ id: 'c2', label: 'Inspect spark plug', done: true }],
    confirmedNotes: 'Spark plug tip fouled.',
    partsUsed: ['Air Filter'],
    status: 'Waiting for Parts',
    nowIso: '2026-11-29T13:00:00.000Z',
  });

  assert.equal(merged.status, 'Waiting for Parts');
  assert.equal(merged.partsUsed.length, 2);
  assert.match(merged.confirmedNotes, /Spark plug tip fouled/);

  const all = [merged, ...INITIAL_SAMPLE_JOB_CARDS];
  assert.equal(filterJobCards(all, 'Swift').length, 1);
  assert.equal(filterJobCards(all, 'Rohan').length, 1);
  assert.equal(filterJobCards(all, '', 'Waiting for Parts').length, 1);
});

test('buildZapierPayload constructs clean structured JSON payload', () => {
  const payload = buildZapierPayload(INITIAL_SAMPLE_JOB_CARDS[0], 'Checked battery and spark plug.');
  assert.equal(payload.event, 'mechanicai_customer_update');
  assert.equal(payload.jobId, 'JOB-1001');
  assert.equal(payload.summary, 'Checked battery and spark plug.');
});
