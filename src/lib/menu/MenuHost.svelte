<script lang="ts">
  import MenuPopup from './MenuPopup.svelte';
  import type { Menus } from './menus.svelte';

  const { menus }: { menus: Menus } = $props();

  function closeOutside(event: PointerEvent) {
    // Openers decide themselves whether a second press closes their menu.
    if (!(event.target as Element).closest?.('[role="menu"], [data-menu-opener]')) menus.close();
  }

  function place({ width, height }: { width: number; height: number }) {
    const { position, above } = menus.current!;
    const y = above ? position.y - height : position.y;
    return {
      x: Math.min(position.x, window.innerWidth - width),
      y: Math.min(y, window.innerHeight - height),
    };
  }
</script>

<svelte:window onpointerdowncapture={closeOutside} onblur={() => menus.close()} />

{#if menus.current}
  {#key menus.current}
    <MenuPopup
      entries={menus.current.entries}
      {place}
      onrun={(run) => {
        menus.close();
        run();
      }}
      onclose={() => menus.close()}
      onside={(step) => menus.current?.onSide?.(step)}
    />
  {/key}
{/if}
