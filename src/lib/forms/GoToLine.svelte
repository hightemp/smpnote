<script lang="ts">
  import { EditorView } from '@codemirror/view';
  import { untrack } from 'svelte';
  import { t } from '../i18n/i18n.svelte';
  import TextField from '../ui/TextField.svelte';
  import FormDialog from './FormDialog.svelte';

  const { view, close }: { view: EditorView | undefined; close(): void } = $props();

  const doc = untrack(() => view?.state.doc);
  const count = doc?.lines ?? 1;
  let value = $state('');
  const line = $derived(/^\s*\d+\s*$/.test(value) ? Number(value) : NaN);

  function submit() {
    if (!view || !doc || Number.isNaN(line)) return;
    const { from } = doc.line(Math.min(Math.max(line, 1), count));
    view.dispatch({
      selection: { anchor: from },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
    close();
  }
</script>

<FormDialog title={t('goToLine.title')} action={t('goToLine.go')} onsubmit={submit} {close}>
  <TextField
    label={t('goToLine.line', { count })}
    bind:value
    invalid={value !== '' && Number.isNaN(line)}
    inputmode="numeric"
    data-autofocus
  />
</FormDialog>
