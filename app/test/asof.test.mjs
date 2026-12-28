import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// asof.js is ESM syntax in a CommonJS package, so load it through a temporary .mjs copy.
const dir = mkdtempSync(join(tmpdir(), 'asof-'));
const file = join(dir, 'asof.mjs');
writeFileSync(file, readFileSync(new URL('../src/asof.js', import.meta.url)));
const { defaultedToNow, rebuildAsOf, forAgent, docToText, pageNameFromUrl, momentsOf, absentPeople, pageIdsIn, versionAsOf, storageToText } = await import(`file://${file.replace(/\\/g, '/')}`);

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
    { created: '2026-01-02T00:00:00Z', items: [{ field: 'Link', to: 'T-2', toString: 'This work item is blocked by T-2' }] },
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

test('a link is dated by its first event, even when an import later stamps it again', () => {
  const imported = { ...ticket, fields: { ...ticket.fields, issuelinks: [{ type: { outward: 'relates to', inward: 'relates to' }, outwardIssue: { key: 'T-9' } }] }, histories: [
    { created: '2026-01-15T00:00:00Z', items: [{ field: 'Link', to: 'T-9', toString: 'This work item relates to T-9' }] },
    { created: '2026-10-31T00:00:00Z', items: [{ field: 'Link', to: 'T-9', toString: 'This work item relates to T-9' }] },
  ] };
  assert.deepEqual(rebuildAsOf(imported, '2026-01-10T00:00:00Z').links, []);
  assert.deepEqual(rebuildAsOf(imported, '2026-02-01T00:00:00Z').links, [{ key: 'T-9', relation: 'relates to' }]);
});

test('a link removed later is back on the earlier date, and gone after', () => {
  const removed = { ...ticket, fields: { ...ticket.fields, issuelinks: [] }, histories: [
    { created: '2026-01-02T00:00:00Z', items: [{ field: 'Link', to: 'T-8', toString: 'This work item blocks T-8' }] },
    { created: '2026-02-01T00:00:00Z', items: [{ field: 'Link', from: 'T-8', fromString: 'This work item blocks T-8' }] },
  ] };
  assert.equal(rebuildAsOf(removed, '2026-01-10T00:00:00Z').links[0].relation, 'blocks');
  assert.deepEqual(rebuildAsOf(removed, '2026-03-01T00:00:00Z').links, []);
});

test('a link with no recorded start is withheld on every date, and counted', () => {
  const noEvents = { ...ticket, histories: [] };
  for (const date of ['2026-01-10T00:00:00Z', '2026-06-01T00:00:00Z']) {
    const r = rebuildAsOf(noEvents, date);
    assert.deepEqual(r.links, []);
    assert.equal(r.undatedLinks, 1);
  }
  // Only its removal was recorded, so when it began is just as unknown.
  const onlyRemoved = { ...ticket, fields: { ...ticket.fields, issuelinks: [] }, histories: [{ created: '2026-02-01T00:00:00Z', items: [{ field: 'Link', from: 'T-8', fromString: 'This work item blocks T-8' }] }] };
  assert.deepEqual(rebuildAsOf(onlyRemoved, '2026-01-10T00:00:00Z').links, []);
  assert.equal(rebuildAsOf(onlyRemoved, '2026-01-10T00:00:00Z').undatedLinks, 1);
  assert.equal(rebuildAsOf(onlyRemoved, '2026-03-01T00:00:00Z').undatedLinks, 0);
});

test('moments are labelled and in order, and imported history names nobody', () => {
  const m = momentsOf({ ...ticket, histories: [
    { created: '2026-02-10T00:00:00Z', author: { accountType: 'unknown', displayName: 'User known' }, items: [{ field: 'status' }] },
    { created: '2026-02-11T00:00:00Z', author: { accountType: 'atlassian', displayName: 'Sam' }, items: [{ field: 'summary' }, { field: 'Rank' }] },
    { created: '2026-02-12T00:00:00Z', items: [{ field: 'Rank' }] },
  ] });
  assert.equal(m[0].label, 'Ticket created');
  assert.deepEqual(m.map((x) => x.at), [...m.map((x) => x.at)].sort());
  assert.ok(m.some((x) => x.label === 'Status changed'));
  assert.ok(m.some((x) => x.label === 'Sam changed title'));
  assert.ok(!m.some((x) => x.at.startsWith('2026-02-12')));
  assert.ok(m.some((x) => x.label === 'Ana commented'));
});

