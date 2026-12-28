// Rebuilds a ticket as it stood on a past date by undoing later changes, newest first.
// Pure, so it can be tested without Jira. Nothing dated after `when` may reach the result.

const FIELDS = { summary: 'summary', description: 'description', status: 'status', assignee: 'assignee', reporter: 'reporter', priority: 'priority', labels: 'labels' };

// Plain text from Jira's document format. Change history stores old values as plain text.
export const docToText = (node) => {
  if (!node) return null;
  if (typeof node === 'string') return node;
  if (node.type === 'text') {
    const href = node.marks?.find((m) => m.type === 'link')?.attrs?.href;
    return href && href !== node.text ? `${node.text} (${href})` : node.text;
  }
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return node.attrs?.text ?? '';
  if (node.type === 'inlineCard') return node.attrs?.url ?? '';
  const inner = (node.content ?? []).map(docToText).join('');
  if (node.type === 'listItem') return `• ${inner.trim()}\n`;
  return ['paragraph', 'heading'].includes(node.type) ? `${inner}\n` : inner;
};

const current = (fields) => ({
  summary: fields.summary,
  description: docToText(fields.description)?.trim() ?? null,
  status: fields.status?.name ?? null,
  assignee: fields.assignee?.displayName ?? null,
  reporter: fields.reporter?.displayName ?? null,
  priority: fields.priority?.name ?? null,
  labels: (fields.labels ?? []).join(' ') || null,
  dueDate: fields.duedate ?? null,
});

const relationFrom = (text, key) => (text ?? '').replace(/^This (issue|work item) /, '').replace(new RegExp(`\\s*${key}$`), '');

const inOrder = (histories) => [...histories].sort((a, b) => (
  new Date(a.created) - new Date(b.created) || (Number(a.id) - Number(b.id)) || 0
));

const unchanged = (i) => (i.field === 'duedate'
  ? ('from' in i || 'to' in i) && (i.from || null) === (i.to || null)
  : Boolean(FIELDS[i.field]) && ('fromString' in i || 'toString' in i) && (i.fromString || null) === (i.toString || null));

// An import can record a link that was already there, and a project move can record a field with its value
// unchanged. Neither is an event, so history entries made only of them get no slider stop and don't count as hidden.
const withoutRepeats = (histories, movedTo = {}) => {
  const linked = new Set();
  return inOrder(histories)
    .map((h) => ({
      ...h,
      items: h.items.filter((i) => {
        if (unchanged(i)) return false;
        if (i.field !== 'Link') return true;
        const key = movedTo[i.to ?? i.from] ?? (i.to ?? i.from);
        if (!key) return true;
        if (!i.to) {
          linked.delete(key);
          return true;
        }
        if (linked.has(key)) return false;
        linked.add(key);
        return true;
      }),
    }))
    .filter((h) => h.items.length > 0);
};

// A link's state on a date is set by its last recorded event up to that date.
// A link whose start was never recorded could have been added after the date, so it is left out and counted.
// History names a ticket by the key it had then, so a moved ticket's events are matched through its current key.
const linksAsOf = (fields, histories, when, movedTo = {}) => {
  const events = new Map();
  for (const h of inOrder(histories)) {
    for (const item of h.items) {
      if (item.field !== 'Link') continue;
      const oldKey = item.to ?? item.from;
      if (!oldKey) continue;
      const key = movedTo[oldKey] ?? oldKey;
      if (!events.has(key)) events.set(key, []);
      events.get(key).push({ at: new Date(h.created), added: Boolean(item.to), relation: relationFrom(item.to ? item.toString : item.fromString, oldKey) });
    }
  }
  const links = new Map();
  let undated = 0;
  for (const l of fields.issuelinks ?? []) {
    const other = l.outwardIssue ?? l.inwardIssue;
    if (!events.has(other.key)) undated += 1;
  }
  for (const [key, list] of events) {
    const last = list.filter((e) => e.at <= when).pop();
    if (last?.added) links.set(key, { key, relation: last.relation });
    // Nothing yet by this date, and the first event is a removal: the link began at some unrecorded time.
    if (!last && !list[0].added) undated += 1;
  }
  return { links: [...links.values()], undatedLinks: undated };
};

// The keys named in a ticket's link history that aren't among its links today: any of them may be a moved ticket's old key.
export const linkKeysToCheck = ({ fields, histories }) => {
  const now = new Set((fields.issuelinks ?? []).map((l) => (l.outwardIssue ?? l.inwardIssue).key));
  const named = histories.flatMap((h) => h.items.filter((i) => i.field === 'Link').map((i) => i.to ?? i.from));
  return [...new Set(named)].filter((k) => k && !now.has(k));
};

