import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHEET_HEADERS,
  jobCardsToSheetRows,
  quoteSheetTabName,
  sheetRowsToJobCards,
} from './sheetsTransform';
import { INITIAL_SAMPLE_JOB_CARDS } from '../data/demoData';

test('quoteSheetTabName safely quotes tab names with spaces and apostrophes', () => {
  assert.equal(quoteSheetTabName('Job Cards'), "'Job Cards'");
  assert.equal(quoteSheetTabName("Workshop's Log"), "'Workshop''s Log'");
  assert.equal(quoteSheetTabName(''), "'Sheet1'");
});

test('jobCardsToSheetRows and sheetRowsToJobCards round-trip workshop records cleanly', () => {
  const rows = jobCardsToSheetRows(INITIAL_SAMPLE_JOB_CARDS);
  assert.equal(rows.length, INITIAL_SAMPLE_JOB_CARDS.length + 1);
  assert.deepEqual(rows[0], [...SHEET_HEADERS]);
  assert.equal(rows[1][0], 'JOB-1001');

  const parsed = sheetRowsToJobCards(rows, [], '2026-11-29T12:00:00.000Z');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].jobId, 'JOB-1001');
  assert.equal(parsed[0].vehicleType, 'Scooter');
  assert.equal(parsed[0].status, 'New');
  assert.equal(parsed[0].partsUsed.length, 1);
  assert.equal(parsed[0].checks.length, 2);
  assert.equal(parsed[1].jobId, 'JOB-1002');
  assert.equal(parsed[1].status, 'Completed');
});

test('sheetRowsToJobCards skips incomplete rows and assigns Job IDs when omitted', () => {
  const rows = [
    ['Job ID', 'Date', 'Status', 'Customer Name', 'Contact', 'Vehicle Type', 'Make', 'Model', 'Year', 'Engine Type', 'Engine Spec', 'Original Complaint'],
    ['', '2026-11-29', 'waiting for parts', 'Vikram Rao', '98290 11122', 'bike', 'Hero', 'Splendor+', '2020', 'petrol', '97cc', 'Chain rattle on bumps'],
    ['', '', '', '', '', '', '', '', '', '', '', ''],
  ];

  const parsed = sheetRowsToJobCards(rows, INITIAL_SAMPLE_JOB_CARDS, '2026-11-29T12:00:00.000Z');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].jobId, 'JOB-1003');
  assert.equal(parsed[0].vehicleType, 'Bike');
  assert.equal(parsed[0].status, 'Waiting for Parts');
  assert.equal(parsed[0].customerName, 'Vikram Rao');
});
