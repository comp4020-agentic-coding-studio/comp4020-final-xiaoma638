// @ts-nocheck — developer-only test driver, not part of the typed harness
// T10/T11: a timed question is collecting when the machine restarts (T10) and
// then when the app is redeployed (T11). Afterwards: every earlier space,
// answer, like and role is still there, the deadline did not move, nothing
// was accepted after it, and the reveal happened with nobody connected.
// Usage: APP_URL=https://<app>.fly.dev APP=<app> MACHINE=<id> IMAGE=<registry image> \
//          node scripts/testing/redeploy-drive.mjs
import { execFileSync } from "node:child_process";

const base = process.env.APP_URL;
const app = process.env.APP;
const machine = process.env.MACHINE;
const image = process.env.IMAGE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 23) + "Z";
const fly = (...args) => execFileSync("mise", ["exec", "--", "flyctl", ...args, "-a", app], { stdio: "pipe" }).toString();

class Client {
  jar = new Map();
  async req(method, path, body) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(base + path, {
          method,
          headers: { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), "content-type": "application/json" },
          body: body ? JSON.stringify(body) : method === "GET" ? undefined : "{}",
        });
        for (const line of res.headers.getSetCookie()) {
          const [pair] = line.split(";");
          const i = pair.indexOf("=");
          this.jar.set(pair.slice(0, i), pair.slice(i + 1));
        }
        const text = await res.text();
        if (res.status >= 500 && attempt < 60) throw new Error(`${res.status}`);
        return { status: res.status, body: text ? JSON.parse(text) : null };
      } catch (e) {
        if (attempt >= 60) throw e;
        await sleep(1000);
      }
    }
  }
}

async function waitUp(label) {
  const t0 = Date.now();
  for (;;) {
    try {
      if ((await fetch(base + "/")).status === 200) break;
    } catch {}
    await sleep(500);
  }
  console.log(`${stamp()} ${label}: serving again after ${Date.now() - t0}ms of polling`);
}

// --- saved state before anything happens
const host = new Client();
const alice = new Client();
const bob = new Client();
const orgId = (await host.req("POST", "/api/orgs", { name: `T10-11 ${new Date().toISOString()}`, nickname: "Host" })).body.orgId;
const code = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body.org.joinCode;
await alice.req("POST", "/api/join", { code, nickname: "Alice" });
await bob.req("POST", "/api/join", { code, nickname: "Bob" });

// a finished question with a like, so likes and history are part of the check
const q1 = (await host.req("POST", `/api/orgs/${orgId}/questions`, { kind: "open", prompt: "T10-11 earlier question", durationSec: 0 })).body.questionId;
await host.req("POST", `/api/questions/${q1}/start`);
await alice.req("PUT", `/api/questions/${q1}/response`, { text: "kept through redeploy", baseVersion: 0 });
await host.req("POST", `/api/questions/${q1}/reveal`);
const rid = (await bob.req("GET", `/api/orgs/${orgId}/snapshot`)).body.current.results.responses[0].id;
await bob.req("PUT", `/api/responses/${rid}/like`, { liked: true });
const likedSnap = (await bob.req("GET", `/api/orgs/${orgId}/snapshot`)).body.current.results.responses[0];
await host.req("POST", `/api/questions/${q1}/close`);

// the timed question that will be collecting through both disruptions
const DURATION = 240;
const q2 = (await host.req("POST", `/api/orgs/${orgId}/questions`, { kind: "open", prompt: "T10-11 timed, across a restart and a redeploy", durationSec: DURATION })).body.questionId;
const deadline = (await host.req("POST", `/api/questions/${q2}/start`)).body.deadline;
await alice.req("PUT", `/api/questions/${q2}/response`, { text: "before restart", baseVersion: 0 });
const before = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`${stamp()} org ${orgId.slice(0, 8)}…; timed question deadline ${new Date(deadline).toISOString()} (${DURATION}s)`);
console.log(`${stamp()} before: phase=${before.current.phase} submitted=${before.current.submittedCount} like on earlier answer=${likedSnap.likeCount}`);

// --- T10: restart while collecting
console.log(`${stamp()} T10 restarting ${machine}`);
fly("machine", "restart", machine);
await waitUp("T10");
const t10 = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`${stamp()} T10 after: phase=${t10.current.phase} deadline unchanged=${t10.current.deadline === deadline} submitted=${t10.current.submittedCount}`);
const bobAfterRestart = await bob.req("PUT", `/api/questions/${q2}/response`, { text: "after restart", baseVersion: 0 });
console.log(`${stamp()} T10 bob answers after restart: ${bobAfterRestart.status}`);

// --- T11: redeploy the current image while still collecting
console.log(`${stamp()} T11 deploying ${image}`);
const t0 = Date.now();
fly("deploy", "--image", image, "--strategy", "immediate", "--detach=false", "--yes");
console.log(`${stamp()} T11 deploy command returned after ${Date.now() - t0}ms`);
await waitUp("T11");
const t11 = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`${stamp()} T11 after: phase=${t11.current.phase} deadline unchanged=${t11.current.deadline === deadline} submitted=${t11.current.submittedCount}`);
const mine = (await alice.req("GET", `/api/orgs/${orgId}/snapshot`)).body.current.myResponse;
console.log(`${stamp()} T11 alice still sees her own answer: ${mine?.text === "before restart"}`);

// permissions survive: alice is still a member, not a host; an outsider still can't read
const aliceDraft = await alice.req("POST", `/api/orgs/${orgId}/questions`, { kind: "open", prompt: "x", durationSec: 0 });
const stranger = await new Client().req("GET", `/api/orgs/${orgId}/snapshot`);
console.log(`${stamp()} T11 roles: alice drafting=${aliceDraft.status} (expect 403), outsider read=${stranger.status} (expect 404)`);

// history and the like from before
const history = (await bob.req("GET", `/api/orgs/${orgId}/snapshot`)).body.history ?? [];
console.log(`${stamp()} T11 history: ${history.length} closed question(s), earlier one present=${history.some((h) => h.id === q1)}`);
const earlier = await bob.req("GET", `/api/questions/${q1}`);
const kept = earlier.body?.results?.responses?.find((r) => r.id === rid);
console.log(`${stamp()} T11 earlier answer: ${earlier.status} text kept=${kept?.text === "kept through redeploy"} likeCount=${kept?.likeCount} likedByMe=${kept?.likedByMe}`);

// --- the deadline: nobody connected; then a late write must be refused
const wait = deadline - Date.now() + 1500;
console.log(`${stamp()} waiting ${Math.round(wait / 1000)}s past the deadline with no client connected`);
await sleep(Math.max(0, wait));
const late = await bob.req("PUT", `/api/questions/${q2}/response`, { text: "too late", baseVersion: 1 });
const end = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`${stamp()} end: phase=${end.current.phase} revealedAt=deadline:${end.current.revealedAt === deadline} responses=${JSON.stringify(end.current.results?.responses?.map((r) => r.text))} late write=${late.status} ${late.body?.error}`);
console.log(`orgId=${orgId}`);