export const rebuildAsOf = ({ key, fields, histories, comments, movedTo }, asOf) => {
  const when = new Date(asOf);
  if (Number.isNaN(when.getTime())) return { error: 'That date could not be read.' };
  if (new Date(fields.created) > when) return { issueKey: key, asOf, note: 'This ticket did not exist yet on that date.' };

  const state = current(fields);
  const later = withoutRepeats(histories, movedTo)
    .filter((h) => new Date(h.created) > when)
    .reverse();
  const laterShown = later.filter((h) => h.items.some((i) => FIELD_WORDS[i.field]));

  for (const h of later) {
    for (const item of h.items) {
      if (item.field === 'duedate') {
        // fromString carries a time ("2023-08-22 00:00:00.0"); from is the plain date.
        state.dueDate = item.from || null;
      } else if (FIELDS[item.field]) {
        state[FIELDS[item.field]] = item.fromString || null;
      }
    }
  }

  const earlierTitles = histories
    .filter((h) => new Date(h.created) <= when)
    .flatMap((h) => h.items.filter((i) => i.field === 'summary').flatMap((i) => [i.fromString, i.toString]));
  const pastTitles = [...new Set([...earlierTitles, state.summary].filter(Boolean))];

  const visible = comments.filter((c) => new Date(c.created) <= when);
  // Only true of an open ticket with nothing hidden, so it can't reveal anything later.
  const isOpenNow = laterShown.length === 0 && visible.length === comments.length && fields.status?.statusCategory?.key !== 'done';
  return {
    issueKey: key,
    asOf,
    created: fields.created,
    ...state,
    pastTitles,
    isOpenNow,
    ...linksAsOf(fields, histories, when, movedTo),
    comments: visible.map((c) => {
      const base = { author: c.author?.displayName ?? 'Unknown', isPerson: c.author?.accountType === 'atlassian', created: c.created };
      // Jira keeps no old comment text, so a later edit means we can't know what it said then.
      return new Date(c.updated) > when
        ? { ...base, withheld: 'Edited after this date; the wording on this date is not known.' }
        : { ...base, text: docToText(c.body)?.trim() ?? '' };
    }),
    laterChangesHidden: laterShown.length,
    laterCommentsHidden: comments.length - visible.length,
  };
};

// What the agent receives. The panel may count what came later; the agent gets no sign of it.
// Jira's timestamps carry a local offset, which the model misreads as UTC, so they go as UTC.
const utc = (t) => (t ? new Date(t).toISOString() : t);
const ticketForAgent = ({ laterChangesHidden, laterCommentsHidden, undatedLinks, isOpenNow, foundBySearch, ...t }) => ({
  ...t,
  ...(t.created && { created: utc(t.created) }),
  ...(t.comments && { comments: t.comments.map((c) => ({ ...c, created: utc(c.created) })) }),
});
// One wording for every page that can't be read: naming the reason could tell it about versions made later.
const pageForAgent = ({ laterVersionsHidden, incomplete, ...p }) => (p.unavailable
  ? { ...p, unavailable: "This page can't be read as it stood then: the person may not have access to it, it may no longer exist, or its history couldn't be read in full." }
  : p);
// The same words with every answer, whatever was left out, so they can't hint that anything was.
const LIMITS = [
  "Links are listed only when Jira recorded when they were added, so a link missing here isn't proof there was none.",
  "Related tickets that aren't linked come from a search of Jira's current text, so some may be missing.",
];
export const forAgent = (result) => ({
  ...(result.ticket
    ? { ...result, ticket: ticketForAgent(result.ticket), related: result.related?.map(ticketForAgent), pages: result.pages?.map(pageForAgent) }
    : ticketForAgent(result)),
  limits: LIMITS,
});

// What happened on a ticket and when: the stops on the panel's slider, each with a short label.
// For the panel only. It lists later events, so it must never go to the agent.
const FIELD_WORDS = { summary: 'title', description: 'description', status: 'status', assignee: 'assignee', reporter: 'reporter', priority: 'priority', Link: 'links', labels: 'labels', duedate: 'due date' };

