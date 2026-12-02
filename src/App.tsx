import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  LayoutDashboard,
  Stethoscope,
  ClipboardList,
  FileText,
  Wrench,
  RotateCcw,
  LogOut,
} from 'lucide-react';
import type {
  CheckItem,
  DiagnosticInput,
  JobCard,
  JobStatus,
  NavTab,
} from './types/workshop';
import { loadCachedJobCards, saveCachedJobCards } from './utils/storage';
import {
  createJobCardFromDiagnostic,
  generateNextJobId,
  mergeDiagnosticIntoJobCard,
} from './utils/workshopLogic';
import {
  createJobCardApi,
  deleteJobCardApi,
  fetchHealth,
  fetchJobCards,
  resetJobCardsApi,
  updateJobCardApi,
} from './services/aiClient';
import {
  googleLogout,
  googleSignIn,
  onFirebaseUserChange,
} from './lib/googleAuth';
import {
  createCloudJobCard,
  deleteCloudJobCard,
  ensureUserProfile,
  resetCloudSampleJobCards,
  seedCloudSampleJobCards,
  subscribeUserJobCards,
  updateCloudJobCard,
} from './services/firestoreJobs';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardView } from './components/DashboardView';
import { DiagnosticView } from './components/DiagnosticView';
import { JobCardsView } from './components/JobCardsView';
import { CustomerSummaryView } from './components/CustomerSummaryView';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Dashboard', icon: LayoutDashboard },
  {
    id: 'symptom-checker',
    label: 'Symptom Checker',
    mobileLabel: 'Symptoms',
    icon: Stethoscope,
  },
  { id: 'job-cards', label: 'Job Cards & History', mobileLabel: 'Job Cards', icon: ClipboardList },
  { id: 'customer-summary', label: 'Customer Summary', mobileLabel: 'Summary', icon: FileText },
];

