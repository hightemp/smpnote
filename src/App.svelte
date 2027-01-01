<script lang="ts">
  import { untrack } from 'svelte';
  import DialogHost from './lib/dialog/DialogHost.svelte';
  import { Dialogs } from './lib/dialog/dialogs.svelte';
  import { Editor } from './lib/editor/editor';
  import { shortcut } from './lib/shortcuts';
  import { createServices } from './lib/workspace/services';
  import TabBar from './lib/workspace/TabBar.svelte';
  import { Workspace } from './lib/workspace/workspace.svelte';

  const dialogs = new Dialogs();
  const workspace = new Workspace(createServices(dialogs));

  const actions: Record<string, () => unknown> = {
    'Mod+N': () => workspace.create(),
    'Mod+O': () => workspace.openPicked(),
    'Mod+S': () => workspace.save(workspace.active),
    'Mod+Alt+S': () => workspace.saveAs(workspace.active),
    'Mod+Shift+S': () => workspace.saveAll(),
    'Mod+W': () => workspace.close(workspace.active),
    'Ctrl+Tab': () => workspace.cycle(1),
    'Ctrl+Shift+Tab': () => workspace.cycle(-1),
  };

  function onkeydown(event: KeyboardEvent) {
    const action = actions[shortcut(event) ?? ''];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (!dialogs.current) action();
  }

  function attachEditor(node: HTMLElement) {
    // Untracked as a whole: otherwise every edit would re-run this attachment and rebuild the view.
    const editor = untrack(() => new Editor(node, workspace.active));
    $effect(() => editor.show(workspace.active));
    $effect(() => {
      if (workspace.active && !dialogs.current) editor.focus();
    });
    return () => editor.destroy();
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

<TabBar {workspace} />
<main {@attach attachEditor}></main>
<DialogHost {dialogs} />

<style>
  main {
    flex: 1;
    min-height: 0;
  }

  main :global(.cm-editor) {
    height: 100%;
    outline: none;
  }
</style>
