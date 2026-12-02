import {
  CheckCircle2,
  CircleDot,
  Clock,
  Package,
  Stethoscope,
  ClipboardList,
  ArrowRight,
  FileSpreadsheet,
  Send,
  Cloud,
} from 'lucide-react';
import type { JobCard, JobStatus } from '../types/workshop';
import {
  computeJobCounts,
  formatDisplayDate,
  formatVehicleSummary,
} from '../utils/workshopLogic';
import { StatusBadge, VehicleTypeIcon } from './StatusBadge';

interface DashboardViewProps {
  jobCards: JobCard[];
  loading: boolean;
  signedInEmail: string | null;
  signingIn: boolean;
  onSignIn: () => void;
  onStartDiagnostic: () => void;
  onViewAllJobs: () => void;
  onOpenGoogleSheets: () => void;
  onOpenCustomerSummary: () => void;
  onOpenJobCard: (jobId: string) => void;
  onFilterJobs: (status: JobStatus | 'All') => void;
}

export function DashboardView({
  jobCards,
  loading,
  signedInEmail,
  signingIn,
  onSignIn,
  onStartDiagnostic,
  onViewAllJobs,
  onOpenGoogleSheets,
  onOpenCustomerSummary,
  onOpenJobCard,
  onFilterJobs,
}: DashboardViewProps) {
  const counts = computeJobCounts(jobCards);
  const recentJobs = [...jobCards].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  return (
    <div className="space-y-7">
      {/* Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F5F7]">
            Workshop Dashboard
          </h1>
          <p className="mt-1 text-[15px] text-[#A1A8B3]">
            Live overview of stored job records — {counts.activeTotal} active and {counts.completed}{' '}
            completed.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onStartDiagnostic}
            className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 active:scale-[0.99] text-[#111315] font-bold text-[15px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400"
          >
            <Stethoscope className="w-5 h-5" aria-hidden="true" />
            New Diagnostic Check
          </button>
          <button
            type="button"
            onClick={onViewAllJobs}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-[#1C2026] hover:bg-[#252B33] border border-[#313842] text-[#F4F5F7] font-semibold text-[15px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400"
          >
            <ClipboardList className="w-5 h-5 text-orange-400" aria-hidden="true" />
            View Job Cards
          </button>
        </div>
      </div>

      {/* Live Status Counters (Strictly Computed From Stored Records) */}
      <section
        aria-label="Workshop job counts"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <button
          type="button"
          onClick={() => onFilterJobs('New')}
          className="text-left p-4 sm:p-5 rounded-xl bg-[#181B1F] border border-[#2A2F37] hover:border-zinc-500/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-zinc-200">New</span>
            <CircleDot className="w-4 h-4 sm:w-5 sm:h-5 text-zinc-400 shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="count-new"
            className="mt-2.5 text-3xl sm:text-4xl font-bold tracking-tight text-[#F4F5F7] font-mono tabular-nums"
          >
            {counts.newCount}
          </p>
          <p className="mt-1 text-xs text-[#8E96A3]">Logged for initial check</p>
        </button>

        <button
          type="button"
          onClick={() => onFilterJobs('In Progress')}
          className="text-left p-4 sm:p-5 rounded-xl bg-[#181B1F] border border-[#2A2F37] hover:border-amber-500/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-amber-200">In Progress</span>
            <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="count-in-progress"
            className="mt-2.5 text-3xl sm:text-4xl font-bold tracking-tight text-amber-300 font-mono tabular-nums"
          >
            {counts.inProgress}
          </p>
          <p className="mt-1 text-xs text-[#8E96A3]">Inspection or repair underway</p>
        </button>

        <button
          type="button"
          onClick={() => onFilterJobs('Waiting for Parts')}
          className="text-left p-4 sm:p-5 rounded-xl bg-[#181B1F] border border-[#2A2F37] hover:border-sky-500/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-sky-200">Waiting for Parts</span>
            <Package className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400 shrink-0" aria-hidden="true" />
          </div>
          <p
            data-testid="count-waiting-parts"
            className="mt-2.5 text-3xl sm:text-4xl font-bold tracking-tight text-sky-300 font-mono tabular-nums"
          >
            {counts.waitingForParts}
          </p>
          <p className="mt-1 text-xs text-[#8E96A3]">Parts ordered or pending</p>
        </button>

        <button
          type="button"
          onClick={() => onFilterJobs('Completed')}
          className="text-left p-4 sm:p-5 rounded-xl bg-[#181B1F] border border-[#2A2F37] hover:border-emerald-500/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-emerald-200">Completed</span>
            <CheckCircle2
              className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 shrink-0"
              aria-hidden="true"
            />
          </div>
          <p
            data-testid="count-completed"
            className="mt-2.5 text-3xl sm:text-4xl font-bold tracking-tight text-emerald-300 font-mono tabular-nums"
          >
            {counts.completed}
          </p>
          <p className="mt-1 text-xs text-[#8E96A3]">Ready for handover</p>
        </button>
      </section>

      {/* Connected Workshop Tools (Google Sheets, Cloud Sync, Zapier) */}
      <section
        aria-label="Workshop integrations"
        data-testid="dashboard-integrations"
        className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4"
      >
        <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#F4F5F7]">Google Sheets Sync</h2>
              <p className="text-xs text-[#9BA3AF] mt-0.5">
                Export Job Cards to a spreadsheet or import rows from Google Drive.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenGoogleSheets}
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-300 transition-colors cursor-pointer"
          >
            Open Google Sheets Sync
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4 text-sky-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#F4F5F7]">Cloud Record Sync</h2>
              <p className="text-xs text-[#9BA3AF] mt-0.5 truncate">
                {signedInEmail
                  ? `Synced with ${signedInEmail}`
                  : 'Sign in with Google to save Job Cards to your cloud account.'}
              </p>
            </div>
          </div>
          {signedInEmail ? (
            <div className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs font-semibold text-sky-300">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Cloud Sync Active
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0">
              <Send className="w-4 h-4 text-orange-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#F4F5F7]">Zapier Customer Updates</h2>
              <p className="text-xs text-[#9BA3AF] mt-0.5">
                Generate plain-language summaries and send them via Zapier webhook.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenCustomerSummary}
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-xs font-semibold text-orange-300 transition-colors cursor-pointer"
          >
            Open Customer Summary
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Recent Job Records */}
      <section
        aria-labelledby="recent-jobs-heading"
        className="rounded-xl bg-[#181B1F] border border-[#2A2F37]"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#2A2F37]">
          <div>
            <h2 id="recent-jobs-heading" className="text-lg font-semibold text-[#F4F5F7]">
              Stored Job Cards
            </h2>
            <p className="text-xs text-[#8E96A3] mt-0.5 tabular-nums">
              {loading
                ? 'Syncing stored records...'
                : `${recentJobs.length} ${recentJobs.length === 1 ? 'record' : 'records'} stored`}
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllJobs}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-sm font-semibold text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Job Cards
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {recentJobs.length === 0 ? (
          <div className="p-10 text-center">
            <ClipboardList className="w-10 h-10 text-zinc-500 mx-auto" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-[#F4F5F7]">No job cards saved yet</h3>
            <p className="mt-1 text-sm text-[#A1A8B3]">
              Start a diagnostic check or create a new job card to begin recording workshop jobs.
            </p>
            <button
              type="button"
              onClick={onStartDiagnostic}
              className="mt-5 inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-[#111315] font-semibold text-sm transition-colors cursor-pointer"
            >
              <Stethoscope className="w-4 h-4" aria-hidden="true" />
              New Diagnostic Check
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#252A32]" data-testid="recent-jobs-list">
            {recentJobs.map((job) => {
              const doneChecks = job.checks.filter((c) => c.done).length;
              return (
                <li key={job.id}>
                  <button
                    type="button"
                    onClick={() => onOpenJobCard(job.id)}
                    aria-label={`Open job card ${job.jobId} for ${job.customerName}`}
                    className="w-full text-left px-5 py-4 hover:bg-[#1E2228] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-orange-400"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="font-mono text-sm font-bold text-orange-300">
                          {job.jobId}
                        </span>
                        <span className="text-zinc-600" aria-hidden="true">·</span>
                        <span className="text-base font-semibold text-[#F4F5F7]">
                          {job.customerName}
                        </span>
                        {job.isSample && (
                          <>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="text-xs font-medium text-amber-300/90">
                              Fictional Sample
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-sm text-[#A1A8B3]">
                        <VehicleTypeIcon type={job.vehicleType} className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span>{formatVehicleSummary(job)}</span>
                      </div>
                      <p className="text-[15px] text-[#E4E7EC] line-clamp-1">{job.complaint}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8E96A3] tabular-nums">
                        <span>Date: {formatDisplayDate(job.date)}</span>
                        {job.checks.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {doneChecks}/{job.checks.length} checks verified
                            </span>
                          </>
                        )}
                        {job.partsUsed.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {job.partsUsed.length} {job.partsUsed.length === 1 ? 'part' : 'parts'} used
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <StatusBadge status={job.status} />
                      <ArrowRight className="w-4 h-4 text-zinc-500 hidden sm:block" aria-hidden="true" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
