# Knew Then

See what your team knew when it decided. Knew Then rewinds a Jira ticket, the tickets around it, and the Confluence pages it cites to any moment in its history, and shows who had relevant experience but wasn't in the conversation.

## What you need
- Jira Cloud, on a site where you can install apps.
- Optional: Confluence on the same site, to see cited pages as they read then.
- Optional: Rovo on the site, for the agent. Without it, everything else still works.

## Install
1. Open the install link and click **Get app**.
2. Choose your site. Keep **Jira** checked, and **Confluence** too if you want cited pages, then click **Install**.

## Try it
1. Open a ticket with some history: comments, or changes to its fields. On a new site with no history, add a few comments and edit the title, then link a related ticket.
2. Under the ticket's title is a row of small icons. Click the one named **View app actions**, then **Knew Then**. The panel opens on the ticket.
3. If asked, allow access. Knew Then reads as you, so it only shows what you can already open.
4. Drag the slider, or use **Earlier** and **Later**, to move through the ticket's history.
5. If Rovo is on, click **Ask what nobody asked**. On a ticket that's still open, at its latest moment, the button reads **Ask what nobody's asked yet**.

You can also pick the **Ask the Past** agent in Rovo chat and ask about any ticket on any date.

## What it can and can't know
- Comments edited after the chosen date are withheld, because Jira doesn't keep their old wording.
- Linked Confluence pages are found from links written in the ticket's text.
- "Who wasn't in this conversation" means people who reported, were assigned or commented on earlier related tickets by that date, and who had no part in this ticket by then. It suggests who to ask; it doesn't say anyone was at fault.
- On a ticket still open, the latest moment becomes "Before you decide": the same view, for a decision you can still change.
- The rewind covers title, description, status, assignee, reporter, priority, labels, due date, links and comments.
- Rovo may show today's title and status on ticket chips beside a past answer. The agent's own data stops at the chosen date.

