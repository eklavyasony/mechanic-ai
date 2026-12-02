import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckSquare,
  Square,
  FileText,
  Save,
  ArrowLeft,
  Wrench,
  AlertCircle,
  X,
  Search,
  Loader2,
} from 'lucide-react';
import type { CheckItem, EngineType, JobCard, JobStatus, VehicleType } from '../types/workshop';
import {
  filterJobCards,
  formatDisplayDate,
  formatVehicleSummary,
} from '../utils/workshopLogic';
import { StatusBadge, VehicleTypeIcon } from './StatusBadge';
import { GoogleSheetsSyncPanel } from './GoogleSheetsSyncPanel';

const STATUS_OPTIONS: JobStatus[] = ['New', 'In Progress', 'Waiting for Parts', 'Completed'];
const VEHICLE_TYPES: VehicleType[] = ['Bike', 'Car', 'Scooter'];
const ENGINE_TYPES: EngineType[] = ['Petrol', 'Diesel', 'Electric'];

interface JobCardsViewProps {
  jobCards: JobCard[];
  initialFilter: JobStatus | 'All';
  selectedJobId: string | null;
  onSelectJob: (jobId: string | null) => void;
  onCreateJobCard: (
    job: Omit<JobCard, 'id' | 'jobId' | 'updatedAt' | 'isSample'>,
  ) => Promise<JobCard>;
  onUpdateJobCard: (job: JobCard) => Promise<void>;
  onDeleteJobCard: (jobId: string) => Promise<void>;
  onImportJobCards: (imported: JobCard[]) => Promise<number>;
  onOpenSummary: (job: JobCard) => void;
}

function emptyDraft(): Omit<JobCard, 'id' | 'jobId' | 'updatedAt' | 'isSample'> {
  return {
    customerName: '',
    contact: '',
    vehicleType: 'Scooter',
    make: '',
    model: '',
    year: '',
    engineType: 'Petrol',
    engineSpec: '',
    complaint: '',
    whenOccurs: '',
    checks: [],
    confirmedNotes: '',
    partsUsed: [],
    status: 'New',
    date: new Date().toISOString().slice(0, 10),
  };
}

