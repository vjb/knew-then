// Fetches a ticket's full history and rebuilds it, and what surrounded it, as of a past date.
// Everything is read as the person asking, so nobody sees a ticket or page they couldn't open anyway.
// The agent and the panel only ever receive these results, which is what locks them to the past.
import api, { route } from '@forge/api';
import { rebuildAsOf, forAgent, linkKeysToCheck, momentsOf, defaultedToNow, absentPeople, searchWordsOf, mentionsAny, pageIdsIn, pageNameFromUrl, versionAsOf, storageToText } from './asof';

const FIELD_LIST = 'summary,description,status,assignee,reporter,priority,labels,duedate,issuelinks,created';

// Jira's list endpoints page at different sizes; follow them to the end.
const readAll = async (makeRoute, listKey) => {
  const all = [];
  for (let startAt = 0; ;) {
    const res = await api.asUser().requestJira(makeRoute(startAt));
    if (!res.ok) throw new Error(String(res.status));
    const page = await res.json();
    all.push(...page[listKey]);
    startAt += page[listKey].length;
    if (page[listKey].length === 0 || startAt >= page.total) return all;
  }
};

const loadTicket = async (issueKey) => {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${FIELD_LIST}`);
  if (!res.ok) throw new Error(`Could not read ${issueKey} (${res.status}).`);
  const { key, fields } = await res.json();
  const [histories, comments] = await Promise.all([
    readAll((startAt) => route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=100`, 'values'),
    readAll((startAt) => route`/rest/api/3/issue/${key}/comment?startAt=${startAt}&maxResults=100`, 'comments'),
  ]);
  // Jira answers an old key with the ticket's current one, which shows that it moved.
  const movedTo = {};
  await Promise.all(linkKeysToCheck({ fields, histories }).map(async (old) => {
    const moved = await api.asUser().requestJira(route`/rest/api/3/issue/${old}?fields=summary`).catch(() => null);
    if (!moved?.ok) return;
    const current = (await moved.json()).key;
    if (current !== old) movedTo[old] = current;
  }));
  return { key, fields, histories, comments, movedTo };
};

// Earlier tickets in the same project sharing words with any title this ticket had by then.
// Jira searches today's text, so this only finds candidates: each is rebuilt, and kept only if it matched by then.
// A ticket whose matching words have since been removed is never found.
const findRelatedKeys = async (ticket, words) => {
  if (words.length === 0) return [];
  const [project] = ticket.issueKey.split('-');
  const jql = `project = "${project}" AND created <= "${ticket.created.slice(0, 10)}" AND key != "${ticket.issueKey}" AND (${words.map((w) => `text ~ "${w}"`).join(' OR ')}) ORDER BY created DESC`;
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, maxResults: 6, fields: ['summary'] }),
  });
  if (!res.ok) return [];
  return (await res.json()).issues.map((i) => i.key);
};

// Every version of a page, or none: a partial list could name the wrong version as the one standing on a date.
// Confluence gives at most 250 at a time and names the next batch by a cursor. Forge stops slow functions, so there is a limit.
const MAX_VERSION_BATCHES = 20;
const readVersions = async (id) => {
  const versions = [];
  let cursor = null;
  for (let batch = 0; batch < MAX_VERSION_BATCHES; batch += 1) {
    const res = await api.asUser().requestConfluence(cursor
      ? route`/wiki/api/v2/pages/${id}/versions?limit=250&cursor=${cursor}`
      : route`/wiki/api/v2/pages/${id}/versions?limit=250`);
    if (!res.ok) return { unavailable: `Could not read page ${id} (${res.status}).` };
    const { results, _links: links } = await res.json();
    versions.push(...results);
    if (!links?.next) return { versions };
    cursor = new URL(links.next, 'https://confluence.invalid').searchParams.get('cursor');
    if (!cursor) break;
  }
  return { unavailable: `Page ${id} has too many versions to read in full.`, incomplete: true };
};

// A Confluence page as it stood on the date. Works only when the app is also installed in Confluence.
const pageAsOf = async (id, asOf) => {
  const { versions, ...problem } = await readVersions(id);
  if (!versions) return { id, ...problem };
  const { version, laterVersionsHidden } = versionAsOf(versions, asOf);
  if (version === null) return { id, note: 'This page did not exist yet on that date.' };
  const page = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${id}?version=${version}&body-format=storage`);
  if (!page.ok) return { id, unavailable: `Could not read page ${id} (${page.status}).` };
  const body = await page.json();
  return { id, title: body.title, version, laterVersionsHidden, text: storageToText(body.body?.storage?.value) };
};

// Jira's own category for each status name, since change history only gives a past status's name.
// If this can't be read, the panel falls back on common names.
const statusCategories = async () => {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/status`);
    if (!res.ok) return {};
    return Object.fromEntries((await res.json()).map((s) => [s.name.toLowerCase(), s.statusCategory?.key]));
  } catch {
    return {};
  }
};

