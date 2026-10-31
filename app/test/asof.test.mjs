import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// asof.js is ESM syntax in a CommonJS package, so load it through a temporary .mjs copy.
const dir = mkdtempSync(join(tmpdir(), 'asof-'));
const file = join(dir, 'asof.mjs');
writeFileSync(file, readFileSync(new URL('../src/asof.js', import.meta.url)));
const { rebuildAsOf, docToText } = await import(`file://${file.replace(/\\/g, '/')}`);

const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

const ticket = {
  key: 'T-1',
  fields: {
    created: '2026-01-01T00:00:00Z',
    summary: 'Use Beta',
    description: doc('Now Beta'),
    status: { name: 'Done' },
    assignee: { displayName: 'Sam' },
    priority: { name: 'High' },
    labels: ['vendor'],
    duedate: '2026-03-01',
    issuelinks: [{ type: { outward: 'blocks', inward: 'is blocked by' }, outwardIssue: { key: 'T-3' } }],
  },
  histories: [
    { created: '2026-02-01T00:00:00Z', items: [
      { field: 'summary', fromString: 'Use Alpha', toString: 'Use Beta' },
      { field: 'description', fromString: 'First Alpha', toString: 'Now Beta' },
      { field: 'Link', to: 'T-3', toString: 'This work item blocks T-3' },
      { field: 'Link', from: 'T-2', fromString: 'This work item is blocked by T-2' },
    ] },
    { created: '2026-01-15T00:00:00Z', items: [{ field: 'summary', fromString: 'Vendor', toString: 'Use Alpha' }, { field: 'status', fromString: 'To Do', toString: 'In Progress' }] },
    { created: '2026-02-10T00:00:00Z', items: [
      { field: 'status', fromString: 'In Progress', toString: 'Done' },
      { field: 'assignee', fromString: null, toString: 'Sam' },
      { field: 'priority', fromString: 'Low', toString: 'High' },
      { field: 'labels', fromString: '', toString: 'vendor' },
      { field: 'duedate', fromString: null, toString: '2026-03-01' },
    ] },
  ],
  comments: [
    { author: { displayName: 'Ana' }, created: '2026-01-10T00:00:00Z', updated: '2026-01-10T00:00:00Z', body: doc('Alpha is fine') },
    { author: { displayName: 'Bo' }, created: '2026-01-12T00:00:00Z', updated: '2026-02-20T00:00:00Z', body: doc('SECRET later edit') },
    { author: { displayName: 'Cy' }, created: '2026-02-05T00:00:00Z', updated: '2026-02-05T00:00:00Z', body: doc('SECRET Alpha failed') },
  ],
};

test('undoes every later change, in order', () => {
  const r = rebuildAsOf(ticket, '2026-01-20T00:00:00Z');
  assert.equal(r.summary, 'Use Alpha');
  assert.equal(r.description, 'First Alpha');
  assert.equal(r.status, 'In Progress');
  assert.equal(r.assignee, null);
  assert.equal(r.priority, 'Low');
  assert.equal(r.labels, null);
  assert.equal(r.dueDate, null);
  assert.deepEqual(r.links, [{ key: 'T-2', relation: 'is blocked by' }]);
  assert.equal(r.laterChangesHidden, 2);
});

test('walks back through more than one change to a field', () => {
  assert.equal(rebuildAsOf(ticket, '2026-01-05T00:00:00Z').summary, 'Vendor');
  assert.equal(rebuildAsOf(ticket, '2026-01-05T00:00:00Z').status, 'To Do');
});

test('nothing dated after the date appears anywhere in the result', () => {
  const r = JSON.stringify(rebuildAsOf(ticket, '2026-01-20T00:00:00Z'));
  for (const later of ['SECRET', 'Use Beta', 'Now Beta', 'T-3', 'Sam', 'vendor']) assert.ok(!r.includes(later), later);
});

test('a comment edited later is shown as withheld, not with today\'s words', () => {
  const r = rebuildAsOf(ticket, '2026-01-20T00:00:00Z');
  assert.equal(r.comments.length, 2);
  assert.equal(r.comments[0].text, 'Alpha is fine');
  assert.equal(r.comments[1].text, undefined);
  assert.match(r.comments[1].withheld, /not known/);
  assert.equal(r.laterCommentsHidden, 1);
});

test('today matches the ticket as it is', () => {
  const r = rebuildAsOf(ticket, '2026-06-01T00:00:00Z');
  assert.equal(r.summary, 'Use Beta');
  assert.equal(r.description, 'Now Beta');
  assert.deepEqual(r.links, [{ key: 'T-3', relation: 'blocks' }]);
  assert.equal(r.laterChangesHidden, 0);
});

test('before the ticket existed, and a bad date', () => {
  assert.match(rebuildAsOf(ticket, '2025-01-01T00:00:00Z').note, /did not exist/);
  assert.ok(rebuildAsOf(ticket, 'not a date').error);
});

test('an old due date comes back as a plain date, as real Jira history stores it', () => {
  const dated = { ...ticket, histories: [{ created: '2026-02-10T00:00:00Z', items: [{ field: 'duedate', from: '2026-02-20', fromString: '2026-02-20 00:00:00.0', to: '2026-03-01' }] }] };
  assert.equal(rebuildAsOf(dated, '2026-01-20T00:00:00Z').dueDate, '2026-02-20');
});

test('document text', () => {
  assert.equal(docToText(null), null);
  assert.equal(docToText(doc('hi')).trim(), 'hi');
});
