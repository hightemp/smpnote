<script lang="ts">
  import { formatShortcut, type Command } from '../commands/command';
  import { checkShortcut } from '../commands/keys';
  import { t } from '../i18n/i18n.svelte';
  import type { Settings } from '../settings/settings.svelte';
  import { shortcut } from '../shortcuts';
  import Button from '../ui/Button.svelte';
  import type { Forms } from './forms.svelte';

  interface Props {
    settings: Settings;
    commands: Record<string, Command>;
    forms: Forms;
  }
  const { settings, commands, forms }: Props = $props();

  const keys = (command: Command) =>
    command.shortcut ? formatShortcut(command.shortcut) : t('shortcuts.none');

  let capturing = $state<string | null>(null);
  let problem = $state('');
  const editable = $derived(Object.entries(commands).filter(([, command]) => !command.fixed));

  // While a shortcut is being recorded, it must not run the command it belongs to.
  $effect(() => {
    forms.capturing = capturing !== null;
    return () => (forms.capturing = false);
  });

  function start(id: string) {
    capturing = id;
    problem = t('shortcuts.hint');
  }

  function assign(id: string, value: string | null) {
    settings.set('shortcuts', { ...settings.values.shortcuts, [id]: value });
    capturing = null;
    problem = '';
  }

  function onkeydown(event: KeyboardEvent, id: string) {
    if (capturing !== id) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      capturing = null;
      problem = '';
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') return assign(id, null);
    const pressed = shortcut(event);
    if (!pressed) return;
    const result = checkShortcut(commands, id, pressed);
    if (result.ok) assign(id, pressed);
    else if (result.taken) {
      problem = t('shortcuts.taken', {
        shortcut: formatShortcut(pressed),
        command: commands[result.taken]!.label(),
      });
    } else problem = t('shortcuts.needsModifier');
  }
</script>

<div class="head">
  <span role="status">{problem}</span>
  <Button onclick={() => settings.set('shortcuts', {})}>{t('shortcuts.reset')}</Button>
</div>
{#each editable as [id, command] (id)}
  <div class="row">
    <span>{command.label()}</span>
    <button
      type="button"
      class={{ capturing: capturing === id, custom: command.shortcut !== command.standard }}
      aria-label="{command.label()}: {keys(command)}"
      onclick={() => start(id)}
      onblur={() => capturing === id && (capturing = null)}
      onkeydown={(event) => onkeydown(event, id)}
    >
      {capturing === id ? t('shortcuts.press') : keys(command)}
    </button>
  </div>
{/each}

<style>
  .head,
  .row {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .head {
    position: sticky;
    top: -3px;
    min-height: 34px;
    padding-bottom: 6px;
    background: var(--surface);
  }

  button {
    min-width: 170px;
    padding: 3px 10px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--editor);
    color: var(--text-muted);
    font: inherit;
  }

  button:hover {
    background: var(--hover);
  }

  .custom {
    color: var(--text);
    font-weight: bold;
  }

  button:focus-visible,
  .capturing {
    border-color: var(--accent);
    outline: 1px solid var(--accent);
  }
</style>
