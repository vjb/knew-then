---
name: add-past-field
description: Add a Jira ticket field to Knew Then's historical rebuild (`asof.js` and `past.js`) without leaking post-cutoff values, hidden-change counts, or unrecorded state to the Rovo agent.
---

# Add a Ticket Field to the Past View Without Leaking Future State

Work from the repository root (`app/` holds the Forge package). `app/src/asof.js` must remain pure JavaScript with zero network calls.

## 1. Only include fields with complete changelog history

`rebuildAsOf` starts from today's `fields` (`current(fields)`) and rolls back `changelog.histories` entries dated after `asOf` (`new Date(h.created) > when`) from newest to oldest.
- **From `LESSONS.md` #4 (*"Unknown is not the same as unchanged"*):** if Jira can mutate or attach a value without writing a dated `histories` item, do **not** read it from `current(fields)` — withhold undated items as `linksAsOf` and edited comments do.

## 2. Wire fetch, rollback, and slider labels

1. **Fetch (`app/src/past.js`):** add the Jira field key to `ISSUE_FIELDS`, fetched strictly via `api.asUser()` (never `api.asApp()`, so caller permissions hold) and reading paginated lists to completion (`LESSONS.md` #5).
2. **Baseline & rollback (`app/src/asof.js`):**
   - Extract today's value in `current(fields)`.
   - If Jira stores display text in `item.fromString` / `item.toString`, add `<jiraField>: '<stateKey>'` to `FIELDS`. If Jira puts formatted noise in `fromString` (like `duedate`), roll back `item.from || null` explicitly in `rebuildAsOf` and match it in `unchanged(i)` so no-op project-move entries are dropped by `withoutRepeats`.
   - Add a short label to `FIELD_WORDS` so `momentsOf` creates panel slider stops (remember `momentsOf` is panel-only and never sent to the agent).

## 3. Strip future hints in `forAgent` (`LESSONS.md` #3)

- Any count or flag describing what happened *after* `asOf` or what could not be dated (`laterChangesHidden`, `laterCommentsHidden`, `undatedLinks`, `isOpenNow`) **must be destructured out in `ticketForAgent`** inside `app/src/asof.js`.
- Normalize any timestamp exposed to the agent with `utc(t)` (`.toISOString()`), and keep `LIMITS` static regardless of whether anything was withheld.

## 4. Prove with failing-first tests (`cd app && npm test`)

1. Add tests in `app/test/asof.test.mjs` and `app/test/past.test.mjs` (using `app/testing/fake-site.mjs`) checking:
   - a change *after* `asOf` rolls back to the value on `asOf` in both `buildContext` (panel) and `getDecisionContext` / `forAgent` (agent);
   - the agent payload on `asOf` is **byte-for-byte identical** with and without a later or undated change (`forAgent` leaks no count);
   - a no-op changelog entry (`from === to`) creates no extra slider stop.
2. Verify offline (needs zero installed packages):
   ```sh
   cd app && npm test && npm run demo
   ```
