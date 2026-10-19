# Multi-user test report

## Test information

- Date: 19 October 2026, 15:58–16:20 AEDT (04:58–05:20 UTC)
- Tester: me, with two scripted browser identities
- App / environment: T01–T06 on a local production build (`pnpm preview`, fresh SQLite file); T07–T08 on Fly, `comp4020-final-xiaoma638.fly.dev`, region `syd`
- Deployed version: image `deployment-01M5996CN3TXK26ZXEWT9ND3QJ`, which adds the `broadcast` and `snapshot_sent` logs and a `machineId` field on every log line
- Users / clients: A (host) and B (Bob), each a separate headless Chrome with its own cookie; Carol joins late in T04
- Rooms: R1 (one review space) and R2 (a second space, for T06)
- Server machines: 1 for T01–T06 and the second T08 run; 2 for T07 and the first T08 run (`84edd52b464648`, `86764dfe291d08`)
- Test action: submitting an answer, since the submitted count is visible to everyone in the room
- Drivers: [`scripts/testing/multi-user-drive.mjs`](../../scripts/testing/multi-user-drive.mjs) (T01–T06) and [`scripts/testing/restart-drive.mjs`](../../scripts/testing/restart-drive.mjs) (T08)

## Log coverage check

- [x] User connects / joins a room: `org_joined`, `live_opened`
- [x] User disconnects / leaves: `live_closed`, with how long the stream was open
- [x] Server receives a user action: `response_submitted`, `response_edited`, `response_liked`, …
- [x] Server broadcasts an update: `broadcast`, with the org, the new version and the number of subscribers. **Added for this test.**
- [x] Server rejects an action: the same events with `"outcome":"rejected"` and a `reason`. Checked on Fly by joining with a wrong code. The request returned 404, and the log showed `05:27:40Z app[84edd52b464648] {"event":"org_joined",…,"outcome":"rejected","reason":"bad_code"}`.
- [x] Server sends one user a state snapshot: `snapshot_sent`, with the participant and version. **Added for this test.**

Every line now carries `ts` and, on Fly, `machineId`. Logs never carry answer text, chosen options, keywords or join codes.

The `subscribers` count is per process, not per room across the app. That difference is what T07 turned on.

## Results

| ID | Scenario | Expected behaviour | Observed | Result |
|---|---|---|---|---|
| T01 | Two users join | One `org_joined`; both headers show 2 members and Live | One `org_joined`; A and B both show "2 members · Live" | Pass |
| T02 | One user's action reaches others | B submits; A's count goes to 1 within about 1 s; one `response_submitted` and one `broadcast` | A's count changed 53 ms after B started; one of each log | Pass |
| T03 | Same-second actions | A and B both vote in the same second; both accepted, two ok `response_submitted`, nothing lost or doubled | Both 200; two ok logs; both votes counted | Pass |
| T04 | Late joiner | Carol joins after an answer exists, sees "1 response" but not its text, and gets a `snapshot_sent` | Count 1; answer text absent from her page; snapshots logged | Pass |
| T05 | Close tab and return | Closing logs `live_closed`; returning with the same cookie restores the same person and current state, without a duplicate member | `live_closed` within 500 ms; back as "Bob", count correct, member count unchanged at 3, new answer synced | Pass |
| T06 | Rooms are isolated | R2 never sees R1's question; reading an R1 question from R2 returns 404 | R1 prompt absent from R2's page; cross-room read 404 | Pass |
| T07 | Users on different machines | A and B on different machines still see each other's changes | **The app broke.** Each machine got its own volume and database. The same cookie got 200 on one machine and 404 on the other. The second machine logged `participantId: null` because it had never seen that person. | **Fail** |
| T08 | Restart during a session | Users see they are disconnected, reconnect without refreshing, and keep all data | Restart took about 4 s. Both browsers showed "Reconnecting…" and the warning banner, then returned to Live within about 15 s with no refresh. Data was intact, and a new answer reached the other user in 27 ms. | Pass (on one machine) |

## Details

### T07: users on different machines

- Steps: `fly scale count 2`, start the new machine, create a space through the public URL, then read it 9 times with the same cookie.
- Expected: every read returns the space, and both machines can push changes to each other's users.
- Observed: 7 reads returned 200 and 2 returned 404. Fly's proxy spread requests across both machines one request at a time, not one user at a time.
- IDs and logs:
  - `05:16:18Z app[84edd52b464648]` `identity_created` and `org_created`, org `8b4db4aa…`, participant `4f1163fc…`
  - `05:16:19.238Z app[86764dfe291d08]` `http GET /api/orgs/[orgId]/snapshot status 404 participantId null`
  - `05:16:19.365Z app[86764dfe291d08]` the same again
- Cause: `fly scale count 2` created a second volume (`vol_v8e09zqyd2l5897v`) for the new machine. Nothing copies data between volumes, so the new machine's SQLite file was empty. Each request landed on one of two different databases.
- Second problem, hidden behind the first: `src/lib/server/bus.ts` keeps subscribers in a `Map` inside one process, and reveal timers in `service.ts` are per process too. A change on machine 1 is never announced to a browser streaming from machine 2. I could not test this separately, because the empty database failed first.
- How to reproduce: scale to 2, create anything, then send the same GET a few times.
- Recovery: `fly scale count 1` at 05:20 UTC destroyed `86764dfe291d08`. Data created on `84edd52b464648` was still there afterwards.
- Follow-up:
  - The extra volume `vol_v8e09zqyd2l5897v` was destroyed after the test, so only the original `vol_4qle8mexep1719nr` remains.
  - The app is built for one machine, which matches the course setup ([ADR 1](../../doc/adr/0001-stack.md)). Running on two machines would need one shared database and a shared notification channel, not just more machines. For now, the README should say the app must run on one machine.

### T08: restart during a session

- First run, on two machines: restarted `84edd52b464648` at 05:17:31Z. It logged `shutdown` (SIGINT) at 05:17:32, and `startup_recovered` and `Listening` at 05:17:36, so it was down for about 4 s. The test space created before the restart still loaded afterwards.
- Second run, on one machine: A and B had live pages open on an untimed question with 1 answer. Both changed to "Reconnecting…" when the restart command returned after 2.8 s. They were back to Live 12.4 s later with no manual refresh. B then submitted an answer, and A's count changed to 2 within 27 ms.
- Not covered: restarting while a timed question is collecting. The spec covers reveal-after-restart through `recoverOnStartup`, but I did not repeat that case on Fly.

## Still open

- Test with twenty people at once, which is still unmeasured.
- Restart during a timed question on Fly.
