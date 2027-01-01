<script lang="ts">
  import { t } from '../i18n/i18n.svelte';
  import type { MenuEntry, Menus } from '../menu/menus.svelte';
  import Icon from '../ui/Icon.svelte';
  import { tooltip } from '../ui/tooltip';
  import type { Document } from './document.svelte';
  import { dropIndex, type Span } from './tab-drag';
  import type { Workspace } from './workspace.svelte';

  interface Props {
    workspace: Workspace;
    menus: Menus;
    /** Context menu for the active tab. */
    tabMenu: MenuEntry[];
  }
  const { workspace, menus, tabMenu }: Props = $props();

  const DRAG_THRESHOLD = 5;
  let strip: HTMLElement;
  let overflowing = $state(false);
  let drag = $state.raw<{
    document: Document;
    from: number;
    to: number;
    startX: number;
    offset: number;
    spans: Span[];
  } | null>(null);

  function startDrag(event: PointerEvent, document: Document) {
    if (event.button !== 0) return;
    const spans = [...strip.children].map((tab) => {
      const { left, width } = tab.getBoundingClientRect();
      return { left, width };
    });
    const from = workspace.documents.indexOf(document);
    drag = { document, from, to: from, startX: event.clientX, offset: 0, spans };
  }

  function moveDrag(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!drag) return;
    const offset = event.clientX - drag.startX;
    if (drag.offset === 0) {
      if (Math.abs(offset) < DRAG_THRESHOLD) return;
      // Captured only now: a plain click must still reach the button.
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const to = dropIndex(drag.spans, drag.from, drag.spans[drag.from]!.left + offset);
    drag = { ...drag, offset, to };
  }

  function endDrag() {
    if (drag && drag.to !== drag.from) workspace.move(drag.document, drag.to);
    drag = null;
  }

  /** While dragging, tabs move only visually; the order changes when the tab is dropped. */
  function shift(index: number): string | undefined {
    if (!drag || drag.offset === 0) return undefined;
    const { from, to, offset, spans } = drag;
    let x = 0;
    if (index === from) x = offset;
    else if (index > from && index <= to) x = -spans[from]!.width;
    else if (index < from && index >= to) x = spans[from]!.width;
    return `translateX(${x}px)`;
  }

  function onkeydown(event: KeyboardEvent) {
    const step = ({ ArrowRight: 1, ArrowLeft: -1 } as const)[event.key];
    // The close buttons are for the mouse only, as a list of tabs may contain nothing but tabs.
    if (event.key === 'Delete') void workspace.close(workspace.active);
    else if (step) workspace.cycle(step);
    else return;
    event.preventDefault();
  }

  function openTabMenu(event: MouseEvent, document: Document) {
    event.preventDefault();
    workspace.activate(document);
    menus.openAt({ x: event.clientX, y: event.clientY }, tabMenu);
  }

  function openList(event: MouseEvent) {
    const { right, bottom } = (event.currentTarget as Element).getBoundingClientRect();
    const entries = workspace.documents.map((document) => ({
      label: () => document.title,
      checked: () => document === workspace.active,
      run: () => workspace.activate(document),
    }));
    menus.toggle({ owner: 'tabs', entries, position: { x: right - 200, y: bottom } });
  }

  function observeOverflow(node: HTMLElement) {
    const update = () => (overflowing = node.scrollWidth > node.clientWidth + 1);
    const observer = new ResizeObserver(update);
    observer.observe(node);
    $effect(() => {
      for (const { title, dirty } of workspace.documents) void [title, dirty];
      update();
    });
    $effect(() => {
      const index = workspace.documents.indexOf(workspace.active);
      node.children[index]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
    return () => observer.disconnect();
  }
</script>

<div class="bar">
  <div
    class="tabs"
    role="tablist"
    tabindex="-1"
    aria-label={t('app.documents')}
    bind:this={strip}
    {onkeydown}
    onwheel={(event) => (strip.scrollLeft += event.deltaY || event.deltaX)}
    {@attach observeOverflow}
  >
    {#each workspace.documents as document, index (document.id)}
      <div
        class={['item', { active: document === workspace.active, dragged: drag?.from === index }]}
        role="presentation"
        style:transform={shift(index)}
        onpointerdown={(event) => startDrag(event, document)}
        onpointermove={moveDrag}
        onpointerup={endDrag}
        onpointercancel={() => (drag = null)}
        onmousedown={(event) => event.button === 1 && event.preventDefault()}
        onauxclick={(event) => event.button === 1 && workspace.close(document)}
        oncontextmenu={(event) => openTabMenu(event, document)}
        {@attach tooltip(() => document.path ?? document.title)}
      >
        <button
          type="button"
          class="tab"
          role="tab"
          aria-selected={document === workspace.active}
          tabindex={document === workspace.active ? 0 : -1}
          onclick={() => workspace.activate(document)}
        >
          {document.title}{#if document.dirty}<span
              class="dirty"
              role="img"
              aria-label={t('tab.unsaved')}
            ></span>{/if}
        </button>
        {#if document.pinned}
          <span class="pin" aria-hidden="true"><Icon name="pin" /></span>
        {:else}
          <button
            type="button"
            class="icon"
            tabindex="-1"
            aria-hidden="true"
            aria-label={t('tab.close', { title: document.title })}
            onclick={() => workspace.close(document)}
          >
            <Icon name="close" />
          </button>
        {/if}
      </div>
    {/each}
  </div>
  <button
    type="button"
    class="icon"
    tabindex="-1"
    aria-label={t('tab.new')}
    onclick={() => workspace.create()}
    {@attach tooltip(() => t('tab.new'))}
  >
    <Icon name="plus" />
  </button>
  <div class="space" role="presentation" ondblclick={() => workspace.create()}></div>
  {#if overflowing}
    <button
      type="button"
      class="icon"
      tabindex="-1"
      data-menu-opener
      aria-label={t('tab.list')}
      onclick={openList}
      {@attach tooltip(() => t('tab.list'))}
    >
      <Icon name="down" />
    </button>
  {/if}
</div>

<style>
  .bar {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
    height: 32px;
    padding-right: 4px;
    border-bottom: 1px solid var(--border);
    background: var(--chrome);
  }

  .tabs {
    display: flex;
    height: 100%;
    overflow: auto hidden;
    outline: none;
    scrollbar-width: none;
  }

  .tabs::-webkit-scrollbar {
    display: none;
  }

  .item {
    display: flex;
    flex: none;
    align-items: center;
    padding-right: 4px;
    border-right: 1px solid var(--border);
    color: var(--text-muted);
  }

  .item:hover {
    background: var(--hover);
  }

  .item.active {
    background: var(--tab-active);
    box-shadow: inset 0 2px var(--accent);
    color: var(--text);
  }

  .item.dragged {
    z-index: 1;
  }

  .space {
    flex: 1;
    align-self: stretch;
  }

  button {
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }

  .tab {
    max-width: 240px;
    height: 100%;
    padding: 0 6px 0 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: pre;
  }

  .dirty {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-left: 6px;
    border-radius: 50%;
    background: var(--dirty);
  }

  .pin {
    width: 22px;
    color: var(--accent);
  }

  .icon {
    flex: none;
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: 4px;
  }

  .icon:hover {
    background: var(--pressed);
  }
</style>
