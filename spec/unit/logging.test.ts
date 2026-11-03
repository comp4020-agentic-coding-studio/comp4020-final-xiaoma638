import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// CLAUDE.md: logs explain actions without carrying credentials, join codes,
// response bodies, selected options or raw keywords. The running app's stdout
// isn't reachable over HTTP, so this drives the service layer directly against
// a throwaway database and reads every line it logs.

const dir = mkdtempSync(join(tmpdir(), "srw-log-"));
process.env.DATABASE_PATH = join(dir, "log.db");

type Service = typeof import("../../src/lib/server/service.ts");
let svc: Service;
const lines: string[] = [];

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  });
  svc = await import("../../src/lib/server/service.ts");
});

afterAll(() => {
  svc?.stopRevealTimers();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const tag = (s: string) => `${s}${Math.random().toString(36).slice(2, 8)}`;
const actor = (participantId: string) => ({ participantId, requestId: crypto.randomUUID() });

describe("structured logs", () => {
  it("record every action without answers, options, keywords, nicknames or join codes", async () => {
    const { db } = await import("../../src/lib/server/db/index.ts");
    const { participants, orgs } = await import("../../src/lib/server/db/schema.ts");
    const { eq } = await import("drizzle-orm");
    const ids = ["host", "alice", "bob"].map(() => crypto.randomUUID());
    for (const id of ids) db().insert(participants).values({ id, credentialHash: tag("hash"), createdAt: Date.now() }).run();
    const [host, alice, bob] = ids.map(actor);

    const secrets = {
      orgName: tag("SecretOrg"),
      hostNick: tag("HostNick"),
      aliceNick: tag("AliceNick"),
      answer: tag("SecretAnswer"),
      keyword: tag("secretkw"),
      optionLabel: tag("SecretOption"),
    };

    const { orgId } = svc.createOrg(host, { name: secrets.orgName, nickname: secrets.hostNick });
    const code = db().select({ c: orgs.joinCode }).from(orgs).where(eq(orgs.id, orgId)).get()!.c;
    svc.joinOrg(alice, { code, nickname: secrets.aliceNick });
    svc.joinOrg(bob, { code, nickname: "Bob" });
    expect(() => svc.joinOrg(bob, { code: "ZZZZZZ", nickname: "Bob" })).toThrow();

    // an open question: answer with a keyword, edit it, reveal, like, close
    const open = svc.createQuestion(host, orgId, { kind: "open", prompt: "What stood out?", durationSec: 0, options: [] });
    svc.startCollection(host, open.questionId);
    const first = svc.submitResponse(alice, open.questionId, { text: secrets.answer, tags: [secrets.keyword], baseVersion: 0 });
    svc.submitResponse(alice, open.questionId, { text: `${secrets.answer} edited`, tags: [secrets.keyword], baseVersion: first.version });
    expect(() => svc.submitResponse(alice, open.questionId, { text: "stale", baseVersion: 0 })).toThrow();
    svc.revealNow(host, open.questionId);
    const revealed = svc.snapshot(orgId, bob.participantId).current!.results!;
    if (revealed.kind !== "open") throw new Error("expected open results");
    const responseId = revealed.responses[0].id;
    svc.setLike(bob, responseId, { liked: true });
    svc.setLike(bob, responseId, { liked: false });
    svc.closeQuestion(host, open.questionId);

    // a choice question: the chosen option must not appear either
    const choice = svc.createQuestion(host, orgId, {
      kind: "choice", prompt: "Pick one", durationSec: 0, options: [secrets.optionLabel, "Other"],
    });
    svc.startCollection(host, choice.questionId);
    const optionId = svc.questionDetail(choice.questionId, alice.participantId).options[0].id;
    svc.submitResponse(alice, choice.questionId, { optionId, baseVersion: 0 });
    svc.revealNow(host, choice.questionId);
    svc.closeQuestion(host, choice.questionId);

    const logged = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
    const events = new Set(logged.map((l) => l.event));
    for (const e of ["org_created", "org_joined", "collection_started", "response_submitted", "response_edited",
      "question_revealed", "response_liked", "response_unliked", "discussion_closed"]) {
      expect(events, `no ${e} line was logged`).toContain(e);
    }
    for (const l of logged) {
      expect(typeof l.ts).toBe("string");
      expect(typeof l.event).toBe("string");
    }
    expect(logged.some((l) => l.event === "org_joined" && l.outcome === "rejected")).toBe(true);

    const all = lines.join("\n");
    for (const [what, value] of Object.entries({ ...secrets, code, optionId })) {
      expect(all, `${what} leaked into the logs`).not.toContain(value);
    }
    expect(all.toLowerCase()).not.toContain(secrets.keyword.toLowerCase());
  });
});
