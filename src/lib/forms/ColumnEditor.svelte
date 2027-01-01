<script lang="ts">
  import type { EditorView } from '@codemirror/view';
  import { insertColumn, type ColumnContent } from '../editor/column';
  import { t } from '../i18n/i18n.svelte';
  import Checkbox from '../ui/Checkbox.svelte';
  import Choice from '../ui/Choice.svelte';
  import TextField from '../ui/TextField.svelte';
  import FormDialog from './FormDialog.svelte';

  const { view, close }: { view: EditorView | undefined; close(): void } = $props();

  let kind = $state<ColumnContent['kind']>('text');
  let text = $state('');
  let start = $state('1');
  let step = $state('1');
  let base = $state<'10' | '16' | '8' | '2'>('10');
  let pad = $state(false);

  const isInteger = (value: string) => /^\s*-?\d{1,15}\s*$/.test(value);
  const valid = $derived(kind === 'text' ? text !== '' : isInteger(start) && isInteger(step));

  function submit() {
    if (!view || !valid) return;
    const content: ColumnContent =
      kind === 'text'
        ? { kind, text }
        : { kind, start: Number(start), step: Number(step), base: Number(base), pad };
    view.dispatch(insertColumn(view.state, content));
    close();
  }
</script>

<FormDialog title={t('column.title')} action={t('column.insert')} onsubmit={submit} {close}>
  <Choice
    label={t('column.content')}
    bind:value={kind}
    options={[
      { value: 'text', label: t('column.text') },
      { value: 'number', label: t('column.numbers') },
    ]}
  />
  {#if kind === 'text'}
    <TextField label={t('column.text')} bind:value={text} data-autofocus />
  {:else}
    <label class="row">
      {t('column.start')}
      <TextField label={t('column.start')} bind:value={start} invalid={!isInteger(start)} />
    </label>
    <label class="row">
      {t('column.step')}
      <TextField label={t('column.step')} bind:value={step} invalid={!isInteger(step)} />
    </label>
    <Choice
      label={t('column.base')}
      bind:value={base}
      options={[
        { value: '10', label: 'Dec' },
        { value: '16', label: 'Hex' },
        { value: '8', label: 'Oct' },
        { value: '2', label: 'Bin' },
      ]}
    />
    <Checkbox label={t('column.pad')} bind:checked={pad} />
  {/if}
</FormDialog>

<style>
  .row {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }
</style>
