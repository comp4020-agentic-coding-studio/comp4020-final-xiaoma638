import { normaliseTags, type QuestionKind } from "./domain/rules.ts";
import type { MyResponse } from "./types.ts";

export type ResponseDraft = { optionId: string | null; text: string; tagsInput: string };

export function draftFromResponse(response: MyResponse | null): ResponseDraft {
  return {
    optionId: response?.optionId ?? null,
    text: response?.text ?? "",
    tagsInput: response?.tags.join(", ") ?? "",
  };
}

/** An acknowledgement owns the submitted fields, never edits made while it travelled. */
export function reconcileSavedDraft(current: ResponseDraft, submitted: ResponseDraft, saved: MyResponse) {
  const hasNewEdits = current.optionId !== submitted.optionId || current.text !== submitted.text || current.tagsInput !== submitted.tagsInput;
  return { draft: hasNewEdits ? current : draftFromResponse(saved), hasNewEdits, version: saved.version };
}

export function hasDraftContent(kind: QuestionKind, draft: ResponseDraft): boolean {
  return kind === "choice" ? draft.optionId !== null : draft.text.trim() !== "" || draft.tagsInput.trim() !== "";
}

/** Compare the same trimmed text and normalized keywords that the server stores. */
export function draftMatchesResponse(kind: QuestionKind, draft: ResponseDraft, response: MyResponse | null): boolean {
  if (!response) return false;
  if (kind === "choice") return draft.optionId === response.optionId;
  const tags = normaliseTags(draft.tagsInput.split(","));
  return tags.ok && draft.text.trim() === response.text &&
    [...tags.value].sort().join("\n") === [...response.tags].sort().join("\n");
}

/** What a tab keeps of an unsaved answer: the text, and which saved version it was written against. */
export type StashedDraft = ResponseDraft & { baseVersion?: number };

/**
 * The draft to put back in the form when the page comes back, or null to show
 * the saved answer instead. The draft keeps the version it was written
 * against, never the server's current one, so a draft from before another
 * tab's save meets the server's stale-version check instead of replacing the
 * newer answer.
 */
export function restorableDraft(
  kind: QuestionKind,
  stash: StashedDraft | null,
  collecting: boolean,
  saved: MyResponse | null,
): { draft: ResponseDraft; baseVersion: number } | null {
  if (!stash || !collecting || !hasDraftContent(kind, stash) || draftMatchesResponse(kind, stash, saved)) return null;
  const { baseVersion = 0, ...draft } = stash;
  return { draft, baseVersion };
}
