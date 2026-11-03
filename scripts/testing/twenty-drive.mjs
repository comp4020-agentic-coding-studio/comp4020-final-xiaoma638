// @ts-nocheck — developer-only test driver, not part of the typed harness
// T09: twenty independent identities in one room, each holding its own live
// event stream. Everyone answers within the same few seconds; for every
// submission it measures how long until each OTHER open stream hears the new
// version, then the time until all twenty see the reveal.
// Usage: APP_URL=https://<app>.fly.dev node scripts/testing/twenty-drive.mjs [people=20]

const base = process.env.APP_URL ?? "http://localhost:8080";
const N = Number(process.argv[2] ?? 20);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  jar = new Map();
  get cookie() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  async req(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { cookie: this.cookie, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : method === "GET" ? undefined : "{}",
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
  // records the arrival time of each version number on this client's stream
  async listen(orgId) {
    this.seen = new Map();
    this.abort = new AbortController();
    const res = await fetch(`${base}/api/orgs/${orgId}/events`, { headers: { cookie: this.cookie }, signal: this.abort.signal });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          buf += dec.decode(value, { stream: true });
          for (const m of buf.matchAll(/"version":(\d+)/g)) if (!this.seen.has(+m[1])) this.seen.set(+m[1], Date.now());
          buf = buf.slice(buf.lastIndexOf("\n") + 1);
        }
      } catch {}
    })();
  }
}

const pct = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];
const summary = (xs) => `n=${xs.length} median=${pct(xs, 50)}ms p95=${pct(xs, 95)}ms max=${Math.max(...xs)}ms`;

const host = new Client();
const orgId = (await host.req("POST", "/api/orgs", { name: `T09 twenty ${new Date().toISOString()}`, nickname: "Host" })).body.orgId;
const code = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body.org.joinCode;
const people = Array.from({ length: N - 1 }, () => new Client());
await Promise.all(people.map((p, i) => p.req("POST", "/api/join", { code, nickname: `P${i + 1}` })));
const everyone = [host, ...people];
const members = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`room ${orgId.slice(0, 8)}…, ${everyone.length} identities joined`);

const drafted = await host.req("POST", `/api/orgs/${orgId}/questions`, { kind: "open", prompt: "T09 — twenty at once", durationSec: 20 });
const qid = drafted.body.questionId;
const started = await host.req("POST", `/api/questions/${qid}/start`);
const deadline = started.body.deadline;

await Promise.all(everyone.map((c) => c.listen(orgId)));
await sleep(1500);
const startVersion = Math.max(...everyone.map((c) => Math.max(0, ...c.seen.keys())));

// everyone answers inside ~3 s, staggered at random, like a room does
const subs = await Promise.all(
  everyone.map(async (c, i) => {
    await sleep(Math.random() * 3000);
    const sentAt = Date.now();
    const res = await c.req("PUT", `/api/questions/${qid}/response`, { text: `answer ${i}`, baseVersion: 0 });
    return { i, status: res.status, sentAt, ackMs: Date.now() - sentAt };
  }),
);
await sleep(2000);

const statuses = subs.reduce((m, s) => ((m[s.status] = (m[s.status] ?? 0) + 1), m), {});
console.log(`submissions: ${JSON.stringify(statuses)}; server ack ${summary(subs.map((s) => s.ackMs))}`);

// Versions arrive in commit order, so the k-th submission to be acknowledged
// carries version startVersion + k. Match each one to its arrival elsewhere.
const ordered = subs.filter((s) => s.status === 200).sort((a, b) => a.sentAt + a.ackMs - (b.sentAt + b.ackMs));
const delays = [];
let missing = 0;
ordered.forEach((s, k) => {
  const v = startVersion + k + 1;
  everyone.forEach((c, j) => {
    if (j === s.i) return;
    const at = c.seen.get(v);
    if (at === undefined) missing++;
    else delays.push(Math.max(0, at - s.sentAt));
  });
});
console.log(`submit → other sessions notified: ${summary(delays)}; ${missing} notifications never arrived`);
console.log(`within 1 s: ${((100 * delays.filter((d) => d <= 1000).length) / delays.length).toFixed(1)}%`);

const snap = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`host sees submittedCount=${snap.current.submittedCount}, phase=${snap.current.phase}`);

// the reveal: every stream should hear one more version shortly after the deadline
const revealVersion = startVersion + ordered.length + 1;
await sleep(Math.max(0, deadline - Date.now() + 2500));
const revealDelays = everyone.map((c) => c.seen.get(revealVersion)).filter(Boolean).map((t) => t - deadline);
console.log(`reveal heard by ${revealDelays.length}/${everyone.length} streams; after deadline ${summary(revealDelays)}`);
const after = (await people[0].req("GET", `/api/orgs/${orgId}/snapshot`)).body;
console.log(`after: phase=${after.current.phase}, responses revealed=${after.current.results?.responses?.length}`);

for (const c of everyone) c.abort.abort();
console.log(`orgId=${orgId}`);