test('a link recorded twice makes one stop, at its first date', () => {
  const m = momentsOf({ ...ticket, comments: [], histories: [
    { created: '2026-10-31T00:00:00Z', author: { accountType: 'atlassian', displayName: 'Importer' }, items: [{ field: 'Link', to: 'T-9' }] },
    { created: '2026-01-15T00:00:00Z', items: [{ field: 'Link', to: 'T-9' }] },
  ] });
  assert.ok(m.some((x) => x.at.startsWith('2026-01-15')));
  assert.ok(!m.some((x) => x.at.startsWith('2026-10-31')));
});

test('absent people: on earlier related tickets by then, not on this one', () => {
  const here = { created: '2026-02-01T00:00:00Z', reporter: 'Ana', assignee: null, comments: [{ author: 'Bo', isPerson: true }] };
  const related = [
    { issueKey: 'R-1', created: '2026-01-01T00:00:00Z', reporter: 'Ana', assignee: 'Di', comments: [{ author: 'Ed', isPerson: true }, { author: 'Automation', isPerson: false }] },
    { issueKey: 'R-2', created: '2026-01-02T00:00:00Z', reporter: 'Di', comments: [{ author: 'Bo', isPerson: true }] },
  ];
  assert.deepEqual(absentPeople(here, related), [{ name: 'Di', tickets: ['R-1', 'R-2'] }, { name: 'Ed', tickets: ['R-1'] }]);
});

test('a page counts only if cited in text standing on that date', () => {
  const r = { description: 'See https://x.atlassian.net/wiki/spaces/A/pages/123/Title', comments: [{ text: 'and /wiki/pages/viewpage.action?pageId=456' }, { withheld: 'x' }] };
  assert.deepEqual(pageIdsIn(r), ['123', '456']);
});

test('the page version standing on a date', () => {
  const v = [{ number: 1, createdAt: '2026-01-01T00:00:00Z' }, { number: 2, createdAt: '2026-02-01T00:00:00Z' }, { number: 3, createdAt: '2026-03-01T00:00:00Z' }];
  assert.deepEqual(versionAsOf(v, '2026-02-15T00:00:00Z'), { version: 2, laterVersionsHidden: 1 });
  assert.deepEqual(versionAsOf(v, '2025-01-01T00:00:00Z'), { version: null, laterVersionsHidden: 3 });
});

test('page text', () => {
  assert.equal(storageToText('<p>A &amp; B</p><p>C</p>'), 'A & B\nC');
});

test('a later ticket never makes someone absent', () => {
  const here = { created: '2026-02-01T00:00:00Z', reporter: 'Ana', comments: [] };
  assert.deepEqual(absentPeople(here, [{ issueKey: 'R-9', created: '2026-03-01T00:00:00Z', reporter: 'Zed', comments: [] }]), []);
});

test('past titles keep a renamed ticket searchable, without revealing a later title', () => {
  const r = rebuildAsOf(ticket, '2026-02-05T00:00:00Z');
  assert.ok(r.pastTitles.includes('Vendor') && r.pastTitles.includes('Use Alpha') && r.pastTitles.includes('Use Beta'));
  const before = rebuildAsOf(ticket, '2026-01-20T00:00:00Z');
  assert.ok(before.pastTitles.includes('Use Alpha'));
  assert.ok(!before.pastTitles.includes('Use Beta'));
});

