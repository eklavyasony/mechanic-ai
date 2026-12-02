import { useState } from 'react';
import {
  Stethoscope,
  Loader2,
  AlertTriangle,
  RefreshCw,
  ShieldAlert,
  CheckSquare,
  Square,
  Send,
  HelpCircle,
  Sparkles,
  Info,
  Save,
  ClipboardCheck,
  Plus,
  X,
} from 'lucide-react';
import { SAMPLE_SYMPTOM_CASE } from '../data/demoData';
import { requestDiagnosticGuidance, requestFollowupReply } from '../services/aiClient';
import type {
  ChatMessage,
  CheckItem,
  DiagnosticInput,
  DiagnosticResponse,
  EngineType,
  JobCard,
  JobStatus,
  VehicleType,
} from '../types/workshop';
import {
  ADVISORY_DISCLAIMER,
  collectUniqueChecks,
  sortCausesByLikelihood,
  validateSymptomInput,
} from '../utils/workshopLogic';
import { LikelihoodLabel, VehicleTypeIcon } from './StatusBadge';

const VEHICLE_TYPES: VehicleType[] = ['Bike', 'Car', 'Scooter'];
const ENGINE_TYPES: EngineType[] = ['Petrol', 'Diesel', 'Electric'];
const OCCURRENCE_PRESETS = ['Cold start', 'Braking', 'Idle', 'High speed'];
const STATUS_OPTIONS: JobStatus[] = ['New', 'In Progress', 'Waiting for Parts', 'Completed'];

interface DiagnosticViewProps {
  existingJobCards: JobCard[];
  onSaveNewJobCard: (params: {
    customerName: string;
    contact: string;
    diagnosticInput: DiagnosticInput;
    checks: CheckItem[];
    confirmedNotes: string;
    partsUsed: string[];
    status: JobStatus;
  }) => Promise<void>;
  onUpdateExistingJobCard: (
    jobId: string,
    params: {
      diagnosticInput: DiagnosticInput;
      checks: CheckItem[];
      confirmedNotes: string;
      partsUsed: string[];
      status: JobStatus;
    },
  ) => Promise<void>;
}

