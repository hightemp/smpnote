<script lang="ts" generics="Value extends string">
  interface Props {
    label: string;
    options: { value: Value; label: string }[];
    value: Value;
  }
  let { label, options, value = $bindable() }: Props = $props();

  const name = $props.id();
</script>

<div role="radiogroup" aria-label={label}>
  {#each options as option (option.value)}
    <label>
      <input type="radio" {name} value={option.value} bind:group={value} />
      <span>{option.label}</span>
    </label>
  {/each}
</div>

<style>
  div {
    display: inline-flex;
    align-self: start;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  label + label {
    border-left: 1px solid var(--border);
  }

  input {
    position: absolute;
    opacity: 0;
  }

  span {
    display: block;
    padding: 0 9px;
    line-height: 24px;
    white-space: nowrap;
  }

  span:hover {
    background: var(--hover);
  }

  input:checked + span {
    background: var(--accent);
    color: var(--accent-text);
  }

  input:focus-visible + span {
    outline: 2px solid var(--accent);
    outline-offset: -4px;
  }

  input:checked:focus-visible + span {
    outline-color: var(--accent-text);
  }
</style>
