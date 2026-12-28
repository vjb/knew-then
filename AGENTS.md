# Working on Knew Then

A Forge app for Jira Cloud. It rebuilds a ticket as of a past date for a panel and a Rovo agent. The [README](README.md) explains the design.

## Where things are

| Path | What |
|---|---|
| `app/src/asof.js` | The rebuild and what the agent may see. No network calls |
| `app/src/past.js` | Reads Jira and Confluence; the agent's two actions and their date check |
| `app/src/resolvers/index.js` | The panel's calls into `past.js` |
| `app/src/frontend/index.jsx` | The panel, in Forge UI Kit |
| `app/manifest.yml` | Forge modules, permissions and the agent's prompt |
| `app/test/` | Unit tests; `app/testing/fake-site.mjs` stands in for Jira and Confluence |
| `agent-test/` | Scripts that question the live agent |
| `.claude/skills/add-past-field/SKILL.md` | Procedure for adding a ticket field to the past view without leaking later state |

## Commands

Run these in `app/`:

```sh
npm test          # needs nothing installed
npm run demo      # the agent's data for the sample story, offline
npm ci --ignore-scripts
npm run lint
```

## Rules that must not be broken

1. Nothing dated after the chosen date may reach a result. If something can't be dated, withhold it; never guess.
2. The agent gets no sign that anything was withheld, except a comment marked as edited later. Counts and reasons are for the panel: add any new one to the fields that `forAgent` removes. Notes for the agent must be the same words every time.
3. `momentsOf` lists later events, so its output never goes to the agent.
4. Read Jira and Confluence with `asUser()`, never `asApp()`, so nobody sees what they couldn't open.
5. Read lists to the end. If that isn't possible, return no answer rather than one from a partial list.
6. The app asks for two read permissions. Don't add one that writes.
7. Don't claim an agent result without the saved questions, answers and dates used.

## Making a change

1. Write a test that fails first. Use `asof.test.mjs` for rebuild rules and `past.test.mjs` for anything fetched.
2. For a new field in a result, follow [`.claude/skills/add-past-field/SKILL.md`](.claude/skills/add-past-field/SKILL.md) and test both `buildContext` (panel) and `getDecisionContext` (agent).
3. In the panel, use only components from `@forge/react`. HTML tags don't render in UI Kit.
4. A change to the prompt, or to what the actions return, isn't covered by the unit tests. Say that the live agent tests need rerunning.
5. Deploying changes a live site. Don't run `forge deploy` or `forge install` unless asked.
6. Keep site addresses, sessions and `agent-test/raw/` out of commits.
7. If a change alters something [docs/PROOF.md](docs/PROOF.md) lists, update that page. Files in `docs/results/` are raw output: replace them with a new run, never edit them.