test('open-now is only ever true with nothing hidden', () => {
  const open = { ...ticket, fields: { ...ticket.fields, status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } } };
  assert.equal(rebuildAsOf(open, '2026-06-01T00:00:00Z').isOpenNow, true);
  assert.equal(rebuildAsOf(open, '2026-01-20T00:00:00Z').isOpenNow, false);
  const done = { ...ticket, fields: { ...ticket.fields, status: { name: 'Done', statusCategory: { key: 'done' } } } };
  assert.equal(rebuildAsOf(done, '2026-06-01T00:00:00Z').isOpenNow, false);
});

test('a repeated link is not counted as hidden at the latest stop', () => {
  const t = { ...ticket, comments: [], histories: [
    { created: '2026-01-15T00:00:00Z', items: [{ field: 'Link', to: 'T-9', toString: 'This work item relates to T-9' }] },
    { created: '2026-10-31T00:00:00Z', items: [{ field: 'Link', to: 'T-9', toString: 'This work item relates to T-9' }] },
  ] };
  const last = momentsOf(t).pop();
  assert.equal(rebuildAsOf(t, last.at).laterChangesHidden, 0);
});

test('changes the slider ignores are not hidden, and do not close an open ticket', () => {
  const open = { ...ticket, comments: [], fields: { ...ticket.fields, status: { name: 'Planning', statusCategory: { key: 'indeterminate' } } }, histories: [
    { created: '2026-01-15T00:00:00Z', items: [{ field: 'summary', fromString: 'Vendor', toString: 'Use Beta' }] },
    { created: '2026-03-15T00:00:00Z', items: [{ field: 'IssueParentAssociation' }, { field: 'Rank' }] },
  ] };
  const last = momentsOf(open).pop();
  assert.ok(last.at.startsWith('2026-01-15'));
  const r = rebuildAsOf(open, last.at);
  assert.equal(r.laterChangesHidden, 0);
  assert.equal(r.isOpenNow, true);
});

test('a page name comes from its URL', () => {
  const r = { description: 'See https://x.atlassian.net/wiki/spaces/A/pages/123/Dash+loop for it', comments: [] };
  assert.equal(pageNameFromUrl(r, '123'), 'Dash loop');
  assert.equal(pageNameFromUrl(r, '999'), null);
});

test('a date around now, after the ticket\'s last moment, counts as no date chosen', () => {
  const now = Date.parse('2026-11-01T04:38:13Z');
  const moments = [{ at: '2026-05-04T09:00:00Z' }, { at: '2026-08-12T10:00:00Z' }];
  assert.equal(defaultedToNow('2026-11-01T04:38:13Z', moments, now), true);
  assert.equal(defaultedToNow('2026-10-31T00:00:00Z', moments, now), true);
});

test('real past dates and the panel\'s own moments pass, even on a ticket edited a minute ago', () => {
  const now = Date.parse('2026-11-01T04:38:13Z');
  const old = [{ at: '2026-05-04T09:00:00Z' }, { at: '2026-08-12T10:00:00Z' }];
  assert.equal(defaultedToNow('2026-05-14T15:01:00Z', old, now), false);
  assert.equal(defaultedToNow('2026-09-20T00:00:00Z', old, now), false);
  const fresh = [{ at: '2026-11-01T04:37:00Z' }];
  assert.equal(defaultedToNow('2026-11-01T04:37:00Z', fresh, now), false);
});

test('the panel\'s prompt rounds a moment up to the second, and that still passes', () => {
  const now = Date.parse('2026-11-01T04:38:13Z');
  assert.equal(defaultedToNow('2026-11-01T04:37:01Z', [{ at: '2026-11-01T04:37:00.250Z' }], now), false);
});

test('a date in the future is refused, however far ahead', () => {
  const now = Date.parse('2026-11-01T04:38:13Z');
  assert.equal(defaultedToNow('2027-06-01T00:00:00Z', [{ at: '2026-08-12T10:00:00Z' }], now), true);
});

test('list items keep a bullet', () => {
  const list = { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'One' }] }] }] }] };
  assert.equal(docToText(list), '• One\n');
});

