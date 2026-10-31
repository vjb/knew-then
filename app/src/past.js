// Rebuilds a ticket as it stood on a past date by undoing later changes from its change history.
// The agent only ever receives this result, which is what locks it to the past.
import api, { route } from '@forge/api';

export const getTicketAsOf = async ({ issueKey, asOf }) => {
  console.log(`get-ticket-as-of called: ${issueKey} ${asOf}`);
  const when = new Date(asOf);
  if (Number.isNaN(when.getTime())) return { error: 'That date could not be read.' };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,created&expand=changelog`);
  if (!res.ok) return { error: `Could not read ${issueKey} (${res.status}).` };
  const issue = await res.json();
  if (new Date(issue.fields.created) > when) return { issueKey, asOf, note: 'This ticket did not exist yet on that date.' };
  let summary = issue.fields.summary;
  const later = issue.changelog.histories
    .filter((h) => new Date(h.created) > when)
    .sort((a, b) => new Date(b.created) - new Date(a.created));
  for (const h of later) {
    for (const item of h.items) {
      if (item.field === 'summary') summary = item.fromString;
    }
  }
  return { issueKey, asOf, summary, laterChangesHidden: later.length };
};
