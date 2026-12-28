// Shows the date wall in a terminal, offline: what the agent's action returns for one ticket on different dates.
// The code that answers is the app's own. Jira is a stand-in, and the story (seed/story.json) is invented.
// Usage: npm run demo, or: npm run demo -- NWD-6 2026-10-28T00:00:00Z
import { readFileSync } from 'node:fs';
import { past, useSite } from './fake-site.mjs';

// The story names people by the demo site's account IDs. These are the names its screenshots show for them.
const NAMES = {
  '60ad2d2a06bf0c006a42fa84': 'Alana Grant', '60ad2eb506bf0c006a432a17': 'Mitch Davis', '60ad301a5c7373006939113f': 'Jennifer Evans',
  '60ad31159e21bd0071e67bfa': 'Ada Isadora', '60ad34a79e21bd0071e6f4db': 'Emma Paris', '60ad37a4ad76ea0070d7fdf8': 'Ryan Lee', '60ad3708411c2200684d57fd': 'Max Taylor',
};
const person = (id) => ({ displayName: NAMES[id] ?? 'Unknown', accountType: 'atlassian' });
const named = (name) => ({ name });

const { issues } = JSON.parse(readFileSync(new URL('../seed/story.json', import.meta.url), 'utf8')).projects[0];
const tickets = Object.fromEntries(issues.map((issue, i) => [`NWD-${i + 1}`, {
  fields: {
    created: issue.created, summary: issue.summary, description: issue.description, status: named(issue.status), priority: named(issue.priority),
    reporter: person(issue.reporter), assignee: person(issue.assignee), labels: [],
  },
  histories: (issue.history ?? []).map((h) => ({ ...h, author: person(h.author) })),
  comments: (issue.comments ?? []).map((c) => ({ ...c, updated: c.created, author: person(c.author) })),
}]));

const show = async (issueKey, asOf) => {
  // The stand-in's search returns every other ticket; the app decides which of them count.
  useSite({ tickets, found: Object.keys(tickets).filter((k) => k !== issueKey) });
  console.log(`\n=== ${issueKey} as of ${asOf} ===`);
  const { error, ticket, related = [], absent = [] } = await past.getDecisionContext({ issueKey, asOf });
  if (error || ticket.note) return console.log(error ?? ticket.note);
  console.log(`${ticket.summary} [${ticket.status}]`);
  for (const c of ticket.comments) console.log(`  ${c.created.slice(0, 10)} ${c.author}: ${c.text ?? c.withheld}`);
  console.log(`Links: ${ticket.links.map((l) => `${l.relation} ${l.key}`).join(', ') || 'none'}`);
  console.log(`Related: ${related.map((r) => `${r.issueKey} ${r.summary}`).join('; ') || 'none'}`);
  return console.log(`Not in the conversation: ${absent.map((p) => p.name).join(', ') || 'nobody'}`);
};

console.log('Invented story, stand-in for Jira, real app code.');
const [key, date] = process.argv.slice(2);
if (key) {
  await show(key, date);
} else {
  await show('NWD-4', '2026-05-09T00:00:00Z');
  await show('NWD-4', '2026-05-14T23:59:59Z');
  await show('NWD-4', '2026-08-13T00:00:00Z');
  await show('NWD-4', new Date().toISOString());
}