test('the agent gets no sign of what came later, and its times are UTC', () => {
  const later = {
    key: 'T-3',
    fields: { created: '2026-01-01T08:00:00.000-0500', summary: 'S', status: { name: 'To Do', statusCategory: { key: 'new' } }, labels: [] },
    histories: [{ created: '2026-03-01T00:00:00Z', items: [{ field: 'status', fromString: 'To Do', toString: 'Done' }] }],
    comments: [
      { created: '2026-01-02T11:00:00.000-0400', updated: '2026-01-02T11:00:00.000-0400', author: { displayName: 'Ana' }, body: doc('Early') },
      { created: '2026-03-02T00:00:00Z', updated: '2026-03-02T00:00:00Z', author: { displayName: 'Bo' }, body: doc('Later') },
    ],
  };
  const r = rebuildAsOf(later, '2026-02-01T00:00:00Z');
  assert.equal(r.laterCommentsHidden, 1);
  const seen = forAgent({ ticket: r, related: [r], pages: [{ id: '1', title: 'P', version: 2, laterVersionsHidden: 1 }, { id: '2', unavailable: 'Could not read page 2 (404).' }], absent: [] });
  for (const t of [seen.ticket, seen.related[0], forAgent(r)]) {
    for (const k of ['laterChangesHidden', 'laterCommentsHidden', 'isOpenNow']) assert.equal(k in t, false);
    assert.equal(t.created, '2026-01-01T13:00:00.000Z');
    assert.equal(t.comments[0].created, '2026-01-02T15:00:00.000Z');
  }
  assert.equal('laterVersionsHidden' in seen.pages[0], false);
  assert.doesNotMatch(seen.pages[1].unavailable, /404/);
  assert.deepEqual(forAgent({ ticket: { note: 'x' } }).ticket, { note: 'x' });
});

test('a link to a ticket that later moved appears only from the day it was added', () => {
  const moved = {
    key: 'T-2',
    fields: { created: '2023-01-01T00:00:00Z', summary: 'S', status: { name: 'Done' }, labels: [], issuelinks: [{ type: { outward: 'clones' }, outwardIssue: { key: 'NEW-14' } }] },
    histories: [{ created: '2023-03-29T00:00:00Z', items: [{ field: 'Link', to: 'OLD-7', toString: 'This issue clones OLD-7' }] }],
    comments: [],
    movedTo: { 'OLD-7': 'NEW-14' },
  };
  assert.deepEqual(rebuildAsOf(moved, '2023-02-01T00:00:00Z').links, []);
  assert.deepEqual(rebuildAsOf(moved, '2023-04-01T00:00:00Z').links, [{ key: 'NEW-14', relation: 'clones' }]);
});

test('two changes at the same timestamp undo in reverse id order, whichever order Jira returned them', () => {
  const first = {
    id: '100',
    created: '2026-02-01T12:00:00.000Z',
    items: [
      { field: 'status', fromString: 'To Do', toString: 'In Review' },
      { field: 'Link', to: 'T-9', toString: 'This work item blocks T-9' },
    ],
  };
  const second = {
    id: '101',
    created: '2026-02-01T12:00:00.000Z',
    items: [
      { field: 'status', fromString: 'In Review', toString: 'Done' },
      { field: 'Link', from: 'T-9', fromString: 'This work item blocks T-9' },
    ],
  };
  for (const histories of [[first, second], [second, first]]) {
    const base = { ...ticket, fields: { ...ticket.fields, status: { name: 'Done' }, issuelinks: [] }, histories, comments: [] };
    assert.equal(rebuildAsOf(base, '2026-01-15T00:00:00Z').status, 'To Do');
    assert.deepEqual(rebuildAsOf(base, '2026-03-01T00:00:00Z').links, []);
  }
});