export function JobCardsView({
  jobCards,
  initialFilter,
  selectedJobId,
  onSelectJob,
  onCreateJobCard,
  onUpdateJobCard,
  onDeleteJobCard,
  onImportJobCards,
  onOpenSummary,
}: JobCardsViewProps) {
  const [statusFilter, setStatusFilter] = useState<JobStatus | 'All'>(initialFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);

  useEffect(() => {
    setStatusFilter(initialFilter);
  }, [initialFilter]);

  const activeJob = selectedJobId ? jobCards.find((j) => j.id === selectedJobId) ?? null : null;

  const [draft, setDraft] = useState<Omit<JobCard, 'id' | 'jobId' | 'updatedAt' | 'isSample'>>(
    emptyDraft(),
  );
  const [newCheckText, setNewCheckText] = useState('');
  const [newPartText, setNewPartText] = useState('');
  const [saveFeedback, setSaveFeedback] = useState('');
  const [validationError, setValidationError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setValidationError('');
    setSaveFeedback('');
    setConfirmDeleteId(null);
    if (creatingNew) {
      setDraft(emptyDraft());
    } else if (activeJob) {
      setDraft({
        customerName: activeJob.customerName,
        contact: activeJob.contact,
        vehicleType: activeJob.vehicleType,
        make: activeJob.make,
        model: activeJob.model,
        year: activeJob.year,
        engineType: activeJob.engineType,
        engineSpec: activeJob.engineSpec,
        complaint: activeJob.complaint,
        whenOccurs: activeJob.whenOccurs,
        checks: activeJob.checks.map((c) => ({ ...c })),
        confirmedNotes: activeJob.confirmedNotes,
        partsUsed: [...activeJob.partsUsed],
        status: activeJob.status,
        date: activeJob.date,
      });
    }
  }, [activeJob, creatingNew]);

  const filteredJobs = useMemo(
    () => filterJobCards(jobCards, searchQuery, statusFilter),
    [jobCards, searchQuery, statusFilter],
  );

  const handleToggleCheck = (checkId: string) => {
    setDraft((prev) => ({
      ...prev,
      checks: prev.checks.map((c) => (c.id === checkId ? { ...c, done: !c.done } : c)),
    }));
  };

  const handleAddCheck = () => {
    const clean = newCheckText.trim();
    if (!clean) return;
    const item: CheckItem = {
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: clean,
      done: false,
    };
    setDraft((prev) => ({ ...prev, checks: [...prev.checks, item] }));
    setNewCheckText('');
  };

  const handleRemoveCheck = (checkId: string) => {
    setDraft((prev) => ({
      ...prev,
      checks: prev.checks.filter((c) => c.id !== checkId),
    }));
  };

  const handleAddPart = () => {
    const clean = newPartText.trim();
    if (!clean) return;
    setDraft((prev) => ({
      ...prev,
      partsUsed: [...prev.partsUsed, clean],
    }));
    setNewPartText('');
  };

  const handleRemovePart = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      partsUsed: prev.partsUsed.filter((_, idx) => idx !== index),
    }));
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (!draft.customerName.trim()) {
      setValidationError('Customer Name is required.');
      return;
    }
    if (!draft.complaint.trim()) {
      setValidationError('Original Complaint is required.');
      return;
    }

    const cleanedDraft = {
      ...draft,
      customerName: draft.customerName.trim(),
      contact: draft.contact.trim(),
      make: draft.make.trim(),
      model: draft.model.trim(),
      year: draft.year.trim(),
      engineSpec: draft.engineSpec.trim(),
      complaint: draft.complaint.trim(),
      whenOccurs: draft.whenOccurs.trim(),
      confirmedNotes: draft.confirmedNotes.trim(),
      date: draft.date || new Date().toISOString().slice(0, 10),
    };

    setSaving(true);
    try {
      if (creatingNew) {
        const created = await onCreateJobCard(cleanedDraft);
        setCreatingNew(false);
        onSelectJob(created.id);
        setSaveFeedback(`Created ${created.jobId}.`);
      } else if (activeJob) {
        await onUpdateJobCard({
          ...activeJob,
          ...cleanedDraft,
          updatedAt: new Date().toISOString(),
        });
        setSaveFeedback('Changes saved.');
      }
      window.setTimeout(() => setSaveFeedback(''), 3000);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Could not save job card.');
    } finally {
      setSaving(false);
    }
  };

  // Detail / Editor View
  if (creatingNew || activeJob) {
    const currentJobForSummary: JobCard | null = activeJob
      ? {
          ...activeJob,
          ...draft,
        }
      : null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setCreatingNew(false);
              onSelectJob(null);
            }}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#181B1F] border border-[#2A2F37] hover:border-zinc-500 text-sm font-medium text-[#E4E7EC] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Job Cards
          </button>

          {currentJobForSummary && (
            <button
              type="button"
              onClick={() => onOpenSummary(currentJobForSummary)}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#111315] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              Customer Summary
            </button>
          )}
        </div>

        <form
          onSubmit={handleSaveEditor}
          className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#252A32]">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#F4F5F7]">
                {creatingNew ? 'Create New Job Card' : `Job Card · ${activeJob?.jobId}`}
              </h1>
              {activeJob && (
                <p className="text-xs text-[#8E96A3] mt-1 tabular-nums">
                  Date: {formatDisplayDate(activeJob.date)} · Last updated{' '}
                  {formatDisplayDate(activeJob.updatedAt)}
                  {activeJob.isSample ? ' · Fictional Sample Record' : ''}
                </p>
              )}
            </div>
            <StatusBadge status={draft.status} />
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-lg bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-200"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {saveFeedback && (
            <div
              role="status"
              className="rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-sm font-medium text-emerald-200"
            >
              {saveFeedback}
            </div>
          )}

          {/* Status Selector */}
          <div>
            <span className="block text-sm font-medium text-[#D1D6DF] mb-2">Status</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Job status">
              {STATUS_OPTIONS.map((status) => {
                const active = draft.status === status;
                let activeClass = 'bg-zinc-500/25 border-zinc-400 text-zinc-100';
                if (status === 'In Progress') {
                  activeClass = 'bg-amber-500/20 border-amber-400 text-amber-200';
                } else if (status === 'Waiting for Parts') {
                  activeClass = 'bg-sky-500/20 border-sky-400 text-sky-200';
                } else if (status === 'Completed') {
                  activeClass = 'bg-emerald-500/20 border-emerald-400 text-emerald-200';
                }
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDraft((prev) => ({ ...prev, status }))}
                    className={`min-h-[46px] px-3 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? activeClass
                        : 'bg-[#111315] border-[#2C313A] text-[#A1A8B3] hover:text-[#F4F5F7]'
                    }`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customer, Contact, Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="job-customer" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                Customer Name *
              </label>
              <input
                id="job-customer"
                type="text"
                value={draft.customerName}
                onChange={(e) => setDraft((prev) => ({ ...prev, customerName: e.target.value }))}
                placeholder="e.g. Aarav Patel"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label htmlFor="job-contact" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                Phone / Email
              </label>
              <input
                id="job-contact"
                type="text"
                value={draft.contact}
                onChange={(e) => setDraft((prev) => ({ ...prev, contact: e.target.value }))}
                placeholder="98000 11223 · name@example.com"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label htmlFor="job-date" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                Date
              </label>
              <input
                id="job-date"
                type="date"
                value={draft.date}
                onChange={(e) => setDraft((prev) => ({ ...prev, date: e.target.value }))}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] font-mono text-[15px] focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {/* Vehicle Details */}
          <div className="space-y-4 pt-2 border-t border-[#252A32]">
            <h2 className="text-base font-semibold text-[#F4F5F7]">Vehicle Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              <div>
                <label htmlFor="job-vtype" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                  Type
                </label>
                <select
                  id="job-vtype"
                  value={draft.vehicleType}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, vehicleType: e.target.value as VehicleType }))
                  }
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
                >
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="job-make" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                  Make
                </label>
                <input
                  id="job-make"
                  type="text"
                  value={draft.make}
                  onChange={(e) => setDraft((prev) => ({ ...prev, make: e.target.value }))}
                  placeholder="Honda"
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label htmlFor="job-model" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                  Model
                </label>
                <input
                  id="job-model"
                  type="text"
                  value={draft.model}
                  onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                  placeholder="Activa 5G"
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label htmlFor="job-year" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                  Year
                </label>
                <input
                  id="job-year"
                  type="text"
                  value={draft.year}
                  onChange={(e) => setDraft((prev) => ({ ...prev, year: e.target.value }))}
                  placeholder="2018"
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] font-mono text-[15px] focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label htmlFor="job-engine" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                  Engine
                </label>
                <select
                  id="job-engine"
                  value={draft.engineType}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, engineType: e.target.value as EngineType }))
                  }
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
                >
                  {ENGINE_TYPES.map((eng) => (
                    <option key={eng} value={eng}>
                      {eng}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="job-spec" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
                  Size / cc
                </label>
                <input
                  id="job-spec"
                  type="text"
                  value={draft.engineSpec}
                  onChange={(e) => setDraft((prev) => ({ ...prev, engineSpec: e.target.value }))}
                  placeholder="110cc"
                  className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Original Complaint */}
          <div>
            <label htmlFor="job-complaint" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
              Original Complaint *
            </label>
            <textarea
              id="job-complaint"
              rows={2}
              value={draft.complaint}
              onChange={(e) => setDraft((prev) => ({ ...prev, complaint: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>

          {/* Inspection Checklist */}
          <div className="space-y-3 pt-2 border-t border-[#252A32]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F4F5F7]">Physical Inspection Checks</h2>
              <span className="text-xs text-[#8E96A3] tabular-nums">
                {draft.checks.filter((c) => c.done).length} of {draft.checks.length} verified
              </span>
            </div>

            {draft.checks.length > 0 && (
              <ul className="space-y-2">
                {draft.checks.map((check) => (
                  <li key={check.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={check.done}
                      onClick={() => handleToggleCheck(check.id)}
                      className={`flex-1 text-left flex items-start gap-3 min-h-[44px] px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                        check.done
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                          : 'bg-[#13161A] border-[#262B33] text-[#E4E7EC] hover:border-zinc-500'
                      }`}
                    >
                      {check.done ? (
                        <CheckSquare className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <Square className="w-5 h-5 text-zinc-500 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span className="text-[15px] leading-snug">{check.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveCheck(check.id)}
                      aria-label={`Remove check "${check.label}"`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-red-400 hover:bg-[#232830] transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-2">
              <label htmlFor="new-check-input" className="sr-only">
                Add physical check
              </label>
              <input
                id="new-check-input"
                type="text"
                value={newCheckText}
                onChange={(e) => setNewCheckText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCheck();
                  }
                }}
                placeholder="Add an inspection check..."
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-sm focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={handleAddCheck}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#232830] hover:bg-[#2E3540] text-[#F4F5F7] font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Check
              </button>
            </div>
          </div>

          {/* Confirmed Inspection Notes */}
          <div>
            <label htmlFor="job-notes" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
              Confirmed Inspection Notes (mechanic verified)
            </label>
            <textarea
              id="job-notes"
              rows={3}
              value={draft.confirmedNotes}
              onChange={(e) => setDraft((prev) => ({ ...prev, confirmedNotes: e.target.value }))}
              placeholder="Record confirmed findings and repair work completed..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>

          {/* Parts Used */}
          <div className="space-y-3">
            <span className="block text-sm font-medium text-[#D1D6DF]">Parts Used</span>
            {draft.partsUsed.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {draft.partsUsed.map((part, idx) => (
                  <li
                    key={`${part}-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#13161A] border border-[#2D333C] text-sm text-[#E4E7EC]"
                  >
                    <span>{part}</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePart(idx)}
                      aria-label={`Remove part ${part}`}
                      className="text-zinc-400 hover:text-red-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-2">
              <label htmlFor="new-part-input" className="sr-only">
                Add part used
              </label>
              <input
                id="new-part-input"
                type="text"
                value={newPartText}
                onChange={(e) => setNewPartText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPart();
                  }
                }}
                placeholder="e.g. Spark Plug, Air Filter"
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-sm focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={handleAddPart}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#232830] hover:bg-[#2E3540] text-[#F4F5F7] font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Part
              </button>
            </div>
          </div>

          {/* Save & Delete Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#252A32]">
            {activeJob ? (
              confirmDeleteId === activeJob.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-red-300 font-medium">Delete {activeJob.jobId}?</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteJobCard(activeJob.id);
                      onSelectJob(null);
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold cursor-pointer"
                  >
                    Yes, Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#232830] hover:bg-[#2C323C] text-[#E4E7EC] text-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeJob.id)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 font-medium text-sm transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  Delete Job Card
                </button>
              )
            ) : (
              <div />
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#111315] font-bold text-[15px] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              {creatingNew ? 'Create Job Card' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Combined Job Cards & Service History Search View
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F5F7]">
            Job Cards &amp; Service History
          </h1>
          <p className="mt-1 text-[15px] text-[#A1A8B3]">
            Create, edit, filter, and search stored visits and parts used by vehicle model or customer name.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreatingNew(true)}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#111315] font-bold text-[15px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          New Job Card
        </button>
      </div>

      {/* Google Sheets Integration */}
      <GoogleSheetsSyncPanel jobCards={jobCards} onImportJobCards={onImportJobCards} />

      {/* Service History Search & Status Filter */}
      <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-4 sm:p-5 space-y-4">
        <div className="relative">
          <label htmlFor="jobs-history-search" className="sr-only">
            Search past visits and parts by vehicle model or customer name
          </label>
          <Search
            className="w-5 h-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="jobs-history-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search service history by vehicle model (e.g. Activa, Swift) or customer name..."
            className="w-full min-h-[48px] pl-11 pr-11 py-3 rounded-xl bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-[#F4F5F7] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter job cards by status"
        >
          {(['All', ...STATUS_OPTIONS] as const).map((tab) => {
            const active = statusFilter === tab;
            const count =
              tab === 'All'
                ? jobCards.length
                : jobCards.filter((j) => j.status === tab).length;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(tab)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-orange-500/15 border-orange-500 text-orange-300'
                    : 'bg-[#111315] border-[#2A2F37] text-[#A1A8B3] hover:text-[#F4F5F7]'
                }`}
              >
                {tab} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Count */}
      <p className="text-sm text-[#A1A8B3] tabular-nums">
        Showing {filteredJobs.length} {filteredJobs.length === 1 ? 'record' : 'records'}
        {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ''}
      </p>

      {/* Cards Grid */}
      {filteredJobs.length === 0 ? (
        <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-10 text-center">
          <Wrench className="w-10 h-10 text-zinc-500 mx-auto" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#F4F5F7]">No matching job records</h2>
          <p className="mt-1 text-sm text-[#A1A8B3]">
            Try clearing the search query or switch the status filter above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="job-cards-grid">
          {filteredJobs.map((job) => (
            <article
              key={job.id}
              className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-sm font-bold text-orange-300">
                        {job.jobId}
                      </span>
                      <span className="text-zinc-600" aria-hidden="true">·</span>
                      <span className="text-xs text-[#8E96A3] tabular-nums">
                        {formatDisplayDate(job.date)}
                      </span>
                      {job.isSample && (
                        <>
                          <span className="text-zinc-600" aria-hidden="true">·</span>
                          <span className="text-xs font-medium text-amber-300/90">Sample</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-lg font-bold text-[#F4F5F7] mt-1 truncate">
                      {job.customerName}
                    </h2>
                    {job.contact && (
                      <p className="text-xs text-[#9BA3AF] mt-0.5 truncate">{job.contact}</p>
                    )}
                  </div>
                  <StatusBadge status={job.status} />
                </div>

                <div className="flex items-center gap-2 text-sm text-[#C3C9D4]">
                  <VehicleTypeIcon type={job.vehicleType} className="w-4 h-4 text-zinc-400 shrink-0" />
                  <span>{formatVehicleSummary(job)}</span>
                </div>

                <div className="space-y-1.5 text-sm">
                  <p className="text-[#E4E7EC]">
                    <span className="text-xs font-semibold text-[#8E96A3] block">Complaint</span>
                    {job.complaint}
                  </p>
                  {job.confirmedNotes && (
                    <p className="text-[#C3C9D4] line-clamp-2">
                      <span className="text-xs font-semibold text-[#8E96A3] block">
                        Confirmed Notes
                      </span>
                      {job.confirmedNotes}
                    </p>
                  )}
                </div>

                {job.partsUsed.length > 0 && (
                  <p className="text-xs text-[#A1A8B3]">
                    <span className="font-semibold text-[#D1D6DF]">Parts used: </span>
                    {job.partsUsed.join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#252A32]">
                <button
                  type="button"
                  onClick={() => onSelectJob(job.id)}
                  aria-label={`View and edit ${job.jobId} for ${job.customerName}`}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-lg bg-[#232830] hover:bg-[#2E3540] text-[#F4F5F7] font-semibold text-sm transition-colors cursor-pointer"
                >
                  View / Edit
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSummary(job)}
                  aria-label={`Open customer summary for ${job.jobId}`}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-orange-300 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  Customer Summary
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
