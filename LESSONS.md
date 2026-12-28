# Lessons

Each one is shown by this repo's history or tests.

## 1. A model that chooses a safe tool's input is still a way round it
The actions returned nothing later than the date they were given, but the model chose that date. A follow-up with no date could be sent as today, so today's record counted as "the past". An instruction to keep the chat's date was already in the prompt. The fix added a check in code, a stronger prompt line and a script of follow-up questions. The commit says plainly that no other wrong date is caught.

In the saved run from before the fix, 3 of 7 readable answers used later facts. In the runs after it, none of 37 did. Those runs used older code than this repo has now, and the check and the prompt changed together, so they don't show which one helped.

See the [saved answers](docs/results/agent/README.md), [`4f4bea1`](https://github.com/vjb/knew-then/commit/4f4bea1), `defaultedToNow` in [`asof.js`](app/src/asof.js), and [`followups.py`](agent-test/followups.py).

## 2. A guard needs tests for what it must allow
That check refused any date after the ticket's last event. The panel's own prompt rounds a moment up to the next second, so on a ticket changed in the last 48 hours it could be refused. The first test used times with no milliseconds and missed it. The same check let through dates more than two days in the future. Both now have tests.

See "the panel's prompt rounds a moment up" and "a date in the future is refused" in [`asof.test.mjs`](app/test/asof.test.mjs).

## 3. Counting what you hid tells the reader something is there
The agent's results left out later comments but included how many there were. That is itself news from the future. The counts now go only to the panel. Since links with no date are also counted there, the agent's result is tested to be identical with and without an undated link.

See [`2e46ceb`](https://github.com/vjb/knew-then/commit/2e46ceb), `forAgent` in [`asof.js`](app/src/asof.js), and "panel and agent both withhold an undated link" in [`past.test.mjs`](app/test/past.test.mjs).

## 4. Unknown is not the same as unchanged
A link with no history used to be shown on every date, with a comment in the code saying its timing was unknown. It could have been added after the date. It is now withheld, as edited comments already were.

See `linksAsOf` in [`asof.js`](app/src/asof.js).

## 5. The first page of results can be a wrong answer, not a short one
Only 250 versions of a Confluence page were read. With more, the version chosen for a date could be wrong, or the page could seem not to exist yet, with no error. All versions are now read, up to a limit. Past the limit, no version is given.

See `readVersions` in [`past.js`](app/src/past.js) and "a page with more than 250 versions" in [`past.test.mjs`](app/test/past.test.mjs).

## 6. Save the evidence with the claim, and read it again
An earlier README said 4 of 8 follow-ups used today's date, but the answers were in a folder that Git ignored. Read again, the file shows 3. The eighth "answer" was a capture of the whole Jira page, and the script had flagged it because the page itself showed a later ticket. The files are now in the repo, with the count they support.

See the [saved answers](docs/results/agent/README.md).
