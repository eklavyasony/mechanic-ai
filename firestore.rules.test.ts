import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const activePath = fs.existsSync(rulesPath) ? rulesPath : draftPath;
const rules = fs.readFileSync(activePath, 'utf8');

test('Dirty Dozen #1 & #2: Default-deny safety net and verified email enforcement', () => {
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /request\.auth != null/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
});

test('Dirty Dozen #3 & #4: Strict owner isolation and ownerId identity integrity', () => {
  assert.match(rules, /request\.auth\.uid == userId/);
  assert.match(rules, /data\.ownerId == request\.auth\.uid/);
  assert.match(rules, /data\.ownerId == userId/);
  assert.match(rules, /allow list:[\s\S]*resource\.data\.ownerId == request\.auth\.uid/);
});

test('Dirty Dozen #5, #6, #7, #8: Strict key allowlist, ID regex guard, string size & array bounds', () => {
  assert.match(rules, /data\.keys\(\)\.hasAll\(/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rules, /data\.complaint\.size\(\) <= 1000/);
  assert.match(rules, /parts\.size\(\) <= 30/);
  assert.match(rules, /checks\.size\(\) <= 30/);
});

test('Dirty Dozen #9, #10, #11, #12: Update validation helper, immutability, server timestamps, terminal state lock', () => {
  assert.match(rules, /allow update:[\s\S]*isValidJobCard\(incoming\(\), userId, jobCardId\)/);
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /existing\(\)\.status != 'Completed'/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
});