function MechanicAIApp() {
  const [jobCards, setJobCards] = useState<JobCard[]>(() => loadCachedJobCards());
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [zapierConfigured, setZapierConfigured] = useState(false);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const seededUidRef = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [jobFilter, setJobFilter] = useState<JobStatus | 'All'>('All');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [summaryJobId, setSummaryJobId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState('');

  // Track Firebase Authentication state
  useEffect(() => {
    const unsubscribe = onFirebaseUserChange((user) => {
      setCloudUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load health status & local records when unauthenticated
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const health = await fetchHealth();
        if (active) setZapierConfigured(Boolean(health.zapierConfigured));
      } catch {
        // ignore transient health check failure
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;

    // When signed in with a verified Google account, attach real-time Firestore listener
    if (cloudUser && cloudUser.emailVerified) {
      let active = true;
      setLoadingRecords(true);

      void ensureUserProfile(cloudUser).catch(() => {
        // Handled cleanly by structured Firestore error logger
      });

      const unsubscribe = subscribeUserJobCards(
        cloudUser.uid,
        (cloudJobs) => {
          if (!active) return;
          if (cloudJobs.length === 0 && seededUidRef.current !== cloudUser.uid) {
            seededUidRef.current = cloudUser.uid;
            void seedCloudSampleJobCards(cloudUser.uid).catch(() => {
              // Keep current state if seeding fails
            });
            return;
          }
          setJobCards(cloudJobs);
          saveCachedJobCards(cloudJobs);
          setLoadingRecords(false);
        },
        () => {
          if (active) {
            setLoadingRecords(false);
          }
        },
      );

      return () => {
        active = false;
        unsubscribe();
      };
    }

    // When not signed in, load local server-persisted records so demos work immediately
    let active = true;
    void (async () => {
      try {
        const jobs = await fetchJobCards();
        if (!active) return;
        setJobCards(jobs);
        saveCachedJobCards(jobs);
      } catch {
        // Keep cached records if backend fetch fails transiently
      } finally {
        if (active) setLoadingRecords(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, cloudUser]);

  const showNotice = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? '' : curr));
    }, 3500);
  };

  const syncJobs = (next: JobCard[]) => {
    setJobCards(next);
    saveCachedJobCards(next);
  };

  const isCloudActive = Boolean(cloudUser && cloudUser.emailVerified);

  const handleSidebarSignIn = async () => {
    setSigningIn(true);
    try {
      await googleSignIn();
      showNotice('Signed in with Google. Workshop records now sync to your cloud account.');
    } catch {
      showNotice('Could not complete Google Sign-In. Please allow popups and try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSidebarSignOut = async () => {
    await googleLogout();
    seededUidRef.current = null;
    showNotice('Signed out of Google account.');
  };

  const handleCreateJobCard = async (
    draft: Omit<JobCard, 'id' | 'jobId' | 'updatedAt' | 'isSample'>,
  ): Promise<JobCard> => {
    const now = new Date().toISOString();
    const newCard: JobCard = {
      ...draft,
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      jobId: generateNextJobId(jobCards),
      updatedAt: now,
      isSample: false,
    };

    if (isCloudActive && cloudUser) {
      await createCloudJobCard(cloudUser.uid, newCard);
    } else {
      try {
        const updatedList = await createJobCardApi(newCard);
        syncJobs(updatedList);
      } catch {
        syncJobs([newCard, ...jobCards]);
      }
    }
    showNotice(`Saved ${newCard.jobId} for ${newCard.customerName}.`);
    return newCard;
  };

  const handleUpdateJobCard = async (updated: JobCard): Promise<void> => {
    if (isCloudActive && cloudUser) {
      try {
        await updateCloudJobCard(cloudUser.uid, updated);
        showNotice(`Updated ${updated.jobId}.`);
      } catch {
        showNotice('Completed cloud job cards are locked. Create a new job card for follow-up visits.');
      }
      return;
    }

    try {
      const updatedList = await updateJobCardApi(updated);
      syncJobs(updatedList);
    } catch {
      syncJobs(jobCards.map((c) => (c.id === updated.id ? updated : c)));
    }
    showNotice(`Updated ${updated.jobId}.`);
  };

  const handleDeleteJobCard = async (id: string): Promise<void> => {
    if (isCloudActive && cloudUser) {
      await deleteCloudJobCard(cloudUser.uid, id);
      showNotice('Job card deleted.');
      return;
    }

    try {
      const updatedList = await deleteJobCardApi(id);
      syncJobs(updatedList);
    } catch {
      syncJobs(jobCards.filter((c) => c.id !== id));
    }
    showNotice('Job card deleted.');
  };

  const handleImportJobCards = async (imported: JobCard[]): Promise<number> => {
    if (imported.length === 0) return 0;
    if (isCloudActive && cloudUser) {
      let savedCount = 0;
      for (const card of imported) {
        await createCloudJobCard(cloudUser.uid, card);
        savedCount += 1;
      }
      showNotice(`Imported ${savedCount} job ${savedCount === 1 ? 'card' : 'cards'} from Google Sheets.`);
      return savedCount;
    }

    let latestList = jobCards;
    let savedCount = 0;
    for (const card of imported) {
      try {
        latestList = await createJobCardApi(card);
        savedCount += 1;
      } catch {
        latestList = [card, ...latestList];
        savedCount += 1;
      }
    }
    syncJobs(latestList);
    showNotice(`Imported ${savedCount} job ${savedCount === 1 ? 'card' : 'cards'} from Google Sheets.`);
    return savedCount;
  };

  const handleSaveNewFromDiagnostic = async (params: {
    customerName: string;
    contact: string;
    diagnosticInput: DiagnosticInput;
    checks: CheckItem[];
    confirmedNotes: string;
    partsUsed: string[];
    status: JobStatus;
  }) => {
    const newCard = createJobCardFromDiagnostic({
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      jobId: generateNextJobId(jobCards),
      customerName: params.customerName,
      contact: params.contact,
      diagnosticInput: params.diagnosticInput,
      checks: params.checks,
      confirmedNotes: params.confirmedNotes,
      partsUsed: params.partsUsed,
      status: params.status,
    });

    if (isCloudActive && cloudUser) {
      await createCloudJobCard(cloudUser.uid, newCard);
    } else {
      try {
        const updatedList = await createJobCardApi(newCard);
        syncJobs(updatedList);
      } catch {
        syncJobs([newCard, ...jobCards]);
      }
    }
    setSelectedJobId(newCard.id);
    setJobFilter('All');
    setActiveTab('job-cards');
    showNotice(`Confirmed and saved ${newCard.jobId} for ${newCard.customerName}.`);
  };

  const handleUpdateExistingFromDiagnostic = async (
    id: string,
    params: {
      diagnosticInput: DiagnosticInput;
      checks: CheckItem[];
      confirmedNotes: string;
      partsUsed: string[];
      status: JobStatus;
    },
  ) => {
    const target = jobCards.find((j) => j.id === id);
    if (!target) return;
    const merged = mergeDiagnosticIntoJobCard(target, params);

    if (isCloudActive && cloudUser) {
      try {
        await updateCloudJobCard(cloudUser.uid, merged);
      } catch {
        showNotice('Completed cloud job cards cannot be modified. Create a new job card instead.');
        return;
      }
    } else {
      try {
        const updatedList = await updateJobCardApi(merged);
        syncJobs(updatedList);
      } catch {
        syncJobs(jobCards.map((c) => (c.id === id ? merged : c)));
      }
    }
    setSelectedJobId(id);
    setJobFilter('All');
    setActiveTab('job-cards');
    showNotice(`Updated ${merged.jobId} with confirmed inspection notes.`);
  };

  const handleResetSamples = async () => {
    if (isCloudActive && cloudUser) {
      await resetCloudSampleJobCards(
        cloudUser.uid,
        jobCards.map((j) => j.id),
      );
    } else {
      try {
        const resetList = await resetJobCardsApi();
        syncJobs(resetList);
      } catch {
        // ignore
      }
    }
    setSelectedJobId(null);
    setSummaryJobId(null);
    setJobFilter('All');
    showNotice('Sample workshop records have been restored.');
  };

  const openJobCardById = (id: string) => {
    setSelectedJobId(id);
    setActiveTab('job-cards');
  };

  const openJobsWithFilter = (status: JobStatus | 'All') => {
    setJobFilter(status);
    setSelectedJobId(null);
    setActiveTab('job-cards');
  };

  const openCustomerSummaryForJob = (job: JobCard) => {
    setSummaryJobId(job.id);
    setActiveTab('customer-summary');
  };

  return (
    <div className="min-h-screen bg-[#111315] text-[#F4F5F7] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 shrink-0 bg-[#15181C] border-r border-[#252A32] md:sticky md:top-0 md:h-screen">
        <header className="px-6 py-5 border-b border-[#252A32]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5 text-[#111315]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-xl font-extrabold tracking-tight text-[#F4F5F7] leading-none">
                Mechanic<span className="text-orange-400">AI</span>
              </div>
              <p className="text-xs text-[#9BA3AF] mt-1 leading-tight">
                Your Intelligent Workshop Assistant
              </p>
            </div>
          </div>
        </header>

        <nav aria-label="Workshop navigation" className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'job-cards') {
                    setSelectedJobId(null);
                  }
                }}
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-[15px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-orange-500/15 text-orange-300 border border-orange-500/35'
                    : 'text-[#B5BCC7] hover:text-[#F4F5F7] hover:bg-[#1D2128] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${active ? 'text-orange-400' : 'text-zinc-400'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#252A32] space-y-3">
          {cloudUser ? (
            <div className="rounded-lg bg-[#111315] border border-[#262B33] p-3 space-y-2">
              <p className="text-xs font-semibold text-[#F4F5F7] truncate">
                {cloudUser.displayName || cloudUser.email}
              </p>
              <button
                type="button"
                onClick={() => void handleSidebarSignOut()}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-md bg-[#1C2027] hover:bg-[#252B34] border border-[#2F3540] text-xs font-semibold text-[#D1D6DF] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSidebarSignIn()}
              disabled={signingIn}
              className="gsi-material-button w-full"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          )}
          <p className="text-xs text-[#8E96A3] leading-relaxed">
            Advisory workshop assistant only. Always verify with physical inspection and manufacturer guidance.
          </p>
        </div>
      </aside>

      {/* Mobile / Split-Screen Compact Header (52px) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] px-4 bg-[#15181C]/95 backdrop-blur-md border-b border-[#252A32] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4 text-[#111315]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-extrabold tracking-tight text-[#F4F5F7] leading-none">
              Mechanic<span className="text-orange-400">AI</span>
            </div>
            <p className="text-[11px] text-[#9BA3AF] truncate mt-0.5 leading-none">
              Your Intelligent Workshop Assistant
            </p>
          </div>
        </div>

        {cloudUser ? (
          <button
            type="button"
            onClick={() => void handleSidebarSignOut()}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1F242C] border border-[#313844] text-xs font-semibold text-[#D1D6DF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSidebarSignIn()}
            disabled={signingIn}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg bg-white text-[#1f1f1f] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {signingIn ? 'Signing in...' : 'Sign in'}
          </button>
        )}
      </header>

      {/* Main Content Area + Footer */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mx-4 sm:mx-8 mt-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-sm font-medium text-emerald-200 max-w-5xl"
          >
            {toastMessage}
          </div>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {activeTab === 'dashboard' && (
            <DashboardView
              jobCards={jobCards}
              loading={loadingRecords}
              signedInEmail={cloudUser?.email || cloudUser?.displayName || null}
              signingIn={signingIn}
              onSignIn={() => void handleSidebarSignIn()}
              onStartDiagnostic={() => setActiveTab('symptom-checker')}
              onViewAllJobs={() => openJobsWithFilter('All')}
              onOpenGoogleSheets={() => openJobsWithFilter('All')}
              onOpenCustomerSummary={() => setActiveTab('customer-summary')}
              onOpenJobCard={openJobCardById}
              onFilterJobs={openJobsWithFilter}
            />
          )}

          {activeTab === 'symptom-checker' && (
            <DiagnosticView
              existingJobCards={jobCards}
              onSaveNewJobCard={handleSaveNewFromDiagnostic}
              onUpdateExistingJobCard={handleUpdateExistingFromDiagnostic}
            />
          )}

          {activeTab === 'job-cards' && (
            <JobCardsView
              jobCards={jobCards}
              initialFilter={jobFilter}
              selectedJobId={selectedJobId}
              onSelectJob={setSelectedJobId}
              onCreateJobCard={handleCreateJobCard}
              onUpdateJobCard={handleUpdateJobCard}
              onDeleteJobCard={handleDeleteJobCard}
              onImportJobCards={handleImportJobCards}
              onOpenSummary={openCustomerSummaryForJob}
            />
          )}

          {activeTab === 'customer-summary' && (
            <CustomerSummaryView
              jobCards={jobCards}
              initialJobId={summaryJobId}
              zapierConfigured={zapierConfigured}
            />
          )}
        </main>

        {/* Footer with Single Reset Sample Data Control */}
        <footer className="mt-auto border-t border-[#22272F] px-4 sm:px-8 py-5">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#8E96A3]">
            <p>
              MechanicAI · AI outputs are advisory unconfirmed possibilities only and never replace physical inspection.
            </p>
            <button
              type="button"
              onClick={() => void handleResetSamples()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#181B1F] hover:bg-[#232830] border border-[#2D333C] text-xs font-semibold text-[#D1D6DF] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
              Reset Sample Data
            </button>
          </div>
        </footer>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (62px; total sticky = 52 + 62 = 114px < 15% of 844px) */}
      <nav
        aria-label="Mobile workshop navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#15181C]/95 backdrop-blur-md border-t border-[#252A32] pb-safe"
      >
        <div className="grid grid-cols-4 h-[62px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'job-cards') {
                    setSelectedJobId(null);
                  }
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 transition-colors cursor-pointer ${
                  active ? 'text-orange-400' : 'text-[#9BA3AF] hover:text-[#F4F5F7]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MechanicAIApp />
    </ErrorBoundary>
  );
}
