import { beforeNavigate } from "$app/navigation";

// Unsaved form text kept in this browser tab, so leaving the page or
// reloading doesn't lose it. sessionStorage only: it never reaches the server,
// another tab or another person, and a restored stash is always shown as
// "not submitted" until the server confirms a save. Storage can be missing
// (private windows, blocked site data), so every access is guarded and the
// forms work the same without it.

const PREFIX = "srw-stash:";

export function readStash<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeStash(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable or full */
  }
}

export function clearStash(key: string): void {
  try {
    sessionStorage.removeItem(PREFIX + key);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Asks before leaving while `dirty()` is true. A full unload (reload, closing
 * the tab, typing another address) gets the browser's own prompt; that handler
 * is what this returns, as its cleanup. In-app links never unload the page, so
 * components also call `guardNavigation` during init for those.
 */
export function guardUnload(dirty: () => boolean): () => void {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!dirty()) return;
    e.preventDefault();
    e.returnValue = "";
  };
  window.addEventListener("beforeunload", onBeforeUnload);
  return () => window.removeEventListener("beforeunload", onBeforeUnload);
}

const LEAVE_MESSAGE = "You have an answer or question that isn't saved. Leave this page? It stays as a draft in this tab, but it hasn't been submitted.";

// One answer per navigation, however many forms on the page are guarding it:
// the first guard asks, and the rest reuse that answer.
let asked: { href: string; at: number; leave: boolean } | null = null;

/** Confirms in-app navigation away while `dirty()` is true. Call during component init. */
export function guardNavigation(dirty: () => boolean): void {
  beforeNavigate((navigation) => {
    // full unloads are the browser's prompt (guardUnload); asking twice would be noise
    if (navigation.willUnload || !dirty()) return;
    const href = navigation.to?.url.href ?? "";
    const now = Date.now();
    // every guard's hook runs synchronously for one navigation, so a match within a moment is the same one
    if (!asked || asked.href !== href || now - asked.at > 500) asked = { href, at: now, leave: confirm(LEAVE_MESSAGE) };
    if (!asked.leave) navigation.cancel();
  });
}