export const momentsOf = ({ fields, histories, comments, movedTo }) => {
  const stops = new Map();
  const add = (at, label) => {
    const key = new Date(at).toISOString();
    stops.set(key, stops.has(key) ? `${stops.get(key)}; ${label}` : label);
  };
  add(fields.created, 'Ticket created');
  for (const c of comments) add(c.created, `${c.author?.displayName ?? 'Someone'} commented`);
  for (const h of withoutRepeats(histories, movedTo)) {
    const words = [...new Set(h.items.map((i) => FIELD_WORDS[i.field]).filter(Boolean))];
    if (words.length === 0) continue;
    // Imported history has no real author, so name a person only when there is one.
    const list = words.join(', ');
    add(h.created, h.author?.accountType === 'atlassian' ? `${h.author.displayName} changed ${list}` : `${list[0].toUpperCase()}${list.slice(1)} changed`);
  }
  return [...stops].map(([at, label]) => ({ at, label })).sort((x, y) => x.at.localeCompare(y.at));
};

// Who took part in a rebuilt ticket: its reporter, assignee and people who commented.
const peopleOn = (t) => {
  const named = [t.reporter, t.assignee].filter(Boolean);
  const commenters = (t.comments ?? []).filter((c) => c.isPerson).map((c) => c.author);
  return new Set([...named, ...commenters]);
};

// The agent picks the date it asks for, and when a follow-up names none, it can fall back on today.
// A date from the panel is always a real moment in the ticket. So a date around now, after the ticket's
// last moment, wasn't chosen from its history, and nor was any date ahead of now. This can't catch any other wrong date.
const AROUND_NOW_MS = 48 * 60 * 60 * 1000;
// The panel's prompt rounds a moment up to the whole second.
const ROUNDING_MS = 1000;
export const defaultedToNow = (asOf, moments, now = Date.now()) => {
  const at = new Date(asOf).getTime();
  const lastMoment = Math.max(...moments.map((m) => new Date(m.at).getTime()));
  return at >= lastMoment + ROUNDING_MS && at > now - AROUND_NOW_MS;
};

// People active on earlier related tickets by that date who had no part in this ticket by then.
export const absentPeople = (ticket, related) => {
  const here = peopleOn(ticket);
  const absent = new Map();
  for (const r of related.filter((x) => new Date(x.created) < new Date(ticket.created))) {
    for (const name of peopleOn(r)) {
      if (here.has(name)) continue;
      if (!absent.has(name)) absent.set(name, []);
      absent.get(name).push(r.issueKey);
    }
  }
  return [...absent].map(([name, tickets]) => ({ name, tickets })).sort((a, b) => b.tickets.length - a.tickets.length);
};

// The words used to look for related tickets: from any title the ticket had by then.
const STOP_WORDS = new Set(['with', 'from', 'that', 'this', 'should', 'choice', 'decide', 'decision', 'about', 'what', 'which', 'into']);
export const searchWordsOf = (ticket) => [...new Set(ticket.pastTitles.join(' ').toLowerCase().match(/[a-z]{4,}/g) ?? [])]
  .filter((w) => !STOP_WORDS.has(w)).slice(0, 6);

// Whether a rebuilt ticket's own text used one of those words by its date. Common endings are ignored, roughly as
// Jira's search does; where the two disagree, the ticket is left out.
export const mentionsAny = (ticket, words) => {
  const text = [ticket.summary, ticket.description, ...ticket.comments.map((c) => c.text)].filter(Boolean).join(' ').toLowerCase();
  return words.some((w) => new RegExp(`\\b${w.replace(/(?<=[a-z]{3})(ing|ed|es|s|e)$/, '')}`).test(text));
};

// Confluence page IDs written into a rebuilt ticket's text, so a page cited later can't appear early.
export const pageIdsIn = (ticket) => {
  const text = [ticket.description, ...(ticket.comments ?? []).map((c) => c.text)].filter(Boolean).join(' ');
  return [...new Set([...text.matchAll(/\/pages\/(?:viewpage\.action\?pageId=)?(\d+)/g)].map((m) => m[1]))];
};

export const pageNameFromUrl = (ticket, id) => {
  const text = [ticket.description, ...(ticket.comments ?? []).map((c) => c.text)].filter(Boolean).join(' ');
  const m = text.match(new RegExp(`/pages/${id}/([^\\s?#)]+)`));
  return m ? decodeURIComponent(m[1]).replace(/\+/g, ' ') : null;
};

// The page version in force on a date; versions are { number, createdAt }.
export const versionAsOf = (versions, asOf) => {
  const when = new Date(asOf);
  const standing = versions.filter((v) => new Date(v.createdAt) <= when).sort((a, b) => a.number - b.number);
  return { version: standing.pop()?.number ?? null, laterVersionsHidden: versions.filter((v) => new Date(v.createdAt) > when).length };
};

export const storageToText = (html) => (html ?? '')
  .replace(/<\/(p|h\d|li|tr)>/g, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .trim();
