<script lang="ts">
  import type { Command } from '../commands/command';
  import type { Editor } from '../editor/editor';
  import ColumnEditor from './ColumnEditor.svelte';
  import type { Forms } from './forms.svelte';
  import type { Settings } from '../settings/settings.svelte';
  import SettingsForm from './SettingsForm.svelte';
  import GoToLine from './GoToLine.svelte';

  interface Props {
    forms: Forms;
    editor: () => Editor | null;
    settings: Settings;
    commands: Record<string, Command>;
  }
  const { forms, editor, settings, commands }: Props = $props();
  const close = () => forms.close();
</script>

{#if forms.current === 'goToLine'}
  <GoToLine view={editor()?.view} {close} />
{:else if forms.current === 'columnEditor'}
  <ColumnEditor view={editor()?.view} {close} />
{:else if forms.current === 'settings'}
  <SettingsForm {settings} {commands} {forms} {close} />
{/if}
