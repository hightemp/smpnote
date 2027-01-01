<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../i18n/i18n.svelte';
  import Button from '../ui/Button.svelte';
  import Checkbox from '../ui/Checkbox.svelte';
  import Choice from '../ui/Choice.svelte';
  import Icon from '../ui/Icon.svelte';
  import TextField from '../ui/TextField.svelte';
  import type { Search } from './search.svelte';

  interface Props {
    search: Search;
    pickFolder(): Promise<string | null>;
    close(): void;
  }
  const { search, pickFolder, close }: Props = $props();

  async function chooseFolder() {
    search.folder = (await pickFolder()) ?? search.folder;
  }

  let input = $state<HTMLInputElement>();
  /** Number of replacements just made; cleared by the next change of the query. */
  let replaced = $state<number | null>(null);

  $effect(() => {
    void search.focusRequests;
    input?.focus();
    input?.select();
  });
  $effect(() => {
    void search.query;
    untrack(() => (replaced = null));
  });

  const message = $derived.by(() => {
    const { count, current, complete, error } = search.status;
    if (error) return error;
    if (search.failure) return search.failure;
    if (search.searching) return t('search.running');
    if (replaced !== null) return t('search.replaced', { count: replaced });
    if (!search.query.search) return '';
    if (!complete) return t('search.tooMany', { count });
    if (current > 0) return t('search.position', { current, count });
    return t('search.count', { count });
  });

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') close();
    else if (event.key === 'Enter' && event.target === input) {
      if (event.shiftKey) search.previous();
      else search.next();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div role="search" aria-label={t('search.title')} {onkeydown}>
  <div class="fields">
    <TextField
      label={t('search.find')}
      bind:value={() => search.query.search, (value) => search.set({ search: value })}
      bind:input
      invalid={search.status.error !== null}
    />
    <TextField
      label={t('search.replace')}
      bind:value={() => search.query.replace, (value) => search.set({ replace: value })}
    />
  </div>
  <div class="controls">
    <div class="row">
      <Button onclick={() => search.previous()}>{t('search.previous')}</Button>
      <Button onclick={() => search.next()}>{t('search.next')}</Button>
      <Button onclick={() => search.findInAll()}>{t('search.findInAll')}</Button>
      <span class="message" role="status">{message}</span>
      <button type="button" class="close" aria-label={t('search.close')} onclick={close}>
        <Icon name="close" />
      </button>
    </div>
    <div class="row">
      <Button onclick={() => search.replaceNext()}>{t('search.replaceNext')}</Button>
      <Button onclick={() => (replaced = search.replaceAll())}>{t('search.replaceAll')}</Button>
      <Button onclick={() => (replaced = search.replaceInAll())}>{t('search.replaceInAll')}</Button>
      <Choice
        label={t('search.mode')}
        bind:value={() => search.query.mode, (mode) => search.set({ mode })}
        options={[
          { value: 'normal', label: t('search.normal') },
          { value: 'extended', label: t('search.extended') },
          { value: 'regexp', label: t('search.regexp') },
        ]}
      />
      <Checkbox
        label={t('search.caseSensitive')}
        bind:checked={
          () => search.query.caseSensitive, (caseSensitive) => search.set({ caseSensitive })
        }
      />
      <Checkbox
        label={t('search.wholeWord')}
        bind:checked={() => search.query.wholeWord, (wholeWord) => search.set({ wholeWord })}
      />
    </div>
  </div>
  <div class="files">
    <TextField label={t('search.folder')} bind:value={search.folder} />
    <Button onclick={chooseFolder}>{t('search.chooseFolder')}</Button>
    <TextField label={t('search.mask')} bind:value={search.mask} />
    <Checkbox label={t('search.allFiles')} bind:checked={search.allFiles} />
    {#if search.searching}
      <Button onclick={() => search.cancel()}>{t('search.stop')}</Button>
    {:else}
      <Button onclick={() => void search.findInFiles()}>{t('search.findInFiles')}</Button>
    {/if}
  </div>
</div>

<style>
  [role='search'] {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px;
    border-top: 1px solid var(--border);
    background: var(--chrome);
  }

  .fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 140px;
  }

  .controls {
    display: flex;
    flex: 3;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    align-items: center;
  }

  .row :global(button) {
    padding-block: 0;
    line-height: 24px;
  }

  .files {
    display: flex;
    flex: 1 0 100%;
    gap: 8px;
    align-items: center;
  }

  .files :global(input[type='text']) {
    flex: 1;
  }

  .files :global(button) {
    padding-block: 0;
    line-height: 24px;
  }

  .message {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .close {
    width: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    color: inherit;
  }

  .close:hover {
    background: var(--hover);
  }
</style>
