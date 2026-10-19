// @ts-nocheck — developer-only test driver, not part of the typed harness
//
// Drives two independent browser identities (A, B) through T01-T06 of the
// multi-user test checklist (docs/testing/multi-user-test-report.md), over a
// running app. Each test prints its steps, expected behaviour and observed
// result as it goes. Reads the server's structured logs from a file (the
// running app's stdout redirected there) to confirm log coverage rather than
// relying on UI alone.
//
// Usage:
//   pnpm build && DATABASE_PATH=/tmp/mu.db pnpm preview > /tmp/mu-server.log 2>&1 &
//   APP_URL=http://127.0.0.1:8080 SERVER_LOG=/tmp/mu-server.log \
//     node scripts/testing/multi-user-drive.mjs
import { readFileSync } from "node:fs";
import { browser, sleep } from "../verify-interactions/cdp.mjs";

const base = process.env.APP_URL ?? "http://127.0.0.1:8080";
const serverLogPath = process.env.SERVER_LOG ?? "";

const results = [];
function record(id, scenario, expected, observed, ok) {
  results.push({ id, scenario, expected, observed, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${id}  ${scenario}`);
  console.log(`   expected: ${expected}`);
  console.log(`   observed: ${observed}`);
}

// --- a tiny fetch-based client, one cookie jar per identity (same pattern as spec/helpers.ts)
class Client {
  jar = new Map();
  async req(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: {
        cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  get cred() {
    return this.jar.get("srw_credential");
  }
}

function logLines() {
  if (!serverLogPath) return [];
  try {
    return readFileSync(serverLogPath, "utf8")
      .split("\n")
      .filter((l) => l.trim().startsWith("{"))
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function logsSince(markIndex, event) {
  return logLines()
    .slice(markIndex)
    .filter((l) => l.event === event);
}

function markLog() {
  return logLines().length;
}

// ============================================================ T01
async function t01() {
  const host = new Client();
  const org = await host.req("POST", "/api/orgs", { name: "Multi-user test", nickname: "Host" });
  const orgId = org.body.orgId;
  const snap = await host.req("GET", `/api/orgs/${orgId}/snapshot`);
  const code = snap.body.org.joinCode;

  const mark = markLog();
  const bob = new Client();
  await bob.req("POST", "/api/join", { code, nickname: "Bob" });

  const a = await browser({ cookie: host.cred, w: 1280, h: 900 });
  const b = await browser({ cookie: bob.cred, w: 1280, h: 900 });
  await a.go(`${base}/o/${orgId}`);
  await b.go(`${base}/o/${orgId}`);
  await a.until(`document.querySelector('.live')?.textContent.includes('Live')`, 4000);
  await b.until(`document.querySelector('.live')?.textContent.includes('Live')`, 4000);

  const joinLogs = logsSince(mark, "org_joined");
  const memberCountA = await a.ev(`document.querySelector('header .meta')?.textContent`);
  const memberCountB = await b.ev(`document.querySelector('header .meta')?.textContent`);

  record(
    "T01",
    "two users join R1",
    "both connect, server logs one org_joined, both room headers show 2 members",
    `join logs: ${joinLogs.length}; A sees "${memberCountA?.trim()}"; B sees "${memberCountB?.trim()}"`,
    joinLogs.length === 1 && memberCountA?.includes("2") && memberCountB?.includes("2"),
  );

  return { host, bob, orgId, code, a, b };
}

// ============================================================ T02
async function t02({ host, orgId, a, b }) {
  // untimed (durationSec 0) so it can be revealed and closed by hand afterwards,
  // freeing the org's one-live-question slot for T03/T04/T05
  const qid = (
    await host.req("POST", `/api/orgs/${orgId}/questions`, {
      kind: "open",
      prompt: "T02 — one operation, everyone sees it",
      durationSec: 0,
    })
  ).body.questionId;
  await host.req("POST", `/api/questions/${qid}/start`, {});
  await a.go(`${base}/o/${orgId}`);
  await b.go(`${base}/o/${orgId}`);
  await b.until(`document.querySelector('#answer') !== null`, 4000);

  const mark = markLog();
  const t0 = Date.now();
  await b.click("#answer");
  await b.type("Bob's T02 answer");
  await b.click("button[type=submit]");
  await b.until(`document.querySelector('.saved-badge') !== null`, 4000);

  const waited = await a.until(`document.querySelector('.answered .num')?.textContent.trim() === '1'`, 2000);
  const lat = Date.now() - t0;

  const received = logsSince(mark, "response_submitted");
  const broadcast = logsSince(mark, "broadcast");

  record(
    "T02",
    "A's host view reflects B's submission within ~1s; server logs the receive and the broadcast",
    "host count flips to 1 within ~1000ms; one response_submitted and one broadcast log",
    `host saw count flip after ${waited}ms (total ${lat}ms); response_submitted logs: ${received.length}; broadcast logs: ${broadcast.length}`,
    waited >= 0 && lat < 1000 && received.length >= 1 && broadcast.length >= 1,
  );

  // free up the org's one live-question slot for T03
  await host.req("POST", `/api/questions/${qid}/reveal`, {});
  await host.req("POST", `/api/questions/${qid}/close`, {});

  return { qid };
}

// ============================================================ T03
async function t03({ host, bob, orgId, a, b }) {
  const qid = (
    await host.req("POST", `/api/orgs/${orgId}/questions`, {
      kind: "choice",
      prompt: "T03 — simultaneous operations",
      durationSec: 0,
      options: ["Alpha", "Beta"],
    })
  ).body.questionId;
  await host.req("POST", `/api/questions/${qid}/start`, {});
  await a.go(`${base}/o/${orgId}`);
  await b.go(`${base}/o/${orgId}`);
  await a.until(`document.querySelector('.tile') !== null`, 4000);
  await b.until(`document.querySelector('.tile') !== null`, 4000);

  const mark = markLog();
  const detail = await host.req("GET", `/api/questions/${qid}`);
  const [optA, optB] = detail.body.options;
  // both fire in the same tick; the server timestamps each independently
  const t0 = Date.now();
  const [sa, sb] = await Promise.all([
    host.req("PUT", `/api/questions/${qid}/response`, { optionId: optA.id, baseVersion: 0 }),
    bob.req("PUT", `/api/questions/${qid}/response`, { optionId: optB.id, baseVersion: 0 }),
  ]);
  const sameSecond = Math.abs(Date.now() - t0) < 1000;

  const submitted = logsSince(mark, "response_submitted").filter((l) => l.outcome === "ok");
  record(
    "T03",
    "two users vote at the same time",
    "both operations land within the same second, both accepted (200), one response_submitted log each, no loss or duplication",
    `host status ${sa.status}, bob status ${sb.status}; ok response_submitted logs: ${submitted.length}; within 1s: ${sameSecond}`,
    sa.status === 200 && sb.status === 200 && submitted.length === 2 && sameSecond,
  );

  await host.req("POST", `/api/questions/${qid}/reveal`, {});
  await host.req("POST", `/api/questions/${qid}/close`, {});

  return { qid };
}

// ============================================================ T04
async function t04({ host, orgId, code }) {
  const qid = (
    await host.req("POST", `/api/orgs/${orgId}/questions`, {
      kind: "open",
      prompt: "T04 — late arrival",
      durationSec: 0,
    })
  ).body.questionId;
  await host.req("POST", `/api/questions/${qid}/start`, {});
  await host.req("PUT", `/api/questions/${qid}/response`, { text: "Host answered before Carol joined", baseVersion: 0 });

  const mark = markLog();
  const carol = new Client();
  await carol.req("POST", "/api/join", { code, nickname: "Carol" });
  const c = await browser({ cookie: carol.cred, w: 1280, h: 900 });
  await c.go(`${base}/o/${orgId}`);
  await c.until(`document.querySelector('.answered .num') !== null`, 4000);

  const snapshotLogs = logsSince(mark, "snapshot_sent");
  const countSeen = await c.ev(`document.querySelector('.answered .num')?.textContent.trim()`);
  const leaksHostText = await c.ev(`document.body.innerHTML.includes('Host answered before Carol')`);

  record(
    "T04",
    "Carol joins late",
    "sees the current submitted count but not the hidden answer text; her join triggers a snapshot_sent log",
    `count seen: "${countSeen}"; leaked hidden text: ${leaksHostText}; snapshot_sent logs since join: ${snapshotLogs.length}`,
    countSeen === "1" && !leaksHostText && snapshotLogs.length >= 1,
  );

  c.close();
  await host.req("POST", `/api/questions/${qid}/reveal`, {});
  await host.req("POST", `/api/questions/${qid}/close`, {});
  return { qid, carolCred: carol.cred };
}

// ============================================================ T05
async function t05({ host, bob, orgId }) {
  // A fresh browser for Bob, separate from the one T01/T02 already drove, so
  // closing it doesn't disturb state the later tests still read.
  const bobTab = await browser({ cookie: bob.cred, w: 1280, h: 900 });
  await bobTab.go(`${base}/o/${orgId}`);
  await bobTab.until(`document.querySelector('.live')?.textContent.includes('Live')`, 4000);

  const beforeClose = markLog();
  // "closing the tab" ends this browser process; the identity survives as an
  // httpOnly credential cookie, which is exactly what a real closed tab leaves behind.
  bobTab.close();
  await sleep(500);
  const closedLogs = logsSince(beforeClose, "live_closed");

  // While Bob is away, the host submits a new answer to a fresh question.
  const qid = (
    await host.req("POST", `/api/orgs/${orgId}/questions`, { kind: "open", prompt: "T05 — away and back", durationSec: 600 })
  ).body.questionId;
  await host.req("POST", `/api/questions/${qid}/start`, {});
  await host.req("PUT", `/api/questions/${qid}/response`, { text: "Host answered while Bob was away", baseVersion: 0 });

  // Bob returns: same credential, a brand-new browser process (like reopening the tab).
  const beforeReturn = markLog();
  const bobReturn = await browser({ cookie: bob.cred, w: 1280, h: 900 });
  await bobReturn.go(`${base}/o/${orgId}`);
  const joinedBack = await bobReturn.until(`document.querySelector('.answered .num') !== null`, 4000);
  const countSeen = await bobReturn.ev(`document.querySelector('.answered .num')?.textContent.trim()`);
  const stillBob = await bobReturn.ev(`document.querySelector('header .meta strong')?.textContent.trim()`);
  const snapshotLogs = logsSince(beforeReturn, "snapshot_sent");

  // confirm live sync still works for both sides after the round trip
  await bobReturn.click("#answer");
  await bobReturn.type("Bob is back");
  await bobReturn.click("button[type=submit]");
  const hostSnap = await host.req("GET", `/api/orgs/${orgId}/snapshot`);

  record(
    "T05",
    "Bob closes the tab and returns",
    "closing logs live_closed; returning with the same credential restores identity and current state, with no duplicate membership",
    `live_closed logs: ${closedLogs.length}; reopen saw count "${countSeen}" after ${joinedBack}ms; nickname still "${stillBob}"; ` +
      `snapshot_sent on return: ${snapshotLogs.length}; member count after return: ${hostSnap.body.org.memberCount}`,
    closedLogs.length >= 1 && countSeen === "1" && stillBob === "Bob" && snapshotLogs.length >= 1 && hostSnap.body.org.memberCount === 3,
  );

  bobReturn.close();
}

// ============================================================ T06
async function t06() {
  const hostA = new Client();
  const orgA = (await hostA.req("POST", "/api/orgs", { name: "R1", nickname: "Host A" })).body.orgId;
  const hostB = new Client();
  const orgB = (await hostB.req("POST", "/api/orgs", { name: "R2", nickname: "Host B" })).body.orgId;

  const a = await browser({ cookie: hostA.cred, w: 1280, h: 900 });
  const b = await browser({ cookie: hostB.cred, w: 1280, h: 900 });
  await a.go(`${base}/o/${orgA}`);
  await b.go(`${base}/o/${orgB}`);

  const qA = (
    await hostA.req("POST", `/api/orgs/${orgA}/questions`, { kind: "open", prompt: "R1-only question", durationSec: 600 })
  ).body.questionId;
  await hostA.req("POST", `/api/questions/${qA}/start`, {});

  await a.until(`document.querySelector('#answer') !== null`, 4000);
  const leaked = await b.ev(`document.body.innerHTML.includes('R1-only question')`);

  // cross-org read should 404, not leak content
  const crossRead = await hostB.req("GET", `/api/questions/${qA}`);

  record(
    "T06",
    "rooms R1 and R2 are isolated",
    "R2 never receives R1's question text or state; cross-org object reads are refused (404)",
    `R2 DOM contains R1 prompt: ${leaked}; cross-org GET /api/questions/${qA} from R2 host: ${crossRead.status}`,
    !leaked && crossRead.status === 404,
  );

  a.close();
  b.close();
}

// ============================================================ run
const t01r = await t01();
await t02(t01r);
await t03(t01r);
await t04(t01r);
await t05(t01r);
await t06();
t01r.a.close();
t01r.b.close();
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
process.exitCode = results.some((r) => !r.ok) ? 1 : 0;
