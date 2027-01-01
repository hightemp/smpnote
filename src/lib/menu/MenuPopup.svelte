<script lang="ts">
  import { formatShortcut } from '../commands/command';
  import MenuPopup from './MenuPopup.svelte';
  import { isSubmenu, type MenuEntry, type Point } from './menus.svelte';

  interface Props {
    entries: MenuEntry[];
    /** Places the menu, given its size. */
    place(size: { width: number; height: number }): Point;
    label?: string;
    /** Whether the first item takes the focus at once. */
    focusFirst?: boolean;
    onrun(run: () => unknown): void;
    /** Closes this level. */
    onclose(): void;
    onside(step: 1 | -1): void;
  }
  const { entries, place, label, focusFirst = true, onrun, onclose, onside }: Props = $props();

  let open = $state<{ index: number; byKeyboard: boolean } | null>(null);
  let items = $state<(HTMLElement | undefined)[]>([]);

  const enabled = (entry: MenuEntry) =>
    entry !== 'separator' && (isSubmenu(entry) || (entry.enabled?.() ?? true));
  const rows = $derived(
    entries.map((entry) => {
      if (entry === 'separator') return null;
      const command = isSubmenu(entry) ? undefined : entry;
      return {
        label: entry.label(),
        submenu: isSubmenu(entry),
        enabled: enabled(entry),
        checked: command?.checked?.(),
        shortcut: command?.shortcut && formatShortcut(command.shortcut),
      };
    }),
  );
  const submenu = $derived.by(() => {
    const entry = open && entries[open.index];
    return entry && isSubmenu(entry) ? entry : null;
  });

  const focus = (index: number) => items[index]?.focus();

  function position(node: HTMLElement) {
    const { x, y } = place(node.getBoundingClientRect());
    node.style.left = `${Math.max(0, x)}px`;
    node.style.top = `${Math.max(0, y)}px`;
    if (focusFirst) focus(entries.findIndex(enabled));
  }

  function placeSubmenu(index: number) {
    return ({ width, height }: { width: number; height: number }) => {
      const item = items[index]!.getBoundingClientRect();
      const x = item.right + width > window.innerWidth ? item.left - width : item.right;
      return { x, y: Math.min(item.top - 5, window.innerHeight - height) };
    };
  }

  function activate(index: number, byKeyboard: boolean) {
    const entry = entries[index]!;
    if (entry === 'separator' || !enabled(entry)) return;
    if (isSubmenu(entry)) open = { index, byKeyboard };
    else onrun(() => entry.run());
  }

  function hover(index: number) {
    focus(index);
    const entry = entries[index]!;
    open = isSubmenu(entry) ? { index, byKeyboard: false } : null;
  }

  /** Moves to the next enabled item, wrapping around. */
  function step(from: number, direction: 1 | -1, matches = enabled) {
    for (let i = 1; i <= entries.length; i++) {
      const index = (from + direction * i + entries.length * 2) % entries.length;
      if (enabled(entries[index]!) && matches(entries[index]!)) return focus(index);
    }
  }

  function onkeydown(event: KeyboardEvent) {
    const index = items.indexOf(document.activeElement as HTMLElement);
    const entry = entries[index];
    const startsWith = (candidate: MenuEntry) =>
      candidate !== 'separator' &&
      candidate.label().toLowerCase().startsWith(event.key.toLowerCase());
    if (event.key === 'ArrowDown') step(index, 1);
    else if (event.key === 'ArrowUp') step(index < 0 ? 0 : index, -1);
    else if (event.key === 'Home') step(-1, 1);
    else if (event.key === 'End') step(0, -1);
    else if (event.key === 'Enter' || event.key === ' ') {
      if (index >= 0) activate(index, true);
    } else if (event.key === 'ArrowRight') {
      if (entry && isSubmenu(entry)) activate(index, true);
      else onside(1);
    } else if (event.key === 'ArrowLeft') onside(-1);
    else if (event.key === 'Escape') onclose();
    else if (event.key === 'Tab') onclose();
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) step(index, 1, startsWith);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function closeSubmenu() {
    const index = open?.index ?? 0;
    open = null;
    focus(index);
  }
</script>

<div class="menu" role="menu" aria-label={label} tabindex="-1" {onkeydown} {@attach position}>
  {#each rows as row, index (index)}
    {#if row === null}
      <div class="separator" role="separator"></div>
    {:else}
      <div
        class="item"
        role={row.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        tabindex="-1"
        aria-checked={row.checked}
        aria-disabled={!row.enabled}
        aria-haspopup={row.submenu ? 'menu' : undefined}
        aria-expanded={row.submenu ? open?.index === index : undefined}
        bind:this={items[index]}
        onpointerenter={() => hover(index)}
        onclick={() => activate(index, false)}
      >
        <span class="label">{row.label}</span>
        {#if row.shortcut}
          <span class="shortcut">{row.shortcut}</span>
        {/if}
      </div>
    {/if}
  {/each}
</div>
{#if open && submenu}
  {#key open.index}
    <MenuPopup
      entries={submenu.entries}
      label={submenu.label()}
      place={placeSubmenu(open.index)}
      focusFirst={open.byKeyboard}
      {onrun}
      onclose={closeSubmenu}
      onside={(direction) => (direction < 0 ? closeSubmenu() : onside(1))}
    />
  {/key}
{/if}

<style>
  .menu {
    position: fixed;
    z-index: 100;
    box-sizing: border-box;
    min-width: 200px;
    max-height: 100vh;
    padding: 4px;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: 6px;
    outline: none;
    background: var(--menu);
    box-shadow: 0 6px 20px var(--shadow);
  }

  .item {
    display: flex;
    align-items: center;
    padding: 5px 10px 5px 4px;
    border-radius: 4px;
    outline: none;
    white-space: nowrap;
  }

  .item:focus,
  .item[aria-expanded='true'] {
    background: var(--hover);
  }

  .item[aria-disabled='true'] {
    opacity: 0.45;
  }

  .item::before {
    width: 20px;
    content: '';
    text-align: center;
  }

  .item[aria-checked='true']::before {
    content: '✓';
  }

  .label {
    flex: 1;
  }

  .shortcut {
    padding-left: 32px;
    color: var(--text-muted);
  }

  .item[aria-haspopup]::after {
    padding-left: 32px;
    content: '›';
  }

  .separator {
    height: 1px;
    margin: 4px 8px;
    background: var(--border);
  }
</style>
