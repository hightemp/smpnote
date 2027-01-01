<script lang="ts">
  import { untrack } from 'svelte';
  import { on } from 'svelte/events';
  import type { App } from './lib/app';
  import { createKeyHandler } from './lib/commands/keys';
  import DialogHost from './lib/dialog/DialogHost.svelte';
  import { configureDocuments } from './lib/editor/configure.svelte';
  import { Editor } from './lib/editor/editor';
  import FormHost from './lib/forms/FormHost.svelte';
  import MenuHost from './lib/menu/MenuHost.svelte';
  import { editorMenu, mainMenu, tabMenu } from './lib/menu/model';
  import { t } from './lib/i18n/i18n.svelte';
  import { isMac } from './lib/platform';
  import ResultsPanel from './lib/search/ResultsPanel.svelte';
  import SearchPanel from './lib/search/SearchPanel.svelte';
  import StatusBar from './lib/status/StatusBar.svelte';
  import { dropTarget } from './lib/window/drop.svelte';
  import TitleBar from './lib/window/TitleBar.svelte';
  import TabBar from './lib/workspace/TabBar.svelte';

  const { app }: { app: App } = $props();
  const { commands, dialogs, forms, frame, menus, search, settings, view, workspace } = untrack(
    () => app,
  );

  const STANDARD_FONT = 'ui-monospace, Consolas, Menlo, monospace';

  const bar = untrack(() => mainMenu(app));
  const modalOpen = () => dialogs.current !== null || forms.current !== null;

  // On macOS the system menu handles the shortcuts of its items.
  const keys = isMac
    ? { next: commands['tabs.next'], previous: commands['tabs.previous'] }
    : commands;
  const handleKey = createKeyHandler(keys, modalOpen);
  const onkeydown = (event: KeyboardEvent) => {
    if (!forms.capturing) handleKey(event);
  };

  configureDocuments(workspace, settings);
  $effect(() => {
    // Must not depend on the editor state, which highlighting itself changes.
    void [workspace.active, search.open && search.found];
    untrack(() => search.highlight());
  });

  function closeSearch() {
    search.open = false;
    view.editor?.focus();
  }

  function zoomWithWheel(event: WheelEvent) {
    if (!event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    commands[event.deltaY < 0 ? 'view.zoomIn' : 'view.zoomOut'].run();
  }

  $effect(() => {
    const size = `${settings.values.fontSize}px`;
    const { style } = document.documentElement;
    style.setProperty('--editor-font-size', size);
    const chosen = settings.values.fontFamily.trim();
    style.setProperty('--editor-font', chosen ? `${chosen}, ${STANDARD_FONT}` : STANDARD_FONT);
    view.editor?.view.requestMeasure();
  });

  function attachEditor(node: HTMLElement) {
    // Untracked as a whole: otherwise every edit would re-run this attachment and rebuild the view.
    const editor = untrack(() => new Editor(node, workspace.active));
    view.editor = editor;
    $effect(() => editor.show(workspace.active));
    $effect(() => {
      if (workspace.active && !modalOpen()) editor.focus();
    });
    return () => {
      view.editor = null;
      editor.destroy();
    };
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

<div class={['window', { framed: !settings.values.systemTitleBar && !frame.maximized }]}>
  <TitleBar
    {frame}
    {menus}
    bar={isMac ? null : bar}
    title={workspace.active.title}
    custom={!settings.values.systemTitleBar}
  />
  <TabBar {workspace} {menus} tabMenu={tabMenu(commands)} />
  <main
    oncontextmenu={(event) =>
      menus.openAt({ x: event.clientX, y: event.clientY }, editorMenu(commands))}
    {@attach attachEditor}
    {@attach (node) => on(node, 'wheel', zoomWithWheel, { passive: false })}
  ></main>
  {#if search.results}
    <ResultsPanel {search} results={search.results} />
  {/if}
  {#if search.open}
    <SearchPanel {search} close={closeSearch} />
  {/if}
  <StatusBar {workspace} {menus} />
</div>
<MenuHost {menus} />
<FormHost {forms} {settings} {commands} editor={() => view.editor} />
<DialogHost {dialogs} />
{#if dropTarget.active}
  <div class="drop">{t('drop.hint')}</div>
{/if}

<style>
  .window {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
  }

  /* Undecorated windows have no edge of their own on Linux. */
  :global(:root[data-platform='linux']) .framed {
    border: 1px solid var(--border);
  }

  .drop {
    position: fixed;
    inset: 0;
    z-index: 300;
    display: grid;
    place-content: center;
    border: 3px dashed var(--accent);
    background: var(--overlay);
    color: #ffffff;
    font-size: 20px;
    pointer-events: none;
  }

  main {
    flex: 1;
    min-height: 0;
  }
</style>
