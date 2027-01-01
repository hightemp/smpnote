<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** The button that Enter is expected to press. */
    primary?: boolean;
    /** Submits the surrounding form instead of running `onclick`. */
    submit?: boolean;
    onclick?(): void;
    children: Snippet;
  }
  const { primary = false, submit = false, onclick, children }: Props = $props();
</script>

<button type={submit ? 'submit' : 'button'} class={{ primary }} {onclick}>
  {@render children()}
</button>

<style>
  button {
    min-width: 76px;
    padding: 6px 14px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--chrome);
    color: var(--text);
    font: inherit;
  }

  button:hover {
    background: var(--hover);
  }

  .primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-text);
  }

  .primary:hover {
    background: var(--accent);
    filter: brightness(1.1);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
