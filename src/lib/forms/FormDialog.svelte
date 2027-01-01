<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/i18n.svelte';
  import Button from '../ui/Button.svelte';

  interface Props {
    title: string;
    action: string;
    onsubmit(): void;
    close(): void;
    children: Snippet;
  }
  const { title, action, onsubmit, close, children }: Props = $props();

  function open(node: HTMLDialogElement) {
    node.showModal();
    node.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }
</script>

<dialog
  aria-label={title}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  {@attach open}
>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      onsubmit();
    }}
  >
    <h2>{title}</h2>
    {@render children()}
    <div class="buttons">
      <Button primary submit>{action}</Button>
      <Button onclick={close}>{t('dialog.cancel')}</Button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    min-width: 320px;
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

  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  h2 {
    margin: 0;
    font-size: 15px;
  }

  .buttons {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
