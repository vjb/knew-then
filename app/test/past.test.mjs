import test from 'node:test';
import assert from 'node:assert/strict';
import { past, setSite } from '../testing/fake-site.mjs';

const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const ticket = (summary, more = {}, rest = {}) => ({
  fields: { created: '2026-01-10T00:00:00Z', summary, status: { name: 'Done', statusCategory: { key: 'done' } }, labels: [], ...more },
  ...rest,
});

// One version an hour from Jan 1, 2020, newest first.
const versions = (count) => Array.from({ length: count }, (_, i) => ({ number: count - i, createdAt: new Date(Date.UTC(2020, 0, 1, count - i)).toISOString() }));
const citing = { 'T-1': ticket('Plan', { description: doc('See https://x.invalid/wiki/spaces/A/pages/7/Plan') }) };
const DATE = '2026-02-01T00:00:00Z';

test('a page with more than 250 versions is read to the end', async () => {
  // 600 versions before the date, then 300 after it: the first page of results holds only later ones.
  const later = Array.from({ length: 300 }, (_, i) => ({ number: 900 - i, createdAt: new Date(Date.UTC(2026, 5, 1, 300 - i)).toISOString() }));
  setSite({ tickets: citing, pages: { 7: { versions: [...later, ...versions(600)] } } });
  const { pages } = await past.buildContext('T-1', DATE);
  assert.equal(pages[0].version, 600);
  assert.equal(pages[0].laterVersionsHidden, 300);
  assert.equal(pages[0].text, 'Text 600');
});

test('a history too long to read in full gives no version at all', async () => {
  setSite({ tickets: citing, pages: { 7: { versions: versions(5001) } } });
  const { pages } = await past.buildContext('T-1', DATE);
  assert.equal(pages[0].incomplete, true);
  assert.equal('version' in pages[0] || 'text' in pages[0], false);
  setSite({ tickets: citing, pages: { 7: { versions: versions(5000) } } });
  assert.equal((await past.buildContext('T-1', DATE)).pages[0].version, 5000);
});

test('a failure part way through the versions gives no version at all', async () => {
  setSite({ tickets: citing, pages: { 7: { versions: versions(600), failsAt: 250 } } });
  const { pages } = await past.buildContext('T-1', DATE);
  assert.ok(pages[0].unavailable);
  assert.equal('version' in pages[0], false);
});

test('the agent gets the same words for every page it can\'t read, so a long history is no hint', async () => {
  setSite({ tickets: citing, pages: { 7: { versions: versions(5001) } } });
  const tooLong = (await past.getDecisionContext({ issueKey: 'T-1', asOf: DATE })).pages[0];
  setSite({ tickets: citing });
  const missing = (await past.getDecisionContext({ issueKey: 'T-1', asOf: DATE })).pages[0];
  assert.ok(tooLong.unavailable);
  assert.deepEqual(tooLong, missing);
});

const relates = (key) => ({ type: { outward: 'relates to', inward: 'relates to' }, outwardIssue: { key } });

test('panel and agent both withhold an undated link; only the panel is told there is one', async () => {
  const linked = { 'T-1': ticket('Plan', { issuelinks: [relates('T-2')] }), 'T-2': ticket('Outage', { created: '2026-01-05T00:00:00Z' }) };
  setSite({ tickets: linked });
  const panel = await past.buildContext('T-1', DATE, undefined, { forPanel: true });
  assert.deepEqual([panel.ticket.links, panel.related, panel.ticket.undatedLinks], [[], [], 1]);
  const input = { issueKey: 'T-1', asOf: DATE };
  const withLink = [await past.getTicketAsOf(input), await past.getDecisionContext(input)];
  setSite({ tickets: { ...linked, 'T-1': ticket('Plan') } });
  const without = [await past.getTicketAsOf(input), await past.getDecisionContext(input)];
  assert.deepEqual(withLink, without);
  for (const result of withLink) assert.match(result.limits.join(' '), /links/i);
});

test('a ticket found by search counts only if its own words matched by the date', async () => {
  const edited = [{ created: '2026-03-01T00:00:00Z', items: [{ field: 'description', fromString: 'Dull notes', toString: 'A gateway outage' }] }];
  const early = { created: '2026-01-05T00:00:00Z' };
  setSite({
    tickets: {
      'T-1': ticket('Choose payment gateways'),
      'T-2': ticket('Notes', { ...early, description: doc('A gateway outage') }, { histories: edited }),
      'T-3': ticket('Gateway checklist', early),
    },
    found: ['T-2', 'T-3'],
  });
  const { related } = await past.buildContext('T-1', DATE);
  assert.deepEqual(related.map((r) => [r.issueKey, r.foundBySearch]), [['T-3', true]]);
  const later = await past.buildContext('T-1', '2026-04-01T00:00:00Z');
  assert.deepEqual(later.related.map((r) => r.issueKey), ['T-2', 'T-3']);
  const seen = await past.getDecisionContext({ issueKey: 'T-1', asOf: DATE });
  assert.match(seen.limits.join(' '), /search/i);
  assert.equal('foundBySearch' in seen.related[0], false);
});

test('a ticket with more than 100 changes and comments is paged to the end', async () => {
  const histories = Array.from({ length: 250 }, (_, i) => ({
    id: String(i + 1),
    created: new Date(Date.UTC(2026, 1, 1, 0, i + 1)).toISOString(),
    items: [{ field: 'summary', fromString: `Title ${i}`, toString: `Title ${i + 1}` }],
  }));
  const comments = Array.from({ length: 125 }, (_, i) => ({
    created: new Date(Date.UTC(2026, 0, 15, 0, i)).toISOString(),
    updated: new Date(Date.UTC(2026, 0, 15, 0, i)).toISOString(),
    author: { displayName: 'Ana', accountType: 'atlassian' },
    body: doc(`Note ${i}`),
  }));
  setSite({ tickets: { 'T-1': ticket('Title 250', {}, { histories, comments }) } });
  const firstPage = await (await globalThis.fakeForge.default.asUser().requestJira('/rest/api/3/issue/T-1/changelog?startAt=0&maxResults=100')).json();
  assert.equal(firstPage.values.length, 100);
  assert.equal(firstPage.total, 250);
  const rebuilt = await past.getTicketAsOf({ issueKey: 'T-1', asOf: DATE });
  assert.equal(rebuilt.summary, 'Title 0');
  assert.equal(rebuilt.comments.length, 125);
});
