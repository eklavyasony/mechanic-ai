export type VehicleType = 'Bike' | 'Car' | 'Scooter';

export type EngineType = 'Petrol' | 'Diesel' | 'Electric';

export type JobStatus = 'New' | 'In Progress' | 'Waiting for Parts' | 'Completed';

export type Likelihood = 'High' | 'Medium' | 'Low';

export type NavTab = 'dashboard' | 'symptom-checker' | 'job-cards' | 'customer-summary';

export interface DiagnosticInput {
  vehicleType: VehicleType;
  make: string;
  model: string;
  year: string;
  engineType: EngineType;
  engineSpec: string;
  complaint: string;
  whenOccurs: string;
}

export interface PossibleCause {
  cause: string;
  likelihood: Likelihood;
  why: string;
  checks: string[];
}

export interface DiagnosticResponse {
  needs_clarification: boolean;
  clarifying_questions: string[];
  possible_causes: PossibleCause[];
  safe_checklist: string[];
  needs_professional: string[];
  disclaimer: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface CheckItem {
  id: string;
  label: string;
  done: boolean;
}

export interface JobCard {
  id: string;
  jobId: string;
  customerName: string;
  contact: string;
  vehicleType: VehicleType;
  make: string;
  model: string;
  year: string;
  engineType: EngineType;
  engineSpec: string;
  complaint: string;
  whenOccurs: string;
  checks: CheckItem[];
  confirmedNotes: string;
  partsUsed: string[];
  status: JobStatus;
  date: string;
  updatedAt: string;
  isSample?: boolean;
}
