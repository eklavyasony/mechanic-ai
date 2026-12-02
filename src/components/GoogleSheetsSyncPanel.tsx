import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FileSpreadsheet,
  RefreshCw,
  Upload,
  Download,
  PlusCircle,
  LogOut,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  X,
} from 'lucide-react';
import type { JobCard } from '../types/workshop';
import {
  clearCachedAccessToken,
  getGoogleAccessToken,
  googleLogout,
  googleSignIn,
  initGoogleAuth,
} from '../lib/googleAuth';
import {
  GoogleAuthExpiredError,
  createWorkshopSpreadsheet,
  fetchSpreadsheetMetadata,
  listGoogleSpreadsheets,
  readSheetRows,
  writeJobCardsToSheet,
  type SpreadsheetMetadata,
  type SpreadsheetSummary,
} from '../services/googleSheetsClient';
import { sheetRowsToJobCards } from '../utils/sheetsTransform';

interface GoogleSheetsSyncPanelProps {
  jobCards: JobCard[];
  onImportJobCards: (imported: JobCard[]) => Promise<number>;
}

type PendingMutation =
  | { type: 'export'; spreadsheetTitle: string; tabName: string; count: number }
  | { type: 'create'; title: string; count: number };

export function GoogleSheetsSyncPanel({
  jobCards,
  onImportJobCards,
}: GoogleSheetsSyncPanelProps) {
  const [user, setUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);

  const [spreadsheets, setSpreadsheets] = useState<SpreadsheetSummary[]>([]);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState('');
  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [newSheetTitle, setNewSheetTitle] = useState('MechanicAI Workshop Records');
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [workingAction, setWorkingAction] = useState<'export' | 'import' | 'create' | null>(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (signedInUser) => {
        setUser(signedInUser);
        setNeedsAuth(false);
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
      },
    );
    return unsubscribe;
  }, []);

  const handleAuthError = (err: unknown) => {
    if (err instanceof GoogleAuthExpiredError) {
      clearCachedAccessToken();
      setNeedsAuth(true);
      setErrorMsg(err.message);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : 'Google Sheets request failed.');
  };

  const loadSpreadsheets = async (tokenOverride?: string) => {
    const token = tokenOverride || getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingSheets(true);
    setErrorMsg('');
    try {
      const files = await listGoogleSpreadsheets(token);
      setSpreadsheets(files);
      if (files.length > 0 && !selectedSpreadsheetId) {
        setSelectedSpreadsheetId(files[0].id);
      }
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoadingSheets(false);
    }
  };

  useEffect(() => {
    if (needsAuth || !selectedSpreadsheetId) {
      setMetadata(null);
      setSelectedTab('');
      return;
    }
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    let active = true;
    setLoadingMeta(true);
    setErrorMsg('');
    void (async () => {
      try {
        const meta = await fetchSpreadsheetMetadata(token, selectedSpreadsheetId);
        if (!active) return;
        setMetadata(meta);
        setSelectedTab((prev) =>
          prev && meta.sheetNames.includes(prev) ? prev : meta.sheetNames[0] || '',
        );
      } catch (err) {
        if (active) handleAuthError(err);
      } finally {
        if (active) setLoadingMeta(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [needsAuth, selectedSpreadsheetId]);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const { user: signedInUser, accessToken } = await googleSignIn();
      setUser(signedInUser);
      setNeedsAuth(false);
      await loadSpreadsheets(accessToken);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not complete Google Sign-In. Please allow popups and try again.';
      setErrorMsg(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await googleLogout();
    setUser(null);
    setNeedsAuth(true);
    setSpreadsheets([]);
    setSelectedSpreadsheetId('');
    setMetadata(null);
    setSelectedTab('');
    setSuccessMsg('');
    setErrorMsg('');
  };

  const handleRequestExport = () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!selectedSpreadsheetId || !metadata || !selectedTab) {
      setErrorMsg('Please select a Google Spreadsheet and sheet tab first.');
      return;
    }
    setPendingMutation({
      type: 'export',
      spreadsheetTitle: metadata.title,
      tabName: selectedTab,
      count: jobCards.length,
    });
  };

  const handleRequestCreate = () => {
    setErrorMsg('');
    setSuccessMsg('');
    const title = newSheetTitle.trim() || 'MechanicAI Workshop Records';
    setPendingMutation({
      type: 'create',
      title,
      count: jobCards.length,
    });
  };

  const handleConfirmMutation = async () => {
    if (!pendingMutation) return;
    const token = getGoogleAccessToken();
    if (!token) {
      setPendingMutation(null);
      setNeedsAuth(true);
      setErrorMsg('Please sign in with Google to continue.');
      return;
    }

    const action = pendingMutation;
    setPendingMutation(null);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      if (action.type === 'export') {
        setWorkingAction('export');
        await writeJobCardsToSheet(token, selectedSpreadsheetId, action.tabName, jobCards);
        setSuccessMsg(
          `Synced ${jobCards.length} job ${jobCards.length === 1 ? 'card' : 'cards'} to "${action.spreadsheetTitle}" (${action.tabName}).`,
        );
      } else {
        setWorkingAction('create');
        const created = await createWorkshopSpreadsheet(token, action.title);
        const firstTab = created.sheetNames[0] || 'Job Cards';
        await writeJobCardsToSheet(token, created.spreadsheetId, firstTab, jobCards);
        setSpreadsheets((prev) => [
          {
            id: created.spreadsheetId,
            name: created.title,
            webViewLink: created.spreadsheetUrl,
          },
          ...prev,
        ]);
        setSelectedSpreadsheetId(created.spreadsheetId);
        setMetadata(created);
        setSelectedTab(firstTab);
        setSuccessMsg(
          `Created "${created.title}" in Google Drive and synced ${jobCards.length} job ${jobCards.length === 1 ? 'card' : 'cards'}.`,
        );
      }
    } catch (err) {
      handleAuthError(err);
    } finally {
      setWorkingAction(null);
    }
  };

  const handleImportFromSheet = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setErrorMsg('Please sign in with Google first.');
      return;
    }
    if (!selectedSpreadsheetId || !selectedTab) {
      setErrorMsg('Please select a spreadsheet and tab to import from.');
      return;
    }

    setWorkingAction('import');
    try {
      const rows = await readSheetRows(token, selectedSpreadsheetId, selectedTab);
      const parsed = sheetRowsToJobCards(rows, jobCards);
      if (parsed.length === 0) {
        setErrorMsg(
          `No valid job rows found in "${selectedTab}". Make sure the sheet has a header row with Customer Name and Original Complaint columns.`,
        );
        return;
      }
      const addedCount = await onImportJobCards(parsed);
      setSuccessMsg(
        `Imported ${addedCount} job ${addedCount === 1 ? 'record' : 'records'} from "${metadata?.title || 'Google Sheet'}" (${selectedTab}).`,
      );
    } catch (err) {
      handleAuthError(err);
    } finally {
      setWorkingAction(null);
    }
  };

  return (
    <section
      aria-labelledby="google-sheets-heading"
      data-testid="google-sheets-panel"
      className="rounded-xl bg-[#181B1F] border border-[#2A2F37] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <h2 id="google-sheets-heading" className="text-base font-bold text-[#F4F5F7]">
              Google Sheets Workshop Sync
            </h2>
            <p className="text-sm text-[#A1A8B3] mt-0.5">
              Connect your Google account to export Job Cards to Google Sheets or import existing workshop logs.
            </p>
          </div>
        </div>

        {!needsAuth && user && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-2.5 py-1.5">
              Connected: {user.email || user.displayName || 'Google Account'}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-[#232830] border border-[#2D333C] text-xs font-semibold text-[#D1D6DF] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-200"
        >
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-sm text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {needsAuth ? (
        <div className="rounded-lg bg-[#111315] border border-[#262B33] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#F4F5F7]">
              Sign in with Google to access your spreadsheets
            </p>
            <p className="text-xs text-[#9BA3AF]">
              MechanicAI only reads or updates Google Sheets you explicitly choose, and asks for confirmation before changing any spreadsheet data.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            disabled={signingIn}
            className="gsi-material-button shrink-0 self-start sm:self-auto"
            data-testid="google-signin-button"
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
        </div>
      ) : (
        <div className="space-y-4">
          {/* Select Existing Spreadsheet & Tab */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6">
              <label
                htmlFor="gsheet-file-select"
                className="block text-xs font-semibold uppercase tracking-wider text-[#9BA3AF] mb-1.5"
              >
                Google Spreadsheet
              </label>
              <div className="flex gap-2">
                <select
                  id="gsheet-file-select"
                  value={selectedSpreadsheetId}
                  onChange={(e) => setSelectedSpreadsheetId(e.target.value)}
                  disabled={loadingSheets}
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-lg bg-[#111315] border border-[#2E343D] text-sm text-[#F4F5F7] focus:outline-none focus:border-emerald-500"
                >
                  {spreadsheets.length === 0 ? (
                    <option value="">No spreadsheets found — create one below</option>
                  ) : (
                    spreadsheets.map((file) => (
                      <option key={file.id} value={file.id}>
                        {file.name}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void loadSpreadsheets()}
                  disabled={loadingSheets}
                  title="Refresh Google Drive spreadsheets"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#111315] hover:bg-[#232830] border border-[#2E343D] text-[#D1D6DF] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${loadingSheets ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="gsheet-tab-select"
                className="block text-xs font-semibold uppercase tracking-wider text-[#9BA3AF] mb-1.5"
              >
                Sheet Tab
              </label>
              <select
                id="gsheet-tab-select"
                value={selectedTab}
                onChange={(e) => setSelectedTab(e.target.value)}
                disabled={loadingMeta || !metadata || metadata.sheetNames.length === 0}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#111315] border border-[#2E343D] text-sm text-[#F4F5F7] focus:outline-none focus:border-emerald-500 disabled:opacity-60"
              >
                {loadingMeta ? (
                  <option value="">Loading tabs...</option>
                ) : metadata && metadata.sheetNames.length > 0 ? (
                  metadata.sheetNames.map((tab) => (
                    <option key={tab} value={tab}>
                      {tab}
                    </option>
                  ))
                ) : (
                  <option value="">Select a spreadsheet</option>
                )}
              </select>
            </div>

            <div className="md:col-span-2">
              {metadata?.spreadsheetUrl && (
                <a
                  href={metadata.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg bg-[#111315] hover:bg-[#232830] border border-[#2E343D] text-xs font-semibold text-emerald-300 whitespace-nowrap"
                >
                  Open Sheet
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {/* Sync Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleRequestExport}
              disabled={!selectedSpreadsheetId || !selectedTab || workingAction !== null}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#111315] font-bold text-sm transition-colors cursor-pointer"
            >
              {workingAction === 'export' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" aria-hidden="true" />
              )}
              Export {jobCards.length} Job Cards to Sheet
            </button>

            <button
              type="button"
              onClick={() => void handleImportFromSheet()}
              disabled={!selectedSpreadsheetId || !selectedTab || workingAction !== null}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#22272F] hover:bg-[#2C333E] disabled:opacity-50 border border-[#343B46] text-[#F4F5F7] font-semibold text-sm transition-colors cursor-pointer"
            >
              {workingAction === 'import' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              )}
              Import Rows from Sheet
            </button>
          </div>

          {/* Create New Workshop Spreadsheet */}
          <div className="pt-3 border-t border-[#262B33] flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label
                htmlFor="gsheet-new-title"
                className="block text-xs font-semibold uppercase tracking-wider text-[#9BA3AF] mb-1.5"
              >
                Or Create New Google Spreadsheet
              </label>
              <input
                id="gsheet-new-title"
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                placeholder="MechanicAI Workshop Records"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#111315] border border-[#2E343D] text-sm text-[#F4F5F7] placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="button"
              onClick={handleRequestCreate}
              disabled={workingAction !== null}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#111315] hover:bg-[#232830] border border-emerald-500/40 text-emerald-300 font-semibold text-sm whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {workingAction === 'create' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
              )}
              Create &amp; Sync New Sheet
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog before Mutating User's Google Drive / Sheets Data */}
      {pendingMutation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheets-confirm-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#181B1F] border border-[#323842] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 id="sheets-confirm-title" className="text-lg font-bold text-[#F4F5F7]">
                    {pendingMutation.type === 'export'
                      ? 'Confirm Google Sheet Update'
                      : 'Confirm New Google Spreadsheet'}
                  </h3>
                  <p className="mt-1.5 text-sm text-[#C4CBD6] leading-relaxed">
                    {pendingMutation.type === 'export' ? (
                      <>
                        This will replace cells <span className="font-mono text-amber-300">A1:P</span>{' '}
                        on tab <strong className="text-[#F4F5F7]">"{pendingMutation.tabName}"</strong> in{' '}
                        <strong className="text-[#F4F5F7]">"{pendingMutation.spreadsheetTitle}"</strong>{' '}
                        with <strong className="text-[#F4F5F7]">{pendingMutation.count}</strong> workshop job{' '}
                        {pendingMutation.count === 1 ? 'card' : 'cards'}.
                      </>
                    ) : (
                      <>
                        This will create a new Google Spreadsheet named{' '}
                        <strong className="text-[#F4F5F7]">"{pendingMutation.title}"</strong> in your
                        Google Drive and write{' '}
                        <strong className="text-[#F4F5F7]">{pendingMutation.count}</strong> workshop job{' '}
                        {pendingMutation.count === 1 ? 'card' : 'cards'} to the{' '}
                        <strong className="text-[#F4F5F7]">"Job Cards"</strong> tab.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                aria-label="Cancel confirmation"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-[#F4F5F7] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#22272F] hover:bg-[#2C333E] text-sm font-semibold text-[#D1D6DF] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmMutation()}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-sm font-bold text-[#111315] cursor-pointer"
              >
                {pendingMutation.type === 'export' ? 'Confirm Export' : 'Confirm & Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
