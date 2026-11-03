<script lang="ts">
  let { data } = $props();
</script>

<svelte:head><title>About · Silent Review Wall</title></svelte:head>

<!-- A visitor reads the argument first; starting a review is one step from here. -->
<nav class="card start" aria-labelledby="start-h">
  <h2 id="start-h">Try it with your group</h2>
  <p class="flow">Answer alone <span aria-hidden="true">→</span> reveal together <span aria-hidden="true">→</span> pick what to discuss</p>
  <div class="start-actions">
    <a class="button" href="/?mode=host">Host a review</a>
    <a class="button secondary" href="/?mode=join">Join with a code</a>
  </div>
</nav>

<!-- README.md is repository content, not user input -->
<article class="card readme">{@html data.html}</article>

<style>
  .start { max-width: 46rem; margin: 1rem auto 0; display: grid; gap: 0.5rem; }
  .start h2 { margin: 0; font-size: 1.2rem; }
  .flow { margin: 0; color: var(--ink-soft); }
  .start-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 0.4rem; }
  .start-actions .button { flex: 1 1 12rem; justify-content: center; }
  .readme { max-width: 46rem; margin: 1rem auto; font-size: 1.05rem; line-height: 1.7; }
  .readme :global(h1) { margin-top: 0; }
  .readme :global(h2) { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--line); }
  .readme :global(img) { max-width: 100%; height: auto; border-radius: var(--radius-s); }
  .readme :global(pre) { overflow-x: auto; padding: 1rem; background: var(--paper); border-radius: var(--radius-s); }
  .readme :global(code) { font-family: var(--font-mono); font-size: 0.92em; }
  .readme :global(blockquote) { margin: 1rem 0; padding: 0.25rem 1rem; border-left: 4px solid var(--line-strong); color: var(--ink-soft); }
</style>
