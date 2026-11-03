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

/** Asks the browser to confirm leaving while `dirty()` is true. Returns the cleanup. */
export function guardUnload(dirty: () => boolean): () => void {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!dirty()) return;
    e.preventDefault();
    e.returnValue = "";
  };
  window.addEventListener("beforeunload", onBeforeUnload);
  return () => window.removeEventListener("beforeunload", onBeforeUnload);
}
