# Knew Then

**What SREs do after an outage, for every decision your team makes.**

In a blameless review, the first question isn't "who got this wrong?" It's "what did we know at the time?" Jira can't answer that, because it only shows you today. Knew Then rewinds a ticket, the tickets around it, and the Confluence pages it cites to any moment in its history, then shows who had relevant experience but wasn't in the conversation.

On a decision that's still open, the same view becomes **Before you decide**, while there's still time to ask.

A [Forge](https://developer.atlassian.com/platform/forge/) app for Jira Cloud, with AI through Rovo only.

## The idea in one story

The sample project, `NWD`, is about a payment gateway. Today, the approval looks careless. Rewind to the day it was made, and a different picture appears.

```mermaid
flowchart LR
  A["<b>Nov 2025</b><br/>Ada: gateways need<br/>idempotency keys"] --> B["<b>Feb 2026</b><br/>Emma: bring me in<br/>before signing"]
  B --> C["<b>May 14, 2026</b><br/>Beta approved:<br/>great numbers, all agree"]
  C -.->|"the slider stops here"| D["<b>Aug 2026</b><br/>Beta charges 3,100<br/>customers twice"]
  D --> E["<b>Oct 2026</b><br/>New gateway decision,<br/>still open"]

  style A fill:#E3F2FD,stroke:#0C2340,color:#0C2340
  style B fill:#E3F2FD,stroke:#0C2340,color:#0C2340
  style C fill:#0C2340,stroke:#0C2340,color:#FFFFFF
  style D fill:#EEEEEE,stroke:#9E9E9E,color:#757575,stroke-dasharray: 5 5
  style E fill:#FFF3E0,stroke:#E65100,color:#0C2340
```

- **On May 14:** the August failure doesn't exist. Ada, Ryan and Emma show as people who weren't in the conversation, with what they'd already written.
- **On the open decision:** the panel reads "Before you decide", and the agent asks whether the new gateway has passed the checks the last one didn't.

The story is invented sample data.

## How the date lock works

Our actions return a ticket rebuilt as of the date they're given, and nothing later. The model chooses that date, so it's the weak point: an action refuses a date that has fallen back on today, and the agent is told to keep the chat's date. Rovo may also give the agent today's ticket as context, so the rest rests on its instructions.

```mermaid
flowchart TB
  J[("Jira: fields, change history,<br/>comments, links")] --> R
  C[("Confluence:<br/>page versions")] --> R
  D(["Chosen date"]) --> R
  R["<b>Rebuild, in plain code</b><br/>undo every later change<br/>withhold comments edited later"] --> A["<b>As of that date</b><br/>ticket, related tickets, pages,<br/>who wasn't there"]
  A --> P["Panel"]
  A --> V["Ask the Past<br/>Rovo agent"]
  L["Anything later"] -. "never in the result" .-x A

  style R fill:#0C2340,stroke:#0C2340,color:#FFFFFF
  style A fill:#E3F2FD,stroke:#0C2340,color:#0C2340
  style L fill:#EEEEEE,stroke:#9E9E9E,color:#757575,stroke-dasharray: 5 5
```

**What the guarantee covers:** the data our app returns. The rebuild logic is in [`app/src/asof.js`](app/src/asof.js), with tests.

**What it doesn't cover:**
- A model that picks some other wrong date: the check only catches a fall back on today.
- On an open decision, the agent reads as of the ticket's last change, so it misses later changes on related tickets. The panel shows them.
- Rovo draws ticket keys as live chips, so today's title can sit beside a past answer.
- Jira's own AI summary and linked-items box, on the same page, show today's data.
- The agent runs inside Rovo, which attaches the open ticket as context (at least its current title and status; how much more isn't known) and may have other Rovo abilities. It's told to use only our action's result, and a model can break that.
- Jira keeps no old comment text, so a comment edited later is withheld rather than guessed.

## Screens

Real screenshots of the live panel, on sample data.

**Rewound to the day of the decision:**

![The panel rewound to May 14, 2026](docs/rewind-may-14.png)

**Who wasn't there, and what they'd already written:**

![People not in the conversation, and dated comments on earlier tickets](docs/on-record.png)

**A decision that's still open:**

![The panel on an open decision, headed Before you decide](docs/before-you-decide.png)

## Try it

**Install and usage:** [app/README.md](app/README.md).

## What's where

| Path | What |
|---|---|
| [`app/src/asof.js`](app/src/asof.js) | The rebuild: pure, tested, the heart of the date lock |
| [`app/src/past.js`](app/src/past.js) | Reads Jira and Confluence as the viewer; the agent's actions |
| [`app/src/frontend/index.jsx`](app/src/frontend/index.jsx) | The panel |
| [`app/manifest.yml`](app/manifest.yml) | Forge modules and the agent's prompt |
| [`app/seed/story.json`](app/seed/story.json) | The sample story, for Jira's JSON importer |
| [`agent-test/`](agent-test/) | Scripts that question the agent on a live site |

**Tests:** `node --test` in `app/`.
