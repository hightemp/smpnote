<script lang="ts">
  import { untrack } from 'svelte';
  import type { App } from '../app';
  import { editorMenu } from '../menu/model';
  import { Editor } from './editor';

  const { app, pane }: { app: App; pane: 0 | 1 } = $props();
  const { commands, dialogs, forms, menus, settings, split, view, workspace } = untrack(() => app);

  function attachEditor(node: HTMLElement) {
    // Untracked as a whole: otherwise every edit would re-run this attachment and rebuild the view.
    const editor = untrack(() => new Editor(node, split.documentIn(pane)));
    $effect(() => editor.show(split.documentIn(pane)));
    $effect(() => {
      if (split.focused !== pane) return;
      void workspace.active;
      view.editor = editor;
      untrack(() => editor.claim());
      if (!dialogs.current && !forms.current) editor.focus();
    });
    $effect(() => {
      void [settings.values.fontSize, settings.values.fontFamily];
      editor.view.requestMeasure();
    });
    return () => {
      if (view.editor === editor) view.editor = null;
      editor.destroy();
    };
  }
</script>

<div
  class="editor"
  role="presentation"
  onfocusin={() => split.focus(pane)}
  oncontextmenu={(event) =>
    menus.openAt({ x: event.clientX, y: event.clientY }, editorMenu(commands))}
  {@attach attachEditor}
></div>

<style>
  .editor {
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
</style>
