<script lang="ts">
  import type { Dialogs } from './dialogs.svelte';

  const { dialogs }: { dialogs: Dialogs } = $props();

  const question = $derived(dialogs.current?.question);

  function modal(node: HTMLDialogElement) {
    node.showModal();
  }
</script>

{#if question}
  {#key dialogs.current}
    <dialog
      role="alertdialog"
      aria-labelledby="dialog-message"
      oncancel={(event) => {
        event.preventDefault();
        dialogs.current?.answer(question.cancel);
      }}
      {@attach modal}
    >
      <p id="dialog-message">{question.message}</p>
      <div class="buttons">
        {#each question.buttons as { value, label } (value)}
          <button type="button" onclick={() => dialogs.current?.answer(value)}>{label}</button>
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
    border: 1px solid #c4c4c4;
    border-radius: 8px;
    box-shadow: 0 12px 40px rgb(0 0 0 / 25%);
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 25%);
  }

  p {
    margin: 0 0 20px;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .buttons {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

  button {
    padding: 6px 14px;
    border: 1px solid #c4c4c4;
    border-radius: 5px;
    background: #f4f4f4;
    font: inherit;
  }

  button:focus-visible {
    border-color: #2f6fed;
    outline: 2px solid #2f6fed;
  }
</style>
