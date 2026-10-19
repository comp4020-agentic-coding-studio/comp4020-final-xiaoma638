// @ts-nocheck — developer-only test driver, not part of the typed harness
// T08: keeps two live browser sessions open while the machine restarts, and
// reports what each one shows before, during and after.
// Usage: APP_URL=https://<app>.fly.dev MACHINE=<id> APP=<app> node scripts/testing/restart-drive.mjs
import { execFileSync } from "node:child_process";
import { browser, sleep } from "../verify-interactions/cdp.mjs";

const base = process.env.APP_URL;
const machine = process.env.MACHINE;
const app = process.env.APP;

class Client {
  jar = new Map();
  async req(method, path, body) {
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
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
}

const host = new Client();
const orgId = (await host.req("POST", "/api/orgs", { name: "T08 restart", nickname: "Host" })).body.orgId;
const code = (await host.req("GET", `/api/orgs/${orgId}/snapshot`)).body.org.joinCode;
const bob = new Client();
await bob.req("POST", "/api/join", { code, nickname: "Bob" });
const qid = (await host.req("POST", `/api/orgs/${orgId}/questions`, { kind: "open", prompt: "T08 — survive a restart", durationSec: 0 })).body.questionId;
await host.req("POST", `/api/questions/${qid}/start`);
await host.req("PUT", `/api/questions/${qid}/response`, { text: "before restart", baseVersion: 0 });

const a = await browser({ cookie: host.jar.get("srw_credential"), w: 1280, h: 900 });
const b = await browser({ cookie: bob.jar.get("srw_credential"), w: 1280, h: 900 });
for (const p of [a, b]) {
  await p.go(`${base}/o/${orgId}`, 2500);
  await p.until(`document.querySelector('.live')?.textContent.includes('Live')`, 8000);
}
const status = (p) => p.ev(`document.querySelector('.live')?.textContent.trim()`);
const count = (p) => p.ev(`document.querySelector('.answered .num')?.textContent.trim()`);
console.log(`before: A="${await status(a)}" count=${await count(a)}; B="${await status(b)}" count=${await count(b)}`);

const t0 = Date.now();
execFileSync("mise", ["exec", "--", "flyctl", "machine", "restart", machine, "-a", app], { stdio: "ignore" });
console.log(`restart command returned after ${Date.now() - t0}ms; A="${await status(a)}" B="${await status(b)}"`);
const sawLost = await b.ev(`!!document.querySelector('.status.warn')`);

const backA = await a.until(`document.querySelector('.live')?.textContent.includes('Live')`, 30000);
const backB = await b.until(`document.querySelector('.live')?.textContent.includes('Live')`, 30000);
console.log(`back to Live: A after ${backA}ms, B after ${backB}ms (from restart return); B showed warning banner: ${sawLost}`);

// does live sync still work, without a manual refresh?
await b.click("#answer");
await b.type("after restart");
await b.click("button[type=submit]");
const saved = await b.until(`document.querySelector('.saved-badge') !== null`, 5000);
const synced = await a.until(`document.querySelector('.answered .num')?.textContent.trim() === '2'`, 3000);
console.log(`after: B saved in ${saved}ms; A's count reached 2 in ${synced}ms; A count=${await count(a)}`);
a.close();
b.close();
