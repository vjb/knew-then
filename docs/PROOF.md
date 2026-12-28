# Proof

The evidence behind the README, and how to check it.

The unit tests use invented tickets, and `app/testing/fake-site.mjs` stands in for Jira and Confluence. They prove the app's logic, not how Atlassian's services behave. [Raw output of one run](results/unit-tests.txt) is saved with its date and commit. To repeat it, run `npm test` in `app/`.

| Claim | Evidence |
|---|---|
| Later changes, comments and links don't reach the result | Tests "undoes every later change, in order" and "nothing dated after the date appears anywhere in the result" in [`asof.test.mjs`](../app/test/asof.test.mjs) |
| A comment edited later loses its words | Test "a comment edited later is shown as withheld" |
| A link with no recorded start isn't shown, and only the panel hears of it | Test "panel and agent both withhold an undated link" in [`past.test.mjs`](../app/test/past.test.mjs) |
| The agent isn't told how much was hidden | Test "the agent gets no sign of what came later". The exception, a comment marked as edited later, is in `rebuildAsOf` in [`asof.js`](../app/src/asof.js) |
| Every version of a cited page is read, up to 5,000; past that, none is shown | Tests "a page with more than 250 versions" and "a history too long to read in full" |
| A ticket found by search must have matched by the date | Test "a ticket found by search counts only if its own words matched by the date" |
| A date that falls back on today, or is in the future, is refused | Tests of `defaultedToNow`. It is called in `guarded` in [`past.js`](../app/src/past.js), which wraps both agent actions |
| People are named only from earlier related tickets | Tests "absent people" and "a later ticket never makes someone absent" |
| Everything is read as the person asking | Every request in [`past.js`](../app/src/past.js) uses `asUser()`. The app asks for two read permissions in [`manifest.yml`](../app/manifest.yml) |
| The demo shows what the agent would be given | [`demo.mjs`](../app/testing/demo.mjs) prints the result of `getDecisionContext`, the action the agent calls. [Raw output of one run](results/demo.txt) |
| With older code, 3 of 7 readable follow-up answers used later facts before the date check, and none of 37 did after it | [Every saved answer](results/agent/README.md), with what was removed and which code was newest at the time. One later answer did hint that a comment had been edited |
| The app runs in Jira | Screenshots of the panel on sample data, added on November 1, 2026: [rewound](rewind-may-14.png), [who wasn't there](on-record.png), [an open decision](before-you-decide.png) |

The panel code has changed since the screenshots. It now adds a line about links with no date, one about search, and one for a page with too many versions.

## Not proven

- **That the agent always keeps to the past on a live site.** The saved runs used older code, one invented story and few questions. They also can't show whether the date check or the stronger prompt made the difference. To test the current code, [install the app](INSTALL.md), load the sample story on a site with Rovo and run [`dates.py`](../agent-test/dates.py) and [`followups.py`](../agent-test/followups.py). Each explains its arguments when run with none. Read every answer, and check `forge logs` for the dates the actions were called with.
- **That the newest code works on a live site.** It hasn't been deployed.
- **That it finds anything useful in a real team's history.** The sample story was written to have something to find.
