<script lang="ts">
  import { untrack } from 'svelte';
  import type { App } from '../app';
  import EditorPane from './EditorPane.svelte';

  const { app }: { app: App } = $props();
  const { split } = untrack(() => app);

  let container: HTMLElement;
  /** Share of the first pane. */
  let share = $state(0.5);
  let dragging = $state(false);

  function resize(event: PointerEvent) {
    if (!dragging) return;
    const { left, top, width, height } = container.getBoundingClientRect();
    const position =
      split.direction === 'row' ? (event.clientX - left) / width : (event.clientY - top) / height;
    share = Math.min(0.85, Math.max(0.15, position));
  }
</script>

<div class={['panes', split.direction]} style:--share={share} bind:this={container}>
  {#each split.panes as pane (pane)}
    {#if pane === 1}
      <div
        class="divider"
        role="presentation"
        onpointerdown={(event) => {
          dragging = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onpointermove={resize}
        onpointerup={() => (dragging = false)}
        onpointercancel={() => (dragging = false)}
        ondblclick={() => (share = 0.5)}
      ></div>
    {/if}
    <section class={{ active: split.direction !== null && split.focused === pane }}>
      {#if split.direction}<h2>{split.documentIn(pane).title}</h2>{/if}
      <EditorPane {app} {pane} />
    </section>
  {/each}
</div>

<style>
  .panes {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .column {
    flex-direction: column;
  }

  section {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .row > section:first-child,
  .column > section:first-child {
    flex-grow: calc(var(--share) / (1 - var(--share)));
  }

  h2 {
    margin: 0;
    padding: 3px 12px;
    overflow: hidden;
    border-bottom: 1px solid var(--border);
    background: var(--chrome);
    color: var(--text-muted);
    font-size: 12px;
    font-weight: normal;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .active h2 {
    color: var(--text);
    box-shadow: inset 0 -2px var(--accent);
  }

  .divider {
    flex: none;
    background: var(--border);
  }

  .divider:hover {
    background: var(--accent);
  }

  .row > .divider {
    width: 5px;
    cursor: col-resize;
  }

  .column > .divider {
    height: 5px;
    cursor: row-resize;
  }
</style>
