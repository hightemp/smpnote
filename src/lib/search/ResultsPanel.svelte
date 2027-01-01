<script lang="ts">
  import { t } from '../i18n/i18n.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { ResultLine, Results, Search } from './search.svelte';

  const { search, results }: { search: Search; results: Results } = $props();

  /** Splits a line into plain and matching pieces. */
  function pieces({ text, matches }: ResultLine): { text: string; match: boolean }[] {
    const result = [];
    let last = 0;
    for (const [from, to] of matches) {
      result.push({ text: text.slice(last, from), match: false });
      result.push({ text: text.slice(from, to), match: true });
      last = to;
    }
    return [...result, { text: text.slice(last), match: false }];
  }
</script>

<section aria-label={t('results.title')}>
  <header>
    <span>
      {t('results.summary', { query: results.query, count: results.total })}{results.complete
        ? ''
        : ` ${t('results.incomplete')}`}
    </span>
    <button
      type="button"
      class="close"
      aria-label={t('results.close')}
      onclick={() => (search.results = null)}
    >
      <Icon name="close" />
    </button>
  </header>
  <div class="list">
    {#each results.groups as { document, lines } (document.id)}
      <h3>{document.path ?? document.title}</h3>
      {#each lines as line (line.from)}
        <button type="button" class="line" onclick={() => search.goTo(document, line)}>
          <span class="number">
            {line.number}
          </span>{#each pieces(line) as piece, i (i)}{#if piece.match}<mark>
                {piece.text}
              </mark>{:else}{piece.text}{/if}{/each}
        </button>
      {/each}
    {/each}
  </div>
</section>

<style>
  section {
    display: flex;
    flex: none;
    flex-direction: column;
    height: 30%;
    min-height: 120px;
    border-top: 1px solid var(--border);
    background: var(--editor);
    color: var(--editor-text);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 8px;
    background: var(--chrome);
    color: var(--text);
  }

  .list {
    flex: 1;
    padding-bottom: 6px;
    overflow: auto;
  }

  h3 {
    margin: 6px 8px 2px;
    font-size: inherit;
  }

  .line {
    display: block;
    width: 100%;
    padding: 1px 8px;
    border: 0;
    background: none;
    color: inherit;
    font:
      13px/1.45 ui-monospace,
      Consolas,
      Menlo,
      monospace;
    text-align: left;
    white-space: pre;
  }

  .line:hover,
  .line:focus-visible {
    outline: none;
    background: var(--active-line);
  }

  .number {
    display: inline-block;
    min-width: 48px;
    padding-right: 12px;
    color: var(--line-number);
    text-align: right;
  }

  mark {
    border-radius: 2px;
    background: var(--match);
    color: inherit;
  }

  .close {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    color: inherit;
  }

  .close:hover {
    background: var(--hover);
  }
</style>