// One rebuilt ticket plus everything around it on that date.
export const buildContext = async (issueKey, asOf, alreadyLoaded, { forPanel = false } = {}) => {
  const loaded = alreadyLoaded ?? await loadTicket(issueKey);
  const ticket = rebuildAsOf(loaded, asOf);
  if (ticket.error || ticket.note) return { ticket };
  // On an open ticket's latest moment the panel is about the present, so what surrounds it is read as of now,
  // not as of the ticket's own last edit. The agent's actions never take this path: they stay on the date asked for.
  const around = forPanel && ticket.isOpenNow ? new Date().toISOString() : asOf;
  const linkedKeys = [...new Set(ticket.links.map((l) => l.key))];
  const words = searchWordsOf(ticket);
  const foundKeys = (await findRelatedKeys(ticket, words)).filter((k) => !linkedKeys.includes(k));
  const categories = await statusCategories();
  ticket.statusCategory = categories[ticket.status?.toLowerCase()];
  const rebuilt = await Promise.all([...linkedKeys, ...foundKeys].map(async (k) => {
    try {
      return rebuildAsOf(await loadTicket(k), around);
    } catch {
      return null;
    }
  }));
  // A found ticket must predate this one (Jira's date search is by day) and share its words by then.
  // A linked one is shown whenever the link stood.
  // A link names a ticket by the key it had then. Show it by its key now, once, and drop what can't be opened or no longer exists.
  const nowKey = new Map(linkedKeys.map((k, i) => [k, rebuilt[i]?.issueKey]));
  const seen = new Set();
  ticket.links = ticket.links.map((l) => ({ ...l, key: nowKey.get(l.key) })).filter((l) => l.key && !seen.has(l.key) && seen.add(l.key));
  const currentLinked = ticket.links.map((l) => l.key);
  const usable = rebuilt.filter((r) => r && !r.note && !r.error && (currentLinked.includes(r.issueKey) || (new Date(r.created) < new Date(ticket.created) && mentionsAny(r, words))));
  // A moved ticket's old key leads to the same ticket as its new one, so keep one card per ticket.
  const related = [...new Map(usable.map((r) => [r.issueKey, r])).values()];
  related.forEach((r) => {
    r.statusCategory = categories[r.status?.toLowerCase()];
    r.foundBySearch = !currentLinked.includes(r.issueKey);
  });
  const pages = await Promise.all(pageIdsIn(ticket).map(async (id) => ({ name: pageNameFromUrl(ticket, id), ...await pageAsOf(id, around).catch(() => ({ id, unavailable: `Could not read page ${id}.` })) })));
  // No moments here: they list later events, and this also goes to the agent.
  return { ticket, related, pages, absent: absentPeople(ticket, related) };
};

// The panel's first call: the stops and the first view together, in one request, reading the ticket once.
export const getOpening = async (issueKey, wantedAt) => {
  const loaded = await loadTicket(issueKey);
  const moments = momentsOf(loaded);
  const at = moments.some((m) => m.at === wantedAt) ? wantedAt : moments[moments.length - 1].at;
  return { moments, at, view: await buildContext(issueKey, at, loaded, { forPanel: true }) };
};

// The two Rovo actions. Failures go back as text so the agent can say what went wrong.
const NO_DATE_CHOSEN = "Nothing returned: that date is today's or later, not a past moment. Call this again with the date from earlier in this chat. If this chat has no date, ask the person for one.";

const guarded = (name, work) => async (input) => {
  console.log(`${name} called: ${input.issueKey} ${input.asOf}`);
  if (Number.isNaN(new Date(input.asOf).getTime())) return { error: 'That date could not be read.' };
  try {
    const loaded = await loadTicket(input.issueKey);
    if (defaultedToNow(input.asOf, momentsOf(loaded))) return { error: NO_DATE_CHOSEN };
    return await work(input, loaded);
  } catch (e) {
    return { error: e.message };
  }
};

export const getTicketAsOf = guarded('get-ticket-as-of', async ({ asOf }, loaded) => forAgent(rebuildAsOf(loaded, asOf)));

export const getDecisionContext = guarded('get-decision-context', async ({ issueKey, asOf }, loaded) => forAgent(await buildContext(issueKey, asOf, loaded)));

