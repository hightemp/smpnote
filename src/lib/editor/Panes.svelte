<script lang="ts">
  import { untrack } from 'svelte';
  import type { App } from '../app';
  import { t } from '../i18n/i18n.svelte';
  import EditorPane from './EditorPane.svelte';

  const { app }: { app: App } = $props();
  const { split } = untrack(() => app);

  let container: HTMLElement;
  const LIMITS = { min: 0.15, max: 0.85 };
  /** Share of the first pane. */
  let share = $state(0.5);
  let dragging = $state(false);

  function resize(event: PointerEvent) {
    if (!dragging) return;
    const { left, top, width, height } = container.getBoundingClientRect();
    const position =
      split.direction === 'row' ? (event.clientX - left) / width : (event.clientY - top) / height;
    setShare(position);
  }

  function setShare(value: number) {
    share = Math.min(LIMITS.max, Math.max(LIMITS.min, value));
  }

  function onkeydown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    setShare(share + step * 0.05);
    event.preventDefault();
  }
</script>

<div class={['panes', split.direction]} style:--share={share} bind:this={container}>
  {#each split.panes as pane (pane)}
    {#if pane === 1}
      <!-- A movable separator is a control, unlike a plain one. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div
        class="divider"
        role="separator"
        tabindex="0"
        aria-label={t('view.divider')}
        aria-orientation={split.direction === 'row' ? 'vertical' : 'horizontal'}
        aria-valuemin={LIMITS.min * 100}
        aria-valuemax={LIMITS.max * 100}
        aria-valuenow={Math.round(share * 100)}
        {onkeydown}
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

  .divider:hover,
  .divider:focus-visible {
    outline: none;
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
