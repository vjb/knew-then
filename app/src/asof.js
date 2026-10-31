// Rebuilds a ticket as it stood on a past date by undoing later changes, newest first.
// Pure, so it can be tested without Jira. Nothing dated after `when` may reach the result.

const FIELDS = { summary: 'summary', description: 'description', status: 'status', assignee: 'assignee', priority: 'priority', labels: 'labels', duedate: 'dueDate' };

// Plain text from Jira's document format. Change history stores old values as plain text.
export const docToText = (node) => {
  if (!node) return null;
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text;
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return node.attrs?.text ?? '';
  const inner = (node.content ?? []).map(docToText).join('');
  return ['paragraph', 'heading', 'listItem'].includes(node.type) ? `${inner}\n` : inner;
};

const current = (fields) => ({
  summary: fields.summary,
  description: docToText(fields.description)?.trim() ?? null,
  status: fields.status?.name ?? null,
  assignee: fields.assignee?.displayName ?? null,
  priority: fields.priority?.name ?? null,
  labels: (fields.labels ?? []).join(' ') || null,
  dueDate: fields.duedate ?? null,
});

const currentLinks = (fields) => {
  const links = new Map();
  for (const l of fields.issuelinks ?? []) {
    const other = l.outwardIssue ?? l.inwardIssue;
    links.set(other.key, { key: other.key, relation: l.outwardIssue ? l.type.outward : l.type.inward });
  }
  return links;
};

export const rebuildAsOf = ({ key, fields, histories, comments }, asOf) => {
  const when = new Date(asOf);
  if (Number.isNaN(when.getTime())) return { error: 'That date could not be read.' };
  if (new Date(fields.created) > when) return { issueKey: key, asOf, note: 'This ticket did not exist yet on that date.' };

  const state = current(fields);
  const links = currentLinks(fields);
  const later = histories
    .filter((h) => new Date(h.created) > when)
    .sort((a, b) => new Date(b.created) - new Date(a.created));

  for (const h of later) {
    for (const item of h.items) {
      if (item.field === 'Link') {
        if (item.to) links.delete(item.to);
        if (item.from) links.set(item.from, { key: item.from, relation: (item.fromString ?? '').replace(/^This (issue|work item) /, '').replace(new RegExp(`\\s*${item.from}$`), '') });
      } else if (item.field === 'duedate') {
        // fromString carries a time ("2023-08-22 00:00:00.0"); from is the plain date.
        state.dueDate = item.from || null;
      } else if (FIELDS[item.field]) {
        state[FIELDS[item.field]] = item.fromString || null;
      }
    }
  }

  const visible = comments.filter((c) => new Date(c.created) <= when);
  return {
    issueKey: key,
    asOf,
    ...state,
    links: [...links.values()],
    comments: visible.map((c) => {
      const base = { author: c.author?.displayName ?? 'Unknown', created: c.created };
      // Jira keeps no old comment text, so a later edit means we can't know what it said then.
      return new Date(c.updated) > when
        ? { ...base, withheld: 'Edited after this date; the wording on this date is not known.' }
        : { ...base, text: docToText(c.body)?.trim() ?? '' };
    }),
    laterChangesHidden: later.length,
    laterCommentsHidden: comments.length - visible.length,
  };
};
