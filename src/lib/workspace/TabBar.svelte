<script lang="ts">
  import type { Workspace } from './workspace.svelte';

  const { workspace }: { workspace: Workspace } = $props();
</script>

<div class="bar">
  <div class="tabs" role="tablist" aria-label="Open documents">
    {#each workspace.documents as document (document.id)}
      <div class={['item', { active: document === workspace.active }]} role="presentation">
        <button
          type="button"
          class="tab"
          role="tab"
          aria-selected={document === workspace.active}
          onclick={() => workspace.activate(document)}
        >
          {document.title}{#if document.dirty}<span class="dirty" role="img" aria-label="unsaved"
            ></span>{/if}
        </button>
        <button
          type="button"
          class="icon"
          aria-label="Close {document.title}"
          onclick={() => workspace.close(document)}
        >
          ×
        </button>
      </div>
    {/each}
  </div>
  <button type="button" class="icon" aria-label="New tab" onclick={() => workspace.create()}>
    +
  </button>
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    background: #e8e8e8;
  }

  .tabs {
    display: flex;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .item {
    display: flex;
    flex: none;
    align-items: center;
    padding-right: 4px;
    border-right: 1px solid #d0d0d0;
  }

  .item.active {
    background: #fff;
  }

  button {
    border: 0;
    background: none;
    font: inherit;
  }

  button:focus-visible {
    outline: 2px solid #2f6fed;
    outline-offset: -2px;
  }

  .tab {
    padding: 8px 6px 8px 12px;
    white-space: pre;
  }

  .dirty {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-left: 6px;
    border-radius: 50%;
    background: #d9534f;
  }

  .icon {
    flex: none;
    width: 24px;
    height: 24px;
    border-radius: 4px;
  }

  .icon:hover {
    background: rgb(0 0 0 / 10%);
  }
</style>