export function DiagnosticView({
  existingJobCards,
  onSaveNewJobCard,
  onUpdateExistingJobCard,
}: DiagnosticViewProps) {
  const [form, setForm] = useState<DiagnosticInput>({
    vehicleType: 'Scooter',
    make: '',
    model: '',
    year: '',
    engineType: 'Petrol',
    engineSpec: '',
    complaint: '',
    whenOccurs: '',
  });

  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [analysis, setAnalysis] = useState<DiagnosticResponse | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});

  // Follow-up conversation state (Step 1 Clarify replies)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [followupInput, setFollowupInput] = useState('');
  const [followupLoading, setFollowupLoading] = useState(false);
  const [followupError, setFollowupError] = useState('');
  const [lastFailedFollowup, setLastFailedFollowup] = useState('');

  // Inline Mechanic Control Panel state
  const [saveMode, setSaveMode] = useState<'new' | 'existing'>('new');
  const [targetJobId, setTargetJobId] = useState<string>(existingJobCards[0]?.id ?? '');
  const [customerName, setCustomerName] = useState('');
  const [contact, setContact] = useState('');
  const [confirmedNotes, setConfirmedNotes] = useState('');
  const [partsUsed, setPartsUsed] = useState<string[]>([]);
  const [newPartText, setNewPartText] = useState('');
  const [jobStatus, setJobStatus] = useState<JobStatus>('New');
  const [controlError, setControlError] = useState('');
  const [savingJob, setSavingJob] = useState(false);

  const handleLoadSample = () => {
    setForm({ ...SAMPLE_SYMPTOM_CASE });
    setFormError('');
    setApiError('');
  };

  const runDiagnosis = async () => {
    const missing = validateSymptomInput(form);
    if (missing.length > 0) {
      setFormError(
        `Please fill in the required fields before requesting guidance: ${missing.join(' and ')}.`,
      );
      return;
    }
    setFormError('');
    setApiError('');
    setLoading(true);
    setChatMessages([]);
    setFollowupError('');
    setControlError('');

    try {
      const result = await requestDiagnosticGuidance(form);
      setAnalysis(result);
      setCheckedMap({});
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Could not get AI guidance right now. Please tap Retry.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runDiagnosis();
  };

  const toggleSuggestedCheck = (label: string) => {
    setCheckedMap((prev) => ({
      ...prev,
      [label]: !prev[label],
    }));
  };

  const sendFollowup = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || !analysis || followupLoading) return;

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setFollowupInput('');
    setFollowupError('');
    setLastFailedFollowup('');
    setFollowupLoading(true);

    try {
      const reply = await requestFollowupReply({
        diagnosticInput: form,
        initialAnalysis: analysis,
        history: chatMessages,
        question: clean,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `msg-a-${Date.now()}`,
          role: 'assistant',
          text: reply,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setFollowupError(
        err instanceof Error
          ? err.message
          : 'Could not send your follow-up right now. Please tap Retry.',
      );
      setLastFailedFollowup(clean);
      setChatMessages(chatMessages);
    } finally {
      setFollowupLoading(false);
    }
  };

  const handleFollowupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendFollowup(followupInput);
  };

  const handleCopyTickedToNotes = () => {
    const ticked = Object.entries(checkedMap)
      .filter(([, done]) => done)
      .map(([label]) => `- Verified: ${label}`);
    if (ticked.length === 0) return;
    setConfirmedNotes((prev) =>
      prev.trim() ? `${prev.trim()}\n${ticked.join('\n')}` : ticked.join('\n'),
    );
  };

  const handleAddPart = () => {
    const clean = newPartText.trim();
    if (!clean) return;
    setPartsUsed((prev) => [...prev, clean]);
    setNewPartText('');
  };

  const handleConfirmAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!analysis) return;
    setControlError('');

    const checks = collectUniqueChecks(analysis, checkedMap);

    if (saveMode === 'new') {
      if (!customerName.trim()) {
        setControlError('Please enter the Customer Name before saving the job card.');
        return;
      }
      setSavingJob(true);
      try {
        await onSaveNewJobCard({
          customerName,
          contact,
          diagnosticInput: form,
          checks,
          confirmedNotes,
          partsUsed,
          status: jobStatus,
        });
      } catch (err) {
        setControlError(err instanceof Error ? err.message : 'Could not save job card.');
      } finally {
        setSavingJob(false);
      }
    } else {
      const idToUpdate = targetJobId || existingJobCards[0]?.id;
      if (!idToUpdate) {
        setControlError('Please select an existing job card to update.');
        return;
      }
      setSavingJob(true);
      try {
        await onUpdateExistingJobCard(idToUpdate, {
          diagnosticInput: form,
          checks,
          confirmedNotes,
          partsUsed,
          status: jobStatus,
        });
      } catch (err) {
        setControlError(err instanceof Error ? err.message : 'Could not update job card.');
      } finally {
        setSavingJob(false);
      }
    }
  };

  const sortedCauses = analysis ? sortCausesByLikelihood(analysis.possible_causes) : [];
  const combinedChecklist = analysis ? collectUniqueChecks(analysis, checkedMap) : [];
  const tickedCount = combinedChecklist.filter((c) => c.done).length;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F5F7]">
            Symptom Checker
          </h1>
          <p className="mt-1 text-[15px] text-[#A1A8B3]">
            Enter vehicle details and the customer complaint to receive advisory inspection guidance.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#20242A] hover:bg-[#2A3038] border border-[#343B45] text-[#F4F5F7] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-orange-400" aria-hidden="true" />
          Load Sample Case
        </button>
      </div>

      {/* Symptom Entry Form */}
      <form
        onSubmit={handleFormSubmit}
        noValidate
        className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 sm:p-6 space-y-5"
      >
        {/* Vehicle Type */}
        <div>
          <span className="block text-sm font-medium text-[#D1D6DF] mb-2">Vehicle Type</span>
          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Vehicle type">
            {VEHICLE_TYPES.map((type) => {
              const active = form.vehicleType === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setForm((prev) => ({ ...prev, vehicleType: type }))}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-sm sm:text-[15px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-orange-500/15 border-orange-500 text-orange-300'
                      : 'bg-[#111315] border-[#2C313A] text-[#A1A8B3] hover:text-[#F4F5F7] hover:border-zinc-500'
                  }`}
                >
                  <VehicleTypeIcon type={type} className="w-4 h-4" />
                  {type}
                </button>
              );
            })}
          </div>
        </div>

        {/* Make, Model, Year */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="diag-make" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
              Make *
            </label>
            <input
              id="diag-make"
              type="text"
              value={form.make}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, make: e.target.value }));
                if (formError) setFormError('');
              }}
              placeholder="e.g. Honda"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="diag-model" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
              Model *
            </label>
            <input
              id="diag-model"
              type="text"
              value={form.model}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, model: e.target.value }));
                if (formError) setFormError('');
              }}
              placeholder="e.g. Activa 5G"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label htmlFor="diag-year" className="block text-sm font-medium text-[#D1D6DF] mb-1.5">
              Year
            </label>
            <input
              id="diag-year"
              type="text"
              inputMode="numeric"
              value={form.year}
              onChange={(e) => setForm((prev) => ({ ...prev, year: e.target.value }))}
              placeholder="e.g. 2018"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 font-mono text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Engine Type + Optional Size */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <span className="block text-sm font-medium text-[#D1D6DF] mb-2">Engine Type</span>
            <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Engine type">
              {ENGINE_TYPES.map((eng) => {
                const active = form.engineType === eng;
                return (
                  <button
                    key={eng}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setForm((prev) => ({ ...prev, engineType: eng }))}
                    className={`min-h-[46px] px-3 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-orange-500/15 border-orange-500 text-orange-300'
                        : 'bg-[#111315] border-[#2C313A] text-[#A1A8B3] hover:text-[#F4F5F7]'
                    }`}
                  >
                    {eng}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="diag-spec" className="block text-sm font-medium text-[#D1D6DF] mb-2">
              Engine Size (optional)
            </label>
            <input
              id="diag-spec"
              type="text"
              value={form.engineSpec}
              onChange={(e) => setForm((prev) => ({ ...prev, engineSpec: e.target.value }))}
              placeholder="e.g. 110cc or 1.2L"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {/* Customer Complaint & When It Occurs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="diag-complaint"
              className="block text-sm font-medium text-[#D1D6DF] mb-1.5"
            >
              Customer Complaint *
            </label>
            <textarea
              id="diag-complaint"
              rows={3}
              value={form.complaint}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, complaint: e.target.value }));
                if (formError) setFormError('');
              }}
              placeholder="Describe the symptom in everyday words, e.g. Hard to start on cold mornings"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="diag-when" className="block text-sm font-medium text-[#D1D6DF]">
              When It Occurs
            </label>
            <input
              id="diag-when"
              type="text"
              value={form.whenOccurs}
              onChange={(e) => setForm((prev) => ({ ...prev, whenOccurs: e.target.value }))}
              placeholder="e.g. Cold start, braking, idle, high speed"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {OCCURRENCE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, whenOccurs: preset }))}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#111315] hover:bg-[#232830] border border-[#2C313A] text-xs font-medium text-[#C3C9D4] transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            data-testid="symptom-validation-error"
            className="flex items-start gap-2.5 rounded-lg bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-200"
          >
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {/* Submit Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[#8E96A3]">
            AI gives advisory possibilities only — never a confirmed fault or unsafe procedure.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 active:scale-[0.99] text-[#111315] font-bold text-[15px] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                Checking symptoms...
              </>
            ) : (
              <>
                <Stethoscope className="w-5 h-5" aria-hidden="true" />
                Get AI Guidance
              </>
            )}
          </button>
        </div>
      </form>

      {/* Loading Indicator */}
      {loading && (
        <div
          aria-live="polite"
          className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-8 flex flex-col items-center justify-center text-center gap-3"
        >
          <Loader2 className="w-8 h-8 text-orange-400 animate-spin" aria-hidden="true" />
          <p className="text-base font-semibold text-[#F4F5F7]">
            Preparing advisory inspection guidance...
          </p>
          <p className="text-sm text-[#A1A8B3]">
            Organising clarifying questions, unconfirmed possibilities, and safe physical checks.
          </p>
        </div>
      )}

      {/* Error State with Retry */}
      {!loading && apiError && (
        <div
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-red-200">Unable to load AI guidance</h2>
              <p className="text-sm text-red-200/85 mt-1">{apiError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void runDiagnosis()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-[#111315] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* AI Guidance + Mechanic Control Panel */}
      {!loading && analysis && (
        <div className="space-y-8" data-testid="ai-response-panel">
          {/* Advisory Notice */}
          <div
            data-testid="diagnostic-disclaimer"
            className="flex items-start gap-3 rounded-xl bg-[#1E2229] border border-[#323945] px-4 py-3.5"
          >
            <Info className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm space-y-0.5">
              <p className="font-bold text-[#F4F5F7]">
                Unconfirmed Possibilities Only — Advisory Guidance
              </p>
              <p className="text-[#C3C9D4]">{analysis.disclaimer || ADVISORY_DISCLAIMER}</p>
            </div>
          </div>

          {/* STEP 1: CLARIFY */}
          <section
            aria-labelledby="step-clarify-heading"
            className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <HelpCircle className="w-5 h-5 text-orange-400 shrink-0" aria-hidden="true" />
              <h2 id="step-clarify-heading" className="text-lg font-bold text-[#F4F5F7]">
                Step 1 · Clarify Symptom Details
              </h2>
            </div>

            {analysis.clarifying_questions.length > 0 ? (
              <div className="space-y-2.5">
                <p className="text-sm text-[#A1A8B3]">
                  Tap a question below to answer it and narrow down your inspection:
                </p>
                <ul className="space-y-2">
                  {analysis.clarifying_questions.map((q, idx) => (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => setFollowupInput(`Answer to "${q}": `)}
                        className="w-full text-left px-4 py-3 rounded-lg bg-[#13161A] hover:bg-[#1E232A] border border-[#262B33] text-sm text-[#E4E7EC] transition-colors cursor-pointer"
                      >
                        {idx + 1}. {q}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-[#A1A8B3]">
                You can share extra observations (warning lights, sounds, or test readings) below to refine the guidance.
              </p>
            )}

            {chatMessages.length > 0 && (
              <div
                className="space-y-3 max-h-80 overflow-y-auto pt-2 border-t border-[#252A32]"
                data-testid="followup-chat-list"
              >
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-4 py-3 text-[15px] leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-orange-500/15 border border-orange-500/30 text-[#F4F5F7] ml-4 sm:ml-8'
                        : 'bg-[#13161A] border border-[#262B33] text-[#E4E7EC] mr-4 sm:mr-8 whitespace-pre-line'
                    }`}
                  >
                    <p className="text-xs font-semibold mb-1 text-[#A1A8B3]">
                      {msg.role === 'user' ? 'Mechanic' : 'MechanicAI (Advisory)'}
                    </p>
                    <div>{msg.text}</div>
                  </div>
                ))}
              </div>
            )}

            {followupLoading && (
              <div className="flex items-center gap-2 text-sm text-[#A1A8B3]">
                <Loader2 className="w-4 h-4 text-orange-400 animate-spin" aria-hidden="true" />
                Updating advisory guidance...
              </div>
            )}

            {followupError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-200"
              >
                <span>{followupError}</span>
                {lastFailedFollowup && (
                  <button
                    type="button"
                    onClick={() => void sendFollowup(lastFailedFollowup)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-orange-500 hover:bg-orange-400 text-[#111315] font-semibold text-xs cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Retry
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleFollowupSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="followup-input" className="sr-only">
                Reply to clarifying questions or ask a follow-up
              </label>
              <input
                id="followup-input"
                type="text"
                value={followupInput}
                onChange={(e) => setFollowupInput(e.target.value)}
                placeholder="Reply to a clarifying question or share what you observed..."
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                disabled={followupLoading || !followupInput.trim()}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#232830] hover:bg-[#2F3642] border border-[#343B45] text-[#F4F5F7] font-semibold text-sm transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4 text-orange-400" aria-hidden="true" />
                Send Reply
              </button>
            </form>
          </section>

          {/* STEP 2: ANALYSE (UNCONFIRMED POSSIBILITIES) */}
          <section aria-labelledby="step-analyse-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="step-analyse-heading" className="text-lg font-bold text-[#F4F5F7]">
                Step 2 · Analyse — Unconfirmed Possibilities
              </h2>
              <span className="text-xs font-semibold text-amber-300">
                Ranked by likelihood · Verify physically before repair
              </span>
            </div>

            {sortedCauses.length === 0 ? (
              <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 text-sm text-[#A1A8B3]">
                Answer the clarifying questions above to receive ranked possible causes.
              </div>
            ) : (
              <div className="space-y-3.5" data-testid="possible-causes-list">
                {sortedCauses.map((item, idx) => (
                  <article
                    key={`${item.cause}-${idx}`}
                    className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3 className="text-base sm:text-lg font-bold text-[#F4F5F7]">
                        {idx + 1}. {item.cause}
                      </h3>
                      <LikelihoodLabel likelihood={item.likelihood} />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#8E96A3] mb-1">
                        Why this may fit the symptom
                      </p>
                      <p className="text-[15px] text-[#D1D6DF] leading-relaxed">{item.why}</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* STEP 3: VERIFY (SAFE CHECKLIST + SPECIALIST WARNING) */}
          <section aria-labelledby="step-verify-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="step-verify-heading" className="text-lg font-bold text-[#F4F5F7]">
                Step 3 · Verify — Safe Physical Inspection Checklist
              </h2>
              <span className="text-xs text-[#A1A8B3] tabular-nums">
                {tickedCount} of {combinedChecklist.length} checked
              </span>
            </div>

            <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 space-y-3">
              <p className="text-sm text-[#A1A8B3]">
                Tick each safe inspection step after checking the vehicle physically:
              </p>
              <ul className="space-y-2" data-testid="safe-checklist">
                {combinedChecklist.map((check) => (
                  <li key={check.id}>
                    <button
                      type="button"
                      aria-pressed={check.done}
                      onClick={() => toggleSuggestedCheck(check.label)}
                      className={`w-full text-left flex items-start gap-3 min-h-[46px] px-4 py-3 rounded-lg border transition-colors cursor-pointer ${
                        check.done
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                          : 'bg-[#13161A] border-[#262B33] text-[#E4E7EC] hover:border-zinc-500'
                      }`}
                    >
                      {check.done ? (
                        <CheckSquare
                          className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <Square
                          className="w-5 h-5 text-zinc-500 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-[15px] leading-snug">{check.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Specialist / Safety Warning */}
            <div
              data-testid="needs-professional-section"
              className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-5 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
                <h3 className="text-base font-bold text-amber-200">
                  When Specialized Diagnostic Tools or a Qualified Technician Are Needed
                </h3>
              </div>
              {analysis.needs_professional.length > 0 ? (
                <ul className="space-y-1.5 text-[15px] text-amber-100/90 list-disc pl-5">
                  {analysis.needs_professional.map((warning, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {warning}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-amber-100/90">
                  Refer to a qualified technician or specialized diagnostic scanner for any fuel-system, braking, airbag, ECU, or high-voltage EV safety checks. Never bypass vehicle safety systems.
                </p>
              )}
            </div>
          </section>

          {/* MECHANIC CONTROL PANEL (INLINE REVIEW, EDIT & CONFIRM) */}
          <section
            aria-labelledby="mechanic-control-heading"
            data-testid="mechanic-control-panel"
            className="rounded-xl bg-[#181B1F] border-2 border-orange-500/45 p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#2A2F37]">
              <div className="flex items-start gap-3">
                <ClipboardCheck className="w-6 h-6 text-orange-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 id="mechanic-control-heading" className="text-xl font-bold text-[#F4F5F7]">
                    Mechanic Control Panel
                  </h2>
                  <p className="text-sm text-[#A1A8B3] mt-0.5">
                    Review, edit, and record only what you physically confirmed before saving to a Job Card.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleConfirmAndSave} className="space-y-5">
              {/* Save Mode */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#111315] border border-[#262B33]">
                <button
                  type="button"
                  onClick={() => {
                    setSaveMode('new');
                    setControlError('');
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    saveMode === 'new'
                      ? 'bg-orange-500 text-[#111315]'
                      : 'text-[#A1A8B3] hover:text-[#F4F5F7]'
                  }`}
                >
                  Create New Job Card
                </button>
                <button
                  type="button"
                  disabled={existingJobCards.length === 0}
                  onClick={() => {
                    setSaveMode('existing');
                    if (!targetJobId && existingJobCards[0]) {
                      setTargetJobId(existingJobCards[0].id);
                    }
                    setControlError('');
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    saveMode === 'existing'
                      ? 'bg-orange-500 text-[#111315]'
                      : 'text-[#A1A8B3] hover:text-[#F4F5F7]'
                  }`}
                >
                  Update Existing Job Card
                </button>
              </div>

              {controlError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-200"
                >
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{controlError}</span>
                </div>
              )}

              {saveMode === 'new' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="ctrl-customer-name"
                      className="block text-sm font-medium text-[#D1D6DF] mb-1.5"
                    >
                      Customer Name *
                    </label>
                    <input
                      id="ctrl-customer-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Rohan Sharma"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ctrl-contact"
                      className="block text-sm font-medium text-[#D1D6DF] mb-1.5"
                    >
                      Phone / Email
                    </label>
                    <input
                      id="ctrl-contact"
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="e.g. 98290 55123 · rohan@example.com"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="ctrl-existing-job"
                    className="block text-sm font-medium text-[#D1D6DF] mb-1.5"
                  >
                    Select Job Card to Update
                  </label>
                  <select
                    id="ctrl-existing-job"
                    value={targetJobId || existingJobCards[0]?.id || ''}
                    onChange={(e) => setTargetJobId(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
                  >
                    {existingJobCards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.jobId} — {card.customerName} ({card.make} {card.model} · {card.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Job Status */}
              <div>
                <span className="block text-sm font-medium text-[#D1D6DF] mb-2">Job Status</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STATUS_OPTIONS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={jobStatus === st}
                      onClick={() => setJobStatus(st)}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                        jobStatus === st
                          ? 'bg-orange-500/15 border-orange-500 text-orange-300'
                          : 'bg-[#111315] border-[#2C313A] text-[#A1A8B3] hover:text-[#F4F5F7]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Confirmed Inspection Notes */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="ctrl-confirmed-notes"
                    className="block text-sm font-medium text-[#D1D6DF]"
                  >
                    Mechanic-Confirmed Inspection Notes (editable)
                  </label>
                  {tickedCount > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyTickedToNotes}
                      className="text-xs font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
                    >
                      Insert {tickedCount} checked {tickedCount === 1 ? 'item' : 'items'}
                    </button>
                  )}
                </div>
                <textarea
                  id="ctrl-confirmed-notes"
                  rows={3}
                  value={confirmedNotes}
                  onChange={(e) => setConfirmedNotes(e.target.value)}
                  placeholder="Write what you actually inspected and confirmed on the vehicle..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] focus:outline-none focus:border-orange-500"
                />
              </div>

              {/* Parts Used */}
              <div className="space-y-2">
                <span className="block text-sm font-medium text-[#D1D6DF]">
                  Parts Used (optional)
                </span>
                {partsUsed.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {partsUsed.map((part, idx) => (
                      <li
                        key={`${part}-${idx}`}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#13161A] border border-[#2D333C] text-sm text-[#E4E7EC]"
                      >
                        <span>{part}</span>
                        <button
                          type="button"
                          onClick={() => setPartsUsed((prev) => prev.filter((_, i) => i !== idx))}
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
                  <label htmlFor="ctrl-part-input" className="sr-only">
                    Add part used
                  </label>
                  <input
                    id="ctrl-part-input"
                    type="text"
                    value={newPartText}
                    onChange={(e) => setNewPartText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddPart();
                      }
                    }}
                    placeholder="e.g. NGK Spark Plug, Air Filter"
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-sm focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddPart}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#232830] hover:bg-[#2E3540] text-[#F4F5F7] font-semibold text-sm cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Add Part
                  </button>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingJob}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#111315] font-bold text-[15px] transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {savingJob ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-5 h-5" aria-hidden="true" />
                      Confirm &amp; Save to Job Card
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
