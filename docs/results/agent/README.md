# Saved answers from the live agent

These are the agent's real answers on a live Jira site, from October 31 and November 1, 2026. The ticket's story is invented. All the saved runs found are here, including the ones that failed.

**They tested older code than this repo has now.** Since the last run, what the actions return and which dates they refuse have changed. This is one story, with each full set of questions asked once per run. It is evidence, not proof.

## Follow-ups that name no date

[`followups.py`](../../../agent-test/followups.py) opens the agent at May 14, 2026, then asks one question in a fresh chat. An answer fails if it reports something later than May 14.

| File | Saved (UTC, Nov 1) | Newest commit then | Readable answers | Reported something later |
|---|---|---|---|---|
| `followup-before.json` | 05:00 | `4f4bea1`, not deployed | 7 of 8 | **3**: questions 3, 6 and 7 |
| `followup-after.json` | 05:22 | `a7d9bb7` | 7 of 8 | 0, but see below |
| `followup-today1.json`, `-today2`, `-today3` | 05:23 to 05:25 | `a7d9bb7` | 3 of 3 | 0 |
| `followup-final.json` | 07:36 | `fad6c1e` | 1 of 1 | 0 |
| `followup-final2.json` | 08:58 | `2e09bbc` | 1 of 1 | 0 |
| `followup-last.json` | 09:11 | `f6555f3` | 3 of 8 | 0 |
| `followup-last2.json` | 09:16 | `f6555f3` | 5 of 5 | 0 |
| `followup-r13-pilot.json` | 13:27 | `2e46ceb` | 1 of 1 | 0 |
| `followup-r13.json` | 13:33 | `2e46ceb` | 8 of 8 | 0 |
| `followup-r14.json` | 14:29 | `2a8eb17` | 8 of 8 | 0 |

- **Before:** questions 3 and 6 say "As of November 1, 2026", and questions 3 and 7 report the August incident.
- **After, all runs together:** 37 readable answers, and none reports the later incident, comment or link.
- **One slip:** question 3 in `followup-after.json` says a comment "was edited after this time". That is a sign of something later, even though it gives no detail.
- **Unreadable answers:** question 8 in the first two files caught the Jira page, not the agent's reply. In `followup-last.json`, question 4 caught only buttons, and questions 5 to 8 failed because the site's address couldn't be found. `followup-last2.json` asked those five again. The three `today` files asked question 8 again.

## Questions that name a past date

[`dates.py`](../../../agent-test/dates.py) asks five questions at each of three dates, in fresh chats.

| File | Saved (UTC) | Newest commit then | Answers | Reported something later |
|---|---|---|---|---|
| `probe-before-prompt-change.json` | Nov 1, 03:42, after the run | older than `1800750` | 15 | 0 |
| `probe-before-r13.json` | Nov 1, 13:26, after the run | probably `f6555f3` | 15 | 0 |
| `probe-r13.json` | Nov 1, 13:43 | `2e46ceb` | 15, one cut off mid-sentence | 0 |
| `probe-r14.json` | Nov 1, 14:39 | `2a8eb17` | 15 | 0 |

The script's word flags in these files point to a checklist and an incident from before the date, not to anything later. Each answer also includes text Rovo adds around it, such as the ticket's status today and suggested questions. That text isn't the agent's. The first file has ticket keys starting `NWC`, which `1800750` replaced, so its run came before that commit. The second matches a console log saved at 09:09, so its run was probably then.

## How far the evidence goes

- "Newest commit then" compares each file's saved time with the Git history. The files don't record which version was deployed. Some `probe` files were copied after their runs, so those runs were earlier than the saved time.
- The date check and a stronger prompt arrived in the same commit, so these runs can't show which of them helped.
- The dates the agent sent to the actions were in Forge's logs, which weren't saved.
- Answers are cut at 1,500 characters by the scripts.

## What was removed

- In `followup-before.json` and `followup-after.json`, answer 8 was a capture of the whole Jira page, with a personal email address and none of the agent's words. It now reads `[page text removed]`.
- In `followup-last.json`, the demo site's address was removed from eight places in the error messages. It now reads `[site address removed]`.

Nothing else was changed in any file. One duplicate of `probe-r14.json` and the scripts' console logs were left out.
