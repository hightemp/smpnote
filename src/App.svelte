<script lang="ts">
  import { createEditor } from './lib/editor/editor';

  function editor(node: HTMLElement) {
    const view = createEditor(node);
    view.focus();
    return () => view.destroy();
  }
</script>

<main {@attach editor}></main>

<style>
  main {
    height: 100%;
  }

  main :global(.cm-editor) {
    height: 100%;
  }
</style>
