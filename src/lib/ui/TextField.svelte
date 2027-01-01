<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLInputAttributes, 'value' | 'type'> {
    /** Accessible name; also shown while the field is empty. */
    label: string;
    value: string;
    invalid?: boolean;
    input?: HTMLInputElement;
  }
  let { label, value = $bindable(), invalid, input = $bindable(), ...rest }: Props = $props();
</script>

<input
  type="text"
  autocomplete="off"
  spellcheck="false"
  aria-label={label}
  placeholder={label}
  aria-invalid={invalid || undefined}
  bind:value
  bind:this={input}
  {...rest}
/>

<style>
  input {
    box-sizing: border-box;
    min-width: 0;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    outline: none;
    background: var(--editor);
    color: var(--editor-text);
    font: inherit;
    user-select: text;
    -webkit-user-select: text;
  }

  input::placeholder {
    color: var(--text-muted);
  }

  input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  input[aria-invalid] {
    border-color: var(--dirty);
    box-shadow: 0 0 0 1px var(--dirty);
  }
</style>
