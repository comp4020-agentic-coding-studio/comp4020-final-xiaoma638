<script lang="ts">
  import { onMount, tick } from "svelte";
  import { clearStash, guardNavigation, guardUnload, readStash, writeStash } from "#lib/stash.ts";
  import { LIMITS, type QuestionKind } from "#lib/domain/rules.ts";
  import { api, ApiError } from "#lib/live.svelte.ts";
  import type { QuestionView } from "#lib/types.ts";

  // Creates a draft question, or edits the current draft when one is given.
  let {
    orgId,
    draft = null,
    onchange = () => {},
    oncancel,
  }: {
    orgId: string;
    draft?: QuestionView | null;
    onchange?: () => void;
    oncancel?: () => void;
  } = $props();

  const DURATIONS = [
    { sec: 30, label: "30s" },
    { sec: 60, label: "1m" },
    { sec: 120, label: "2m" },
    { sec: 180, label: "3m" },
    { sec: 300, label: "5m" },
    { sec: 600, label: "10m" },
    { sec: LIMITS.untimed, label: "No limit" },
  ];

  // Common first questions for a crit or retro. Offered only while the
  // question box is empty, so picking one never replaces typed text.
  const STARTERS: { label: string; kind: QuestionKind; prompt: string; options?: string[] }[] = [
    { label: "What worked", kind: "open", prompt: "What worked well, and why?" },
    { label: "Change one thing", kind: "open", prompt: "If you could change one thing, what would it be?" },
    { label: "Still unclear", kind: "open", prompt: "What is still unclear to you?" },
    { label: "Confidence check", kind: "choice", prompt: "How confident are you in this direction?", options: ["Very confident", "Somewhat confident", "Not yet"] },
  ];

  // svelte-ignore state_referenced_locally
  let kind = $state<QuestionKind>(draft?.kind ?? "open");
  // svelte-ignore state_referenced_locally
  let prompt = $state(draft?.prompt ?? "");
  // svelte-ignore state_referenced_locally
  let optionLabels = $state<string[]>(draft && draft.options.length > 0 ? draft.options.map((o) => o.label) : ["", ""]);
  // svelte-ignore state_referenced_locally
  let durationSec = $state(draft?.durationSec ?? 120);
  // A draft saved with an unusual duration keeps it as one more choice.
  const durationChoices = $derived(
    DURATIONS.some((d) => d.sec === Number(durationSec)) ? DURATIONS : [...DURATIONS, { sec: Number(durationSec), label: `${durationSec}s` }],
  );
  let error = $state("");
  let saving = $state(false);

  // Unsaved question text survives leaving the page or reloading, in this tab only.
  type Fields = { kind: QuestionKind; prompt: string; optionLabels: string[]; durationSec: number };
  // svelte-ignore state_referenced_locally
  const stashKey = draft ? `question:${draft.id}` : `new-question:${orgId}`;
  // svelte-ignore state_referenced_locally
  const original: Fields = { kind, prompt, optionLabels: [...optionLabels], durationSec: Number(durationSec) };
  const same = (a: Fields, b: Fields) =>
    a.kind === b.kind && a.prompt === b.prompt && Number(a.durationSec) === Number(b.durationSec)
    && (a.kind !== "choice" || a.optionLabels.join("\u0000") === b.optionLabels.join("\u0000"));
  const fields = $derived<Fields>({ kind, prompt, optionLabels: [...optionLabels], durationSec: Number(durationSec) });
  const changed = $derived(!same(fields, original));
  let restored = $state(false);
  let settled = false;
  onMount(() => {
    const stash = readStash<Fields>(stashKey);
    if (stash && !same(stash, original)) {
      kind = stash.kind;
      prompt = stash.prompt;
      optionLabels = stash.optionLabels.length > 0 ? stash.optionLabels : ["", ""];
      durationSec = stash.durationSec;
      restored = true;
    }
    settled = true;
    return guardUnload(() => changed && !saving);
  });
  guardNavigation(() => changed && !saving);
  $effect(() => {
    const current = fields;
    if (!settled) return;
    if (changed) writeStash(stashKey, current);
    else clearStash(stashKey);
  });
  function cancel() {
    if (changed && !confirm("Discard your changes to this question?")) return;
    clearStash(stashKey);
    oncancel?.();
  }
  let optionInputs = $state<HTMLInputElement[]>([]);
  let promptInput = $state<HTMLTextAreaElement | null>(null);

  async function useStarter(starter: (typeof STARTERS)[number]) {
    kind = starter.kind;
    prompt = starter.prompt;
    if (starter.options) optionLabels = [...starter.options];
    await tick();
    promptInput?.focus();
  }

  async function addOption() {
    optionLabels.push("");
    await tick();
    optionInputs[optionLabels.length - 1]?.focus();
  }

  async function removeOption(index: number) {
    optionLabels.splice(index, 1);
    await tick();
    optionInputs[Math.min(index, optionLabels.length - 1)]?.focus();
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    saving = true;
    error = "";
    const body = { kind, prompt, durationSec: Number(durationSec), options: kind === "choice" ? optionLabels : [] };
    try {
      if (draft) await api("PUT", `/api/questions/${draft.id}`, body);
      else await api("POST", `/api/orgs/${orgId}/questions`, body);
      clearStash(stashKey);
      onchange();
    } catch (err) {
      error = err instanceof ApiError ? err.message : "Couldn't save the question.";
    } finally {
      saving = false;
    }
  }
