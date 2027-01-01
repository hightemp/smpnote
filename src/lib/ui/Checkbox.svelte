<script lang="ts">
  let { label, checked = $bindable() }: { label: string; checked: boolean } = $props();
</script>

<label><input type="checkbox" bind:checked />{label}</label>

<style>
  label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  input {
    display: grid;
    flex: none;
    width: 15px;
    height: 15px;
    margin: 0;
    place-content: center;
    border: 1px solid var(--text-muted);
    border-radius: 3px;
    appearance: none;
    background: var(--editor);
  }

  input:checked {
    border-color: var(--accent);
    background: var(--accent);
  }

  input:checked::before {
    color: var(--accent-text);
    content: '✓';
    font-size: 12px;
    line-height: 1;
  }

  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
