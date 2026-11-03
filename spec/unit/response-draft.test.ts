import { describe, expect, it } from "vitest";
import { draftFromResponse, draftMatchesResponse, hasDraftContent, reconcileSavedDraft, restorableDraft } from "../../src/lib/response-draft.ts";
import type { MyResponse } from "../../src/lib/types.ts";

const saved: MyResponse = { optionId: null, text: "First answer", tags: ["layout"], version: 2 };

describe("response acknowledgement races", () => {
  it("keeps text typed while an earlier save was in flight", () => {
    const submitted = { optionId: null, text: "First answer", tagsInput: "layout" };
    const latest = { ...submitted, text: "A more complete answer" };
    const result = reconcileSavedDraft(latest, submitted, saved);
    expect(result.draft.text).toBe("A more complete answer");
    expect(result.hasNewEdits).toBe(true);
    expect(result.version).toBe(2);
    expect(draftMatchesResponse("open", result.draft, saved)).toBe(false);
  });

  it("also preserves keywords and a changed choice during the request", () => {
    const submitted = { optionId: "a", text: "", tagsInput: "" };
    const latest = { ...submitted, optionId: "b", tagsInput: "new" };
    const result = reconcileSavedDraft(latest, submitted, { ...saved, optionId: "a", text: null, tags: [] });
    expect(result.draft).toEqual(latest);
    expect(result.hasNewEdits).toBe(true);
  });

  it("uses confirmed server content when the user made no later changes", () => {
    const submitted = { optionId: null, text: "  First answer  ", tagsInput: "LAYOUT, layout" };
    const result = reconcileSavedDraft(submitted, submitted, saved);
    expect(result.draft).toEqual(draftFromResponse(saved));
    expect(result.hasNewEdits).toBe(false);
  });
});

describe("draft recovery after reveal", () => {
  it("keeps an unsubmitted answer recoverable when no response was saved", () => {
    const draft = { optionId: null, text: "Please keep this", tagsInput: "" };
    expect(hasDraftContent("open", draft)).toBe(true);
    expect(draftMatchesResponse("open", draft, null)).toBe(false);
  });

  it("recognizes a confirmed submission even when its acknowledgement was lost", () => {
    const draft = { optionId: null, text: " First answer ", tagsInput: "LAYOUT, layout" };
    expect(draftMatchesResponse("open", draft, saved)).toBe(true);
  });

  it("keeps a changed draft distinct from the earlier answer that is counted", () => {
    const draft = { optionId: null, text: "First answer", tagsInput: "contrast" };
    expect(draftMatchesResponse("open", draft, saved)).toBe(false);
    expect(draftMatchesResponse("choice", { ...draft, optionId: "b" }, { ...saved, optionId: "a" })).toBe(false);
  });

  it("does not invent a recovery draft for an untouched form", () => {
    expect(hasDraftContent("open", draftFromResponse(null))).toBe(false);
    expect(hasDraftContent("choice", draftFromResponse(null))).toBe(false);
  });
});

describe("restoring a stashed draft", () => {
  // Tab A saved v1, typed more and left; tab B then saved v2.
  const newer: MyResponse = { optionId: null, text: "Tab B's newer answer", tags: [], version: 2 };
  const stash = { optionId: null, text: "Tab A's old draft", tagsInput: "", baseVersion: 1 };

  it("keeps the version the draft was written against, so the server can refuse it as stale", () => {
    const back = restorableDraft("open", stash, true, newer);
    expect(back?.draft.text).toBe("Tab A's old draft");
    expect(back?.baseVersion).toBe(1);
    expect(back?.baseVersion).not.toBe(newer.version);
  });

  it("treats a draft stashed before any save as based on no answer", () => {
    expect(restorableDraft("open", { optionId: null, text: "first try", tagsInput: "" }, true, null)?.baseVersion).toBe(0);
  });

  it("restores nothing once collection is over, when the draft is empty, or when it equals the saved answer", () => {
    expect(restorableDraft("open", stash, false, newer)).toBeNull();
    expect(restorableDraft("open", { ...stash, text: "  " }, true, newer)).toBeNull();
    expect(restorableDraft("open", { ...stash, text: "Tab B's newer answer" }, true, newer)).toBeNull();
    expect(restorableDraft("open", null, true, newer)).toBeNull();
  });
});
