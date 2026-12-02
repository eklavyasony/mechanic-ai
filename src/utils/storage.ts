import { createInitialSampleJobCards } from '../data/demoData';
import type { JobCard } from '../types/workshop';

const STORAGE_KEY = 'mechanicai_jobs_v2';

export function loadCachedJobCards(): JobCard[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialSampleJobCards();
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as JobCard[];
    }
  } catch {
    // fallback safely
  }
  return createInitialSampleJobCards();
}

export function saveCachedJobCards(jobs: JobCard[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
  } catch {
    // ignore storage quota errors
  }
}
