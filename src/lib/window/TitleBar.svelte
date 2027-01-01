<script lang="ts">
  import { t } from '../i18n/i18n.svelte';
  import MenuBar from '../menu/MenuBar.svelte';
  import type { Menus, Submenu } from '../menu/menus.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { IconName } from '../ui/icons';
  import { tooltip } from '../ui/tooltip';
  import type { WindowFrame } from './frame.svelte';

  interface Props {
    frame: WindowFrame;
    menus: Menus;
    /** Absent on macOS, where the menu is at the top of the screen. */
    bar: Submenu[] | null;
    title: string;
    /** False when the system draws the title and the buttons. */
    custom: boolean;
  }
  const { frame, menus, bar, title, custom }: Props = $props();

  interface FrameButton {
    icon: IconName;
    label: string;
    run(): void;
  }
  const buttons: FrameButton[] = $derived([
    { icon: 'minimize', label: t('window.minimize'), run: () => frame.minimize() },
    frame.maximized
      ? { icon: 'restore', label: t('window.restore'), run: () => frame.toggleMaximize() }
      : { icon: 'maximize', label: t('window.maximize'), run: () => frame.toggleMaximize() },
    { icon: 'close', label: t('window.close'), run: () => frame.close() },
  ]);
</script>

{#if bar || custom}
  <header class={{ inactive: !frame.focused }} data-tauri-drag-region={custom || undefined}>
    {#if bar}<MenuBar {menus} {bar} />{/if}
    {#if custom}
      <div class="title" data-tauri-drag-region>{title}</div>
      <div class="buttons">
        {#each buttons as { icon, label, run } (icon)}
          <button
            type="button"
            class={icon}
            tabindex="-1"
            aria-label={label}
            onclick={run}
            {@attach tooltip(() => label)}
          >
            <Icon name={icon} />
          </button>
        {/each}
      </div>
    {/if}
  </header>
{/if}

<style>
  header {
    display: flex;
    flex: none;
    align-items: stretch;
    height: 32px;
    background: var(--chrome);
  }

  .inactive {
    color: var(--text-muted);
  }

  .title {
    flex: 1;
    align-self: center;
    min-width: 0;
    overflow: hidden;
    line-height: 32px;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .buttons {
    display: flex;
    flex: none;
  }

  button {
    width: 46px;
    border: 0;
    background: none;
    color: inherit;
  }

  button:hover {
    background: var(--hover);
  }

  button:active {
    background: var(--pressed);
  }

  .close:hover,
  .close:active {
    background: var(--danger);
    color: #ffffff;
  }
</style>
