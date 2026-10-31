// Fetches a ticket's full history and rebuilds it as of a past date.
// The agent only ever receives this result, which is what locks it to the past.
import api, { route } from '@forge/api';
import { rebuildAsOf } from './asof';

// Jira's list endpoints page at different sizes; follow them to the end.
const readAll = async (makeRoute, listKey) => {
  const all = [];
  for (let startAt = 0; ;) {
    const res = await api.asApp().requestJira(makeRoute(startAt));
    if (!res.ok) throw new Error(String(res.status));
    const page = await res.json();
    all.push(...page[listKey]);
    startAt += page[listKey].length;
    if (page[listKey].length === 0 || startAt >= page.total) return all;
  }
};

export const getTicketAsOf = async ({ issueKey, asOf }) => {
  console.log(`get-ticket-as-of called: ${issueKey} ${asOf}`);
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,assignee,priority,labels,duedate,issuelinks,created`);
  if (!res.ok) return { error: `Could not read ${issueKey} (${res.status}).` };
  const { key, fields } = await res.json();
  try {
    const [histories, comments] = await Promise.all([
      readAll((startAt) => route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=100`, 'values'),
      readAll((startAt) => route`/rest/api/3/issue/${key}/comment?startAt=${startAt}&maxResults=100`, 'comments'),
    ]);
    return rebuildAsOf({ key, fields, histories, comments }, asOf);
  } catch (e) {
    return { error: `Could not read the history of ${key} (${e.message}).` };
  }
};
