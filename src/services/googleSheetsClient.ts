import type { JobCard } from '../types/workshop';
import { jobCardsToSheetRows, quoteSheetTabName } from '../utils/sheetsTransform';

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetNames: string[];
}

export class GoogleAuthExpiredError extends Error {
  constructor(message = 'Your Google session expired. Please sign in with Google again.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

async function googleFetchJson<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (response.status === 401) {
    throw new GoogleAuthExpiredError();
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMessage =
      (data as { error?: { message?: string } })?.error?.message ||
      `Google API request failed (HTTP ${response.status}).`;
    throw new Error(apiMessage);
  }
  return data as T;
}

export async function listGoogleSpreadsheets(accessToken: string): Promise<SpreadsheetSummary[]> {
  const query = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=25`;

  const data = await googleFetchJson<{ files?: SpreadsheetSummary[] }>(url, accessToken);
  return Array.isArray(data.files) ? data.files : [];
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetMetadata> {
  const fields = encodeURIComponent(
    'spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(title)',
  );
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`;

  const data = await googleFetchJson<{
    spreadsheetId?: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(url, accessToken);

  const sheetNames = (data.sheets ?? [])
    .map((s) => s.properties?.title?.trim() || '')
    .filter(Boolean);

  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    sheetNames,
  };
}

export async function createWorkshopSpreadsheet(
  accessToken: string,
  title = 'MechanicAI Workshop Records',
): Promise<SpreadsheetMetadata> {
  const data = await googleFetchJson<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: 'Job Cards' } }],
    }),
  });

  const sheetNames = (data.sheets ?? [])
    .map((s) => s.properties?.title?.trim() || '')
    .filter(Boolean);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    sheetNames: sheetNames.length > 0 ? sheetNames : ['Job Cards'],
  };
}

export async function readSheetRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTabName: string,
): Promise<string[][]> {
  const range = encodeURIComponent(`${quoteSheetTabName(sheetTabName)}!A1:P500`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`;
  const data = await googleFetchJson<{ values?: string[][] }>(url, accessToken);
  return Array.isArray(data.values) ? data.values : [];
}

export async function writeJobCardsToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTabName: string,
  jobs: JobCard[],
): Promise<{ updatedRows: number }> {
  const quoted = quoteSheetTabName(sheetTabName);
  const clearRange = encodeURIComponent(`${quoted}!A1:P500`);
  await googleFetchJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
  );

  const values = jobCardsToSheetRows(jobs);
  const writeRange = encodeURIComponent(`${quoted}!A1:P${values.length}`);
  const result = await googleFetchJson<{ updatedRows?: number }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: `${quoted}!A1:P${values.length}`,
        majorDimension: 'ROWS',
        values,
      }),
    },
  );

  return { updatedRows: result.updatedRows ?? values.length };
}
