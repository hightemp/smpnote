<script lang="ts">
  import { t } from '../i18n/i18n.svelte';
  import type { Menus, Submenu } from './menus.svelte';

  const { menus, bar }: { menus: Menus; bar: Submenu[] } = $props();

  const titles: HTMLElement[] = $state([]);
  const openIndex = $derived(bar.findIndex((menu) => menu === menus.current?.owner));

  function describe(index: number) {
    const { left, bottom } = titles[index]!.getBoundingClientRect();
    return {
      entries: bar[index]!.entries,
      owner: bar[index],
      position: { x: left, y: bottom },
      onSide: (step: 1 | -1) => menus.open(describe((index + step + bar.length) % bar.length)),
    };
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'F10' || event.shiftKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    menus.open(describe(0));
  }
</script>

<svelte:window {onkeydown} />

<div role="menubar" aria-label={t('menu.main')} data-menu-opener>
  {#each bar as menu, index (index)}
    <button
      type="button"
      role="menuitem"
      tabindex="-1"
      aria-haspopup="menu"
      aria-expanded={index === openIndex}
      bind:this={titles[index]}
      onpointerdown={(event) => {
        event.preventDefault();
        menus.toggle(describe(index));
      }}
      onpointerenter={() => openIndex >= 0 && openIndex !== index && menus.open(describe(index))}
    >
      {menu.label()}
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    align-items: center;
    padding: 0 4px;
  }

  button {
    padding: 5px 9px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
  }

  button:hover,
  button[aria-expanded='true'] {
    background: var(--hover);
  }
</style>
