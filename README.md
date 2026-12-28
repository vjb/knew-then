# Knew Then

Knew Then is a Jira app that shows a ticket as it stood on a past date, so you can see what a team knew when it decided.

After something goes wrong, the old decision looks careless, because Jira shows you today's record. Knew Then lets you drag a slider back to the day of the decision. The ticket, its related tickets and the Confluence pages it cites return to how they read then, and what came later is hidden.

![The panel rewound to May 14, 2026, with one later change and one later comment hidden](docs/rewind-may-14.png)

*The real app running in Jira. The payment gateway story, its people and its outage are invented sample data.*

It also names people who had worked on earlier related tickets but had no part in this one. If the ticket is still open, the panel reads "Before you decide", while there is still time to ask them.

You can also ask **Ask the Past**, an agent in Atlassian's Rovo chat (Jira's built-in AI assistant), what should have been asked on that day.

## Try it

You need Git and Node 24. There is nothing to install and no account to set up.

```sh
git clone https://github.com/vjb/knew-then.git
cd knew-then/app
npm run demo
```

It takes a few seconds. You see what the agent would be given about one invented decision, first on May 9, then on the day it was approved, then after the outage (each call logs a short `get-decision-context called` trace line from the handler). Last, it asks for today's date and is refused. The app's own code does the work, with a stand-in for Jira.

To see the panel itself, [install it on a Jira site](docs/INSTALL.md).

## How it works

An AI told to ignore the future may use it anyway. So the app's code removes the future before the agent gets its data.

```mermaid
flowchart LR
  J[("Jira history")] --> R
  C[("Confluence<br/>page versions")] --> R
  R["<b>The chosen date</b><br/>Code undoes later changes<br/>and strips everything later"]
  R --> P["Panel"]
  R --> A["Ask the Past<br/>Rovo agent"]
  S(["You move the slider"]) -->|"date"| R
  M(["<b>Weak point</b><br/>In chat, the model<br/>picks the date"]) -->|"date"| G{"Fallen back on today,<br/>or in the future?"}
  G -->|"no"| R
  G -->|"yes"| X["Refused"]

  style R fill:#0C2340,stroke:#0C2340,color:#FFFFFF
  style M fill:#FFF3E0,stroke:#E65100,color:#0C2340
```

If the app can't tell when something happened, it leaves it out. A comment edited after the date keeps its author and time, but not its words. A link with no recorded start isn't shown.

The panel tells you how much was hidden. The agent isn't told, because "two later comments" is already news from the future. The one exception is a comment whose words were withheld: the agent is told it was edited later, so that it doesn't guess.

The weak point is the date itself. When you ask a follow-up without naming a date, the model can reach for today's, and today's ticket holds everything. The code catches that mistake and refuses. It can't catch the model choosing some other wrong date.

## What's real and what's simulated

The app is real and has run in Jira, as the screenshot shows. The story is invented, so it shows how the app works, not that it finds anything useful in a real team's history. The demo and the tests use a stand-in for Jira and Confluence.

## Tests

```sh
cd app && npm test
```

It rebuilds invented tickets at different dates and checks that nothing later gets through. Testing the agent needs a live site: two scripts in [`agent-test/`](agent-test/) ask it questions there, and a person reads the answers.

## Limits

- The live agent has been tested only on older code and one invented story. Before the date check, 3 of its 7 readable follow-up answers used later facts. After it, none of 37 did. That's [evidence](docs/results/agent/README.md), not proof.
- The newest code has passed its tests but hasn't been deployed to a live site.
- Rovo can show the agent today's ticket as context. The agent is told not to use it, but code can't enforce that.
- Unlinked related tickets are found by searching Jira's current text, so some can be missed.
- Some names and ticket keys appear as they are now, not as they were.
- Three of the Forge packages it uses are pre-release versions.

## More

[Proof for the claims here](docs/PROOF.md) · [Lessons learned](LESSONS.md) · [Guide for coding agents](AGENTS.md) · [Agent skill](.claude/skills/add-past-field/SKILL.md)

## Credits and licence

Built by vjb on [Atlassian Forge](https://developer.atlassian.com/platform/forge/), starting from its Jira issue panel template. Claude helped write the code and wrote the sample story. [MIT licence](LICENSE).
