<script lang="ts">
  import type { Eol } from '../files';
  import { t } from '../i18n/i18n.svelte';
  import { syntaxMenu } from '../menu/model';
  import type { MenuEntry, Menus } from '../menu/menus.svelte';
  import { tooltip } from '../ui/tooltip';
  import type { Workspace } from '../workspace/workspace.svelte';
  import { countCharacters, cursorPosition } from './position';

  const { workspace, menus }: { workspace: Workspace; menus: Menus } = $props();

  const active = $derived(workspace.active);
  const position = $derived(cursorPosition(active.state));
  const selected = $derived(countCharacters(active.state));

  const syntax = $derived(active.languageName ?? t('syntax.normal'));

  const eols: Eol[] = ['lf', 'crlf', 'cr'];
  const encodings = [
    { encoding: 'UTF-8', bom: false },
    { encoding: 'UTF-8', bom: true },
    { encoding: 'UTF-16LE', bom: true },
    { encoding: 'UTF-16BE', bom: true },
    { encoding: 'windows-1251', bom: false },
    { encoding: 'KOI8-R', bom: false },
    { encoding: 'IBM866', bom: false },
    { encoding: 'windows-1252', bom: false },
  ];
  const encodingName = ({ encoding, bom }: { encoding: string; bom: boolean }) =>
    bom ? t('encoding.withBom', { name: encoding }) : encoding;

  const eolMenu = (): MenuEntry[] =>
    eols.map((eol) => ({
      label: () => t(`eol.${eol}`),
      enabled: () => !active.readOnly,
      checked: () => active.format.eol === eol,
      run: () => (active.format = { ...active.format, eol }),
    }));
  const encodingMenu = (): MenuEntry[] => [
    ...encodings.map((choice) => ({
      label: () => encodingName(choice),
      enabled: () => !active.readOnly,
      checked: () => active.format.encoding === choice.encoding && active.format.bom === choice.bom,
      run: () => (active.format = { ...active.format, ...choice }),
    })),
    'separator',
    {
      label: () => t('encoding.reopen'),
      entries: [...new Set(encodings.map(({ encoding }) => encoding))].map((encoding) => ({
        label: () => encoding,
        enabled: () => active.path !== null,
        run: () => workspace.reopen(active, encoding),
      })),
    },
  ];

  function toggle(event: MouseEvent, owner: string, entries: MenuEntry[]) {
    const { left, top } = (event.currentTarget as Element).getBoundingClientRect();
    menus.toggle({ owner, entries, position: { x: left, y: top }, above: true });
  }
</script>

<footer aria-label={t('status.bar')}>
  <span>{t('status.position', position)}</span>
  {#if selected > 0}
    <span>{t('status.selected', { count: selected })}</span>
  {/if}
  <span class="space"></span>
  {#if active.readOnly}
    <span>{t('status.readOnly')}</span>
  {/if}
  <span>{t('status.lines', { count: active.state.doc.lines })}</span>
  <button
    type="button"
    data-menu-opener
    aria-label={t('status.syntax', { name: syntax })}
    onclick={(event) => toggle(event, 'syntax', syntaxMenu(workspace))}
  >
    {syntax}
  </button>
  {#if active.mixedEol}
    <span class="warning" {@attach tooltip(() => t('status.mixedEol'))}>⚠</span>
  {/if}
  <button
    type="button"
    data-menu-opener
    aria-label={t('status.eol', { name: active.format.eol.toUpperCase() })}
    onclick={(event) => toggle(event, 'eol', eolMenu())}
  >
    {active.format.eol.toUpperCase()}
  </button>
  <button
    type="button"
    data-menu-opener
    aria-label={t('status.encoding', { name: encodingName(active.format) })}
    onclick={(event) => toggle(event, 'encoding', encodingMenu())}
  >
    {encodingName(active.format)}
  </button>
</footer>

<style>
  footer {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: stretch;
    height: 24px;
    padding: 0 6px;
    border-top: 1px solid var(--border);
    background: var(--chrome);
    color: var(--text-muted);
    font-size: 12px;
    white-space: nowrap;
  }

  span {
    align-self: center;
    padding: 0 8px;
  }

  .warning {
    padding: 0 4px;
    color: var(--dirty);
  }

  .space {
    flex: 1;
  }

  button {
    padding: 0 8px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
  }

  button:hover {
    background: var(--hover);
    color: var(--text);
  }
</style>
