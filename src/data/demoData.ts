import type { DiagnosticInput, JobCard } from '../types/workshop';

export const SAMPLE_SYMPTOM_CASE: DiagnosticInput = {
  vehicleType: 'Scooter',
  make: 'Honda',
  model: 'Activa 5G',
  year: '2018',
  engineType: 'Petrol',
  engineSpec: '110cc',
  complaint: 'Hard to start on cold mornings',
  whenOccurs: 'Cold start — mostly after the scooter has been parked overnight',
};

export const INITIAL_SAMPLE_JOB_CARDS: JobCard[] = [
  {
    id: 'sample-job-1',
    jobId: 'JOB-1001',
    customerName: 'Aarav Patel (Sample)',
    contact: '98000 11223 · aarav.sample@example.com',
    vehicleType: 'Scooter',
    make: 'Honda',
    model: 'Activa 5G',
    year: '2018',
    engineType: 'Petrol',
    engineSpec: '110cc',
    complaint: 'Hard to start on cold mornings',
    whenOccurs: 'Cold start — mostly after parked overnight',
    checks: [
      { id: 'chk-s1', label: 'Check battery resting voltage and clean terminals', done: true },
      { id: 'chk-s2', label: 'Inspect spark plug electrode for carbon deposits or wide gap', done: true },
      { id: 'chk-s3', label: 'Check air filter element for heavy dust blockage', done: false },
      { id: 'chk-s4', label: 'Verify choke lever movement and smooth cable return', done: false },
    ],
    confirmedNotes:
      'Battery resting voltage measured slightly low at 12.1V after sitting overnight; spark plug electrode shows light carbon fouling. Air filter and choke free-play inspection scheduled next.',
    partsUsed: ['NGK Spark Plug'],
    status: 'New',
    date: '2026-11-28',
    updatedAt: '2026-11-28T09:30:00.000Z',
    isSample: true,
  },
  {
    id: 'sample-job-2',
    jobId: 'JOB-1002',
    customerName: 'Meera Nair (Sample)',
    contact: '98000 44556 · meera.sample@example.com',
    vehicleType: 'Car',
    make: 'Maruti Suzuki',
    model: 'Swift VXi',
    year: '2019',
    engineType: 'Petrol',
    engineSpec: '1.2L',
    complaint: 'Weak AC airflow inside cabin and musty smell when blower turns on',
    whenOccurs: 'Idle and slow city traffic whenever AC fan is running',
    checks: [
      { id: 'chk-s21', label: 'Inspect cabin air filter behind glove box for blockage', done: true },
      { id: 'chk-s22', label: 'Verify blower fan speeds across levels 1 to 4', done: true },
      { id: 'chk-s23', label: 'Confirm radiator cooling fan engages when AC turns on', done: true },
    ],
    confirmedNotes:
      'Cabin air filter was heavily blocked with dust and dry leaves, restricting airflow. Replaced cabin filter and cleaned intake duct; normal cooling airflow restored.',
    partsUsed: ['Cabin Air Filter', 'AC Vent Cleaner'],
    status: 'Completed',
    date: '2026-11-24',
    updatedAt: '2026-11-24T16:15:00.000Z',
    isSample: true,
  },
];

export function createInitialSampleJobCards(): JobCard[] {
  return INITIAL_SAMPLE_JOB_CARDS.map((card) => ({
    ...card,
    checks: card.checks.map((c) => ({ ...c })),
    partsUsed: [...card.partsUsed],
  }));
}
