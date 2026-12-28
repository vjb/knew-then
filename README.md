# Knew Then

**What SREs do after an outage, for every decision your team makes.**

In a blameless review, the first question isn't "who got this wrong?" It's "what did we know at the time?" Jira can't answer that, because it only shows you today. Knew Then rewinds a ticket, the tickets around it, and the Confluence pages it cites to any moment in its history, then shows who had relevant experience but wasn't in the conversation.

On a decision that's still open, the same view becomes **Before you decide**, while there's still time to ask.

> A [Forge](https://developer.atlassian.com/platform/forge/) app for Codegeist 2026, with AI through Rovo only. Deadline Dec 22, 2026, noon PT. Private repo. Project zero of [the studio](https://github.com/vjb/studio).

## Where it stands

**As of 2026-11-01.**

| Area | State | How we know |
|---|---|---|
| Rewind panel, absent people | Works | Independent testers over several rounds; last batch of fixes in the latest retest |
| Install from the real link | Works on the demo site | A persona installed it as an admin; not yet tried on an empty site |
| Rovo agent, date lock | Works, with a stated limit | See below |
| Confluence pages as of a date | Works | On a real page with 3 versions. Testers' accounts can't open that page, so only one account has shown it |
| Before you decide | Works | Independent testers |
| No Rovo on the site | Works | Claude, on a second site, on one trivial ticket |
| Video | Final cut waiting for vjb | Blind critic, screen auditor, audio reviewer and mock judge, with fixes after |

**The date lock, honestly:** the agent chooses the date it asks for. On follow-ups naming no date, 4 of 8 used today's date, and some reported the later incident. The actions now refuse a date that has fallen back on today. After that, none of the 8 reported anything later, and a 15-question test was clean, every answer read by hand. This can't catch any other wrong date.

**Findings:** independent testers and reviewers have filed about 110; the open ones are [here](https://github.com/vjb/knew-then/issues). Those labelled `needs-signoff` are false findings or platform limits waiting on vjb.

**Open, most important first:** first load (12 to 28 seconds in testers' runs); the install on an empty site; slider details for screen readers and touch-target sizes, which UI Kit doesn't let us set; and the placeholder privacy link.

**Honest gaps:**
- **Real data:** the agent's good questions come from a story Claude wrote. That shows the mechanics, not that it finds insight in a real team's history.
- **A stranger's site:** the install hasn't been tried on an empty site, which is what a judge may have.
- **Judges' scores:** no number predicts placing. [Calibration was tried and dropped](https://github.com/vjb/studio/blob/main/instances/codegeist/NOTES.md).

**Next:** vjb's final cut, then the submission gate.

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

The sample data is labelled as sample data, here and in the video.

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
- The agent runs inside Rovo, which attaches the open ticket as context (at least its current title and status; how much more isn't known) and may have other Rovo abilities. It's told to use only our action's result, and a model can break that. That test was on an earlier version of its prompt.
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

**Demo:** [NWD-4](https://one-atlas-nadg.atlassian.net/browse/NWD-4) for the rewind, [NWD-6](https://one-atlas-nadg.atlassian.net/browse/NWD-6) for the open decision. Under the title, click **View app actions**, then **Knew Then**. The demo site expires about Jan 29, 2027.

**Install and usage:** [app/README.md](app/README.md).

## What's where

| Path | What |
|---|---|
| [`app/src/asof.js`](app/src/asof.js) | The rebuild: pure, tested, the heart of the date lock |
| [`app/src/past.js`](app/src/past.js) | Reads Jira and Confluence as the viewer; the agent's actions |
| [`app/src/frontend/index.jsx`](app/src/frontend/index.jsx) | The panel |
| [`app/manifest.yml`](app/manifest.yml) | Forge modules and the agent's prompt |
| [`app/seed/story.json`](app/seed/story.json) | The sample story, for Jira's JSON importer |
| [`video/`](video/) | Script, recording, narration, and the Remotion film in `video/film`. Real screens only |
| [`archive/spike`](archive/spike) | Code from a dropped idea |

**Commands:** `node --test app/test/asof.test.mjs` runs the tests. `FG_DIR=app ./fg.sh deploy -e production` deploys. The local folder is still `hacks/result-radius`.

**How it's tested:** blind Gemini personas who never see this code. [The studio's notes](https://github.com/vjb/studio/blob/main/instances/codegeist/NOTES.md).
