import { useEffect, useState } from 'react';
import {
  FileText,
  Copy,
  Check,
  Send,
  RefreshCw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Info,
  Wrench,
} from 'lucide-react';
import type { JobCard } from '../types/workshop';
import {
  requestCustomerSummary,
  sendCustomerUpdateWebhook,
} from '../services/aiClient';
import {
  buildZapierPayload,
  formatDisplayDate,
  formatVehicleSummary,
} from '../utils/workshopLogic';
import { StatusBadge, VehicleTypeIcon } from './StatusBadge';

interface CustomerSummaryViewProps {
  jobCards: JobCard[];
  initialJobId: string | null;
  zapierConfigured: boolean;
}

export function CustomerSummaryView({
  jobCards,
  initialJobId,
  zapierConfigured,
}: CustomerSummaryViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    initialJobId || jobCards[0]?.id || '',
  );
  const [summaryText, setSummaryText] = useState('');
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [copied, setCopied] = useState(false);

  // Zapier webhook state
  const [sendingWebhook, setSendingWebhook] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [showPayloadPreview, setShowPayloadPreview] = useState(false);

  useEffect(() => {
    if (initialJobId && jobCards.some((j) => j.id === initialJobId)) {
      setSelectedId(initialJobId);
    } else if (!jobCards.some((j) => j.id === selectedId)) {
      setSelectedId(jobCards[0]?.id || '');
    }
  }, [initialJobId, jobCards, selectedId]);

  const selectedJob = jobCards.find((j) => j.id === selectedId) ?? null;

  const generateSummary = async (job: JobCard) => {
    setLoadingSummary(true);
    setSummaryError('');
    setWebhookStatus(null);
    setCopied(false);
    try {
      const text = await requestCustomerSummary(job);
      setSummaryText(text);
    } catch (err) {
      setSummaryError(
        err instanceof Error
          ? err.message
          : 'Could not generate the customer summary right now. Please tap Retry.',
      );
    } finally {
      setLoadingSummary(false);
    }
  };

  useEffect(() => {
    if (selectedJob) {
      setSummaryText('');
      setSummaryError('');
      setWebhookStatus(null);
      setCopied(false);
    }
  }, [selectedJob?.id]);

  const handleCopy = async () => {
    if (!summaryText.trim()) return;
    let copiedSuccessfully = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(summaryText);
        copiedSuccessfully = true;
      }
    } catch {
      copiedSuccessfully = false;
    }

    if (!copiedSuccessfully) {
      try {
        const helper = document.createElement('textarea');
        helper.value = summaryText;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        copiedSuccessfully = document.execCommand('copy');
        document.body.removeChild(helper);
      } catch {
        copiedSuccessfully = false;
      }
    }

    if (copiedSuccessfully) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSendUpdate = async () => {
    if (!selectedJob || !summaryText.trim() || sendingWebhook) return;
    setSendingWebhook(true);
    setWebhookStatus(null);
    try {
      const result = await sendCustomerUpdateWebhook(selectedJob, summaryText);
      setWebhookStatus({
        type: 'success',
        message: `Customer update sent to Zapier webhook (${new Date(result.sentAt).toLocaleTimeString()}).`,
      });
    } catch (err) {
      const typedErr = err as Error & { configured?: boolean };
      setWebhookStatus({
        type: typedErr.configured === false ? 'info' : 'error',
        message:
          typedErr.message ||
          'Could not send customer update right now. Please check your Zapier webhook configuration.',
      });
    } finally {
      setSendingWebhook(false);
    }
  };

  if (jobCards.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F5F7]">
            Customer Summary
          </h1>
          <p className="mt-1 text-[15px] text-[#A1A8B3]">
            Generate a plain-language summary for any saved job card and send customer updates.
          </p>
        </div>
        <div className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-10 text-center">
          <Wrench className="w-10 h-10 text-zinc-500 mx-auto" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#F4F5F7]">No saved job cards yet</h2>
          <p className="mt-1 text-sm text-[#A1A8B3]">
            Save a job card from the Symptom Checker or Job Cards view first.
          </p>
        </div>
      </div>
    );
  }

  const payloadPreview = selectedJob
    ? JSON.stringify(buildZapierPayload(selectedJob, summaryText), null, 2)
    : '';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F5F7]">
          Customer Summary
        </h1>
        <p className="mt-1 text-[15px] text-[#A1A8B3]">
          Select a saved job card, generate an editable plain-language summary, copy it, or send a customer update via Zapier.
        </p>
      </div>

      {/* Job Card Selector + Record Snapshot */}
      <section className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="flex-1">
            <label
              htmlFor="summary-job-select"
              className="block text-sm font-medium text-[#D1D6DF] mb-1.5"
            >
              Select Saved Job Card
            </label>
            <select
              id="summary-job-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#111315] border border-[#2E343D] text-[#F4F5F7] text-[15px] focus:outline-none focus:border-orange-500"
            >
              {jobCards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.jobId} — {card.customerName} ({card.year} {card.make} {card.model} · {card.status})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={!selectedJob || loadingSummary}
            onClick={() => selectedJob && void generateSummary(selectedJob)}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#111315] font-bold text-[15px] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loadingSummary ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                Generating...
              </>
            ) : (
              <>
                <FileText className="w-5 h-5" aria-hidden="true" />
                {summaryText ? 'Regenerate Summary' : 'Generate Summary'}
              </>
            )}
          </button>
        </div>

        {/* Selected Job Details Strip */}
        {selectedJob && (
          <div className="rounded-xl bg-[#13161A] border border-[#262B33] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="font-mono text-sm font-bold text-orange-300">
                  {selectedJob.jobId}
                </span>
                <span className="text-zinc-600" aria-hidden="true">·</span>
                <span className="text-base font-semibold text-[#F4F5F7]">
                  {selectedJob.customerName}
                </span>
                {selectedJob.contact && (
                  <>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span className="text-xs text-[#9BA3AF]">{selectedJob.contact}</span>
                  </>
                )}
              </div>
              <StatusBadge status={selectedJob.status} />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#C3C9D4]">
              <span className="inline-flex items-center gap-1.5">
                <VehicleTypeIcon type={selectedJob.vehicleType} className="w-4 h-4 text-zinc-400" />
                {formatVehicleSummary(selectedJob)}
              </span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-xs text-[#8E96A3] tabular-nums">
                Date: {formatDisplayDate(selectedJob.date)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#22272F] text-sm">
              <div>
                <p className="text-xs font-semibold text-[#8E96A3]">Reported Complaint</p>
                <p className="text-[#E4E7EC] mt-0.5">{selectedJob.complaint}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#8E96A3]">Mechanic-Confirmed Notes</p>
                <p className="text-[#D1D6DF] mt-0.5">
                  {selectedJob.confirmedNotes || 'No confirmed inspection notes recorded yet.'}
                </p>
              </div>
            </div>

            {selectedJob.partsUsed.length > 0 && (
              <p className="text-xs text-[#A1A8B3]">
                <span className="font-semibold text-[#D1D6DF]">Parts used: </span>
                {selectedJob.partsUsed.join(' · ')}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Editable Summary Workspace */}
      <section className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#F4F5F7]">Editable Customer Repair Summary</h2>
            <p className="text-sm text-[#A1A8B3]">
              Review and edit the plain-language text below before copying or sending to the customer.
            </p>
          </div>
        </div>

        {loadingSummary && (
          <div
            aria-live="polite"
            className="py-12 flex flex-col items-center justify-center gap-3 rounded-xl bg-[#13161A] border border-[#262B33]"
          >
            <Loader2 className="w-7 h-7 text-orange-400 animate-spin" aria-hidden="true" />
            <p className="text-sm font-medium text-[#D1D6DF]">
              Writing plain-language repair summary for {selectedJob?.customerName}...
            </p>
          </div>
        )}

        {!loadingSummary && summaryError && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-red-200">Unable to generate summary</p>
                <p className="text-sm text-red-200/85 mt-1">{summaryError}</p>
              </div>
            </div>
            {selectedJob && (
              <button
                type="button"
                onClick={() => void generateSummary(selectedJob)}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-[#111315] font-semibold text-sm cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Retry
              </button>
            )}
          </div>
        )}

        {!loadingSummary && (
          <div>
            <label htmlFor="customer-summary-textarea" className="sr-only">
              Editable customer repair summary
            </label>
            <textarea
              id="customer-summary-textarea"
              rows={10}
              value={summaryText}
              onChange={(e) => setSummaryText(e.target.value)}
              placeholder="Click 'Generate Summary' above to draft a plain-language update from this job card, or write your own summary here..."
              className="w-full p-4 rounded-xl bg-[#111315] border border-[#2E343D] text-[#F4F5F7] placeholder:text-zinc-500 text-[15px] leading-relaxed focus:outline-none focus:border-orange-500"
            />
          </div>
        )}

        {/* Webhook Delivery Status */}
        {webhookStatus && (
          <div
            role={webhookStatus.type === 'error' ? 'alert' : 'status'}
            data-testid="webhook-status-banner"
            className={`flex items-start gap-3 rounded-xl px-4 py-3.5 text-sm border ${
              webhookStatus.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                : webhookStatus.type === 'info'
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                  : 'bg-red-500/15 border-red-500/35 text-red-200'
            }`}
          >
            {webhookStatus.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : webhookStatus.type === 'info' ? (
              <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{webhookStatus.message}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#252A32]">
          <button
            type="button"
            onClick={() => setShowPayloadPreview((prev) => !prev)}
            className="text-xs font-semibold text-[#A1A8B3] hover:text-[#F4F5F7] self-start sm:self-auto cursor-pointer"
          >
            {showPayloadPreview ? 'Hide Zapier JSON payload' : 'View Zapier JSON payload'}
            {!zapierConfigured ? ' (ZAPIER_WEBHOOK_URL not set)' : ''}
          </button>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              disabled={loadingSummary || !summaryText.trim()}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-[#232830] hover:bg-[#2F3642] border border-[#343B45] text-[#F4F5F7] font-semibold text-[15px] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  Copy Summary
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleSendUpdate()}
              disabled={loadingSummary || sendingWebhook || !summaryText.trim()}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-[#111315] font-bold text-[15px] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {sendingWebhook ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" aria-hidden="true" />
                  Send Customer Update
                </>
              )}
            </button>
          </div>
        </div>

        {/* Optional Webhook JSON Payload Preview for Demo & Report Evidence */}
        {showPayloadPreview && selectedJob && (
          <div className="rounded-xl bg-[#111315] border border-[#262B33] p-4 space-y-2">
            <p className="text-xs font-semibold text-[#A1A8B3]">
              JSON POST Payload sent to configured <code className="text-orange-300">ZAPIER_WEBHOOK_URL</code>
            </p>
            <pre className="text-xs font-mono text-[#D1D6DF] overflow-x-auto leading-relaxed">
              {payloadPreview}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