test('a link removed and later re-added gets its own slider stop and hides later state on an open ticket, even across a project move', () => {
  const relinked = {
    key: 'T-10',
    fields: {
      created: '2026-01-01T00:00:00Z',
      summary: 'Open decision',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      labels: [],
      issuelinks: [{ type: { outward: 'relates to' }, outwardIssue: { key: 'NEW-14' } }],
    },
    histories: [
      { created: '2026-01-15T00:00:00Z', items: [{ field: 'Link', to: 'OLD-7', toString: 'This work item relates to OLD-7' }] },
      { created: '2026-02-01T00:00:00Z', items: [{ field: 'Link', from: 'OLD-7', fromString: 'This work item relates to OLD-7' }] },
      { created: '2026-04-01T00:00:00Z', items: [{ field: 'Link', to: 'NEW-14', toString: 'This work item relates to NEW-14' }] },
    ],
    comments: [],
    movedTo: { 'OLD-7': 'NEW-14' },
  };
  assert.ok(momentsOf(relinked).some((m) => m.at.startsWith('2026-04-01')));
  const march = rebuildAsOf(relinked, '2026-03-15T00:00:00Z');
  assert.equal(march.laterChangesHidden, 1);
  assert.equal(march.isOpenNow, false);

  const importedMoveRepeat = {
    ...relinked,
    histories: [
      { created: '2026-01-15T00:00:00Z', items: [{ field: 'Link', to: 'OLD-7', toString: 'This work item relates to OLD-7' }] },
      { created: '2026-10-31T00:00:00Z', items: [{ field: 'Link', to: 'NEW-14', toString: 'This work item relates to NEW-14' }] },
    ],
  };
  assert.ok(!momentsOf(importedMoveRepeat).some((m) => m.at.startsWith('2026-10-31')));
  assert.equal(rebuildAsOf(importedMoveRepeat, '2026-02-01T00:00:00Z').laterChangesHidden, 0);
});

test('pastTitles keeps a title used earlier even when a later rename reuses it', () => {
  const bounced = {
    ...ticket,
    fields: { ...ticket.fields, summary: 'Try Beta' },
    histories: [
      { created: '2026-01-05T00:00:00Z', items: [{ field: 'summary', fromString: 'Use Alpha', toString: 'Try Beta' }] },
      { created: '2026-01-10T00:00:00Z', items: [{ field: 'summary', fromString: 'Try Beta', toString: 'Use Alpha' }] },
      { created: '2026-03-01T00:00:00Z', items: [{ field: 'summary', fromString: 'Use Alpha', toString: 'Later Gamma' }] },
      { created: '2026-03-05T00:00:00Z', items: [{ field: 'summary', fromString: 'Later Gamma', toString: 'Try Beta' }] },
    ],
    comments: [],
  };
  const r = rebuildAsOf(bounced, '2026-02-01T00:00:00Z');
  assert.equal(r.summary, 'Use Alpha');
  assert.ok(r.pastTitles.includes('Try Beta'));
  assert.ok(!r.pastTitles.includes('Later Gamma'));
});

test('a project move that leaves status and due date unchanged makes no stop and hides nothing (#177)', () => {
  const movedProject = {
    key: 'NEW-1',
    fields: {
      created: '2026-01-01T00:00:00Z',
      summary: 'Open decision',
      status: { name: 'To Do', statusCategory: { key: 'new' } },
      duedate: '2026-03-01',
      labels: [],
    },
    histories: [
      {
        created: '2026-02-15T00:00:00Z',
        author: { accountType: 'atlassian', displayName: 'Ana' },
        items: [
          { field: 'project', from: '10001', fromString: 'Old', to: '10002', toString: 'New' },
          { field: 'Key', fromString: 'OLD-1', toString: 'NEW-1' },
          { field: 'status', from: '10000', fromString: 'To Do', to: '10100', toString: 'To Do' },
          { field: 'duedate', from: '2026-03-01', fromString: '2026-03-01 00:00:00.0', to: '2026-03-01', toString: '2026-03-01 00:00:00.0' },
        ],
      },
    ],
    comments: [],
  };
  assert.deepEqual(momentsOf(movedProject).map((m) => m.label), ['Ticket created']);
  const beforeMove = rebuildAsOf(movedProject, '2026-01-15T00:00:00Z');
  assert.equal(beforeMove.laterChangesHidden, 0);
  assert.equal(beforeMove.isOpenNow, true);
});