</script>

<form onsubmit={save} aria-busy={saving}>
  {#if restored}<p class="status warn restored" role="status">Restored your unsaved question. It isn't saved until you {draft ? "save" : "create"} the draft.</p>{/if}
  <fieldset disabled={saving}>
    <legend>Question type</legend>
    <div class="types">
      <label class="type" class:selected={kind === "open"}>
        <input type="radio" name="question-type" bind:group={kind} value="open" />
        <span>Open answer</span>
      </label>
      <label class="type" class:selected={kind === "choice"}>
        <input type="radio" name="question-type" bind:group={kind} value="choice" />
        <span>Single choice</span>
      </label>
    </div>
  </fieldset>

  <label for="prompt">Question</label>
  {#if !draft && prompt.trim() === ""}
    <div class="starters" role="group" aria-label="Start from a common question">
      <span class="hint">Start from</span>
      {#each STARTERS as starter (starter.label)}
        <button type="button" class="chip" onclick={() => useStarter(starter)} disabled={saving}>{starter.label}</button>
      {/each}
    </div>
  {/if}
  <textarea id="prompt" class="prompt" bind:this={promptInput} bind:value={prompt} maxlength={LIMITS.prompt} placeholder="What do you want the group to answer?" required disabled={saving}></textarea>

  {#if kind === "choice"}
    <fieldset disabled={saving}>
      <legend>Options <span class="hint">{LIMITS.minOptions}–{LIMITS.maxOptions}</span></legend>
      {#each optionLabels as _, i (i)}
        <div class="opt">
          <span class="letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>
          <label class="visually-hidden" for="opt-{i}">Option {i + 1}</label>
          <input id="opt-{i}" type="text" bind:this={optionInputs[i]} bind:value={optionLabels[i]} maxlength={LIMITS.option} placeholder="Option {i + 1}" required />
          {#if optionLabels.length > LIMITS.minOptions}
            <button type="button" class="ghost remove" onclick={() => removeOption(i)}>
              <span aria-hidden="true">✕</span><span class="visually-hidden">Remove option {i + 1}</span>
            </button>
          {/if}
        </div>
      {/each}
      {#if optionLabels.length < LIMITS.maxOptions}
        <button type="button" class="ghost" onclick={addOption}>+ Add option</button>
      {/if}
    </fieldset>
  {/if}

  <fieldset disabled={saving}>
    <legend>Answering time</legend>
    <div class="durations">
      {#each durationChoices as d (d.sec)}
        <label class="duration" class:selected={Number(durationSec) === d.sec} class:wide={d.sec === LIMITS.untimed}>
          <input type="radio" name="duration" bind:group={durationSec} value={d.sec} />
          <span class="num">{d.label}</span>
        </label>
      {/each}
    </div>
    {#if Number(durationSec) === LIMITS.untimed}
      <p class="hint untimed-hint">You reveal the answers when the group is ready. If you leave, they stay hidden.</p>
    {/if}
  </fieldset>

  {#if error}<p class="status bad" role="alert">{error}</p>{/if}
  <span class="visually-hidden" role="status">{saving ? "Saving draft…" : ""}</span>
  <div class="actions">
    <button type="submit" disabled={saving}>{saving ? "Saving…" : draft ? "Save draft" : "Create draft"}</button>
    {#if oncancel}
      <button type="button" class="secondary" onclick={cancel} disabled={saving}>Cancel</button>
    {/if}
  </div>
</form>

<style>
  .types {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.25rem;
    width: min(100%, 26rem);
    border: 1px solid var(--line);
    border-radius: var(--radius-s);
    background: var(--paper);
  }
  .type {
    position: relative;
    display: flex; align-items: center; justify-content: center;
    min-width: 0;
    min-height: 44px;
    margin: 0;
    padding: 0.55rem 0.75rem;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    font-weight: 600;
    font-size: 0.94rem;
    text-align: center;
    cursor: pointer;
    transition: border-color 0.15s, background 0.15s;
  }
  .type:hover:not(:has(input:disabled)) { background: var(--surface); }
  .type.selected { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); box-shadow: var(--shadow-s); }
  .type:has(input:focus-visible) { outline: 3px solid var(--focus); outline-offset: 2px; }
  .type input { position: absolute; opacity: 0; pointer-events: none; }
  .prompt { font-family: var(--font-display); font-size: 1.15rem; min-height: 5rem; }
  .opt { display: flex; align-items: center; gap: 0.5rem; margin: 0.45rem 0; }
  .opt input { flex: 1; min-width: 0; }
  .letter {
    flex: none; width: 1.9rem; height: 1.9rem; display: grid; place-items: center;
    border-radius: 6px; border: 1px solid var(--line-strong); background: var(--surface);
    font-weight: 700; font-size: 0.9rem; color: var(--muted);
  }
  .remove { min-width: 44px; padding: 0.4rem; color: var(--muted); }
  .starters { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin: 0.1rem 0 0.55rem; }
  .starters .hint { margin-right: 0.15rem; }
  .chip {
    min-height: 36px;
    padding: 0.3rem 0.8rem;
    border: 1px dashed var(--line-strong);
    border-radius: 999px;
    background: transparent;
    color: var(--ink);
    font-size: 0.85rem;
    font-weight: 600;
    box-shadow: none;
  }
  .chip:hover:not(:disabled) { border-style: solid; border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
  .durations { display: grid; grid-template-columns: repeat(auto-fill, minmax(2.8rem, 1fr)); gap: 0.4rem; max-width: 26rem; }
  .duration {
    position: relative;
    display: grid; place-items: center;
    min-height: 44px;
    margin: 0;
    padding: 0.4rem 0.25rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-s);
    background: var(--paper);
    font-weight: 600;
    font-size: 0.92rem;
    cursor: pointer;
    transition: border-color 0.15s, background 0.15s;
  }
  .duration:hover:not(:has(input:disabled)) { border-color: var(--accent); }
  .duration.selected { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); box-shadow: var(--shadow-s); }
  .duration:has(input:focus-visible) { outline: 3px solid var(--focus); outline-offset: 2px; }
  .duration.wide { grid-column: span 2; }
  .untimed-hint { margin: 0.5rem 0 0; }
  .duration input { position: absolute; opacity: 0; pointer-events: none; }
  .duration:has(input:disabled) { cursor: wait; opacity: 0.65; }
  .type:has(input:disabled) { cursor: wait; opacity: 0.65; }
  .actions { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; margin-top: 1.25rem; }
</style>
