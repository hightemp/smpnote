<script lang="ts">
  import Button from '../ui/Button.svelte';
  import type { Dialogs } from './dialogs.svelte';

  const { dialogs }: { dialogs: Dialogs } = $props();

  const question = $derived(dialogs.current?.question);

  function modal(node: HTMLDialogElement) {
    // Makes the rest of the window inert and keeps the focus inside.
    node.showModal();
  }

  function moveFocus(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  }
</script>

{#if question}
  {#key dialogs.current}
    <dialog
      role="alertdialog"
      aria-labelledby="dialog-message"
      onkeydown={moveFocus}
      oncancel={(event) => {
        event.preventDefault();
        dialogs.current?.answer(question.cancel);
      }}
      {@attach modal}
    >
      <p id="dialog-message">{question.message}</p>
      <div class="buttons">
        {#each question.buttons as { value, label }, index (value)}
          <Button primary={index === 0} onclick={() => dialogs.current?.answer(value)}>
            {label}
          </Button>
        {/each}
      </div>
    </dialog>
  {/key}
{/if}

<style>
  dialog {
    min-width: 320px;
    max-width: 480px;
    padding: 20px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    box-shadow: 0 12px 40px var(--shadow);
    color: var(--text);
  }

  dialog::backdrop {
    background: var(--overlay);
  }

  p {
    max-height: 50vh;
    margin: 0 0 20px;
    overflow-y: auto;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .buttons {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
