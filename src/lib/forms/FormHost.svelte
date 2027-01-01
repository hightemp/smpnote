<script lang="ts">
  import type { Editor } from '../editor/editor';
  import ColumnEditor from './ColumnEditor.svelte';
  import type { Forms } from './forms.svelte';
  import GoToLine from './GoToLine.svelte';

  const { forms, editor }: { forms: Forms; editor: () => Editor | null } = $props();
  const close = () => forms.close();
</script>

{#if forms.current === 'goToLine'}
  <GoToLine view={editor()?.view} {close} />
{:else if forms.current === 'columnEditor'}
  <ColumnEditor view={editor()?.view} {close} />
{/if}
