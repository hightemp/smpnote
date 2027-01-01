<script lang="ts">
  import { untrack } from 'svelte';
  import type { Command } from '../commands/command';
  import { isLinux } from '../platform';
  import { languages, t } from '../i18n/i18n.svelte';
  import { FONT_SIZE, GRAPHICS, TAB_SIZES, type Settings } from '../settings/settings.svelte';
  import { themeChoices } from '../theme/theme';
  import Checkbox from '../ui/Checkbox.svelte';
  import Choice from '../ui/Choice.svelte';
  import TextField from '../ui/TextField.svelte';
  import FormDialog from './FormDialog.svelte';
  import type { Forms } from './forms.svelte';
  import ShortcutList from './ShortcutList.svelte';

  interface Props {
    settings: Settings;
    commands: Record<string, Command>;
    forms: Forms;
    close(): void;
  }
  const { settings, commands, forms, close }: Props = $props();

  let page = $state<'general' | 'shortcuts'>('general');
  const values = $derived(settings.values);

  const switches = [
    'restoreSession',
    'autoReload',
    'systemTitleBar',
    'wrap',
    'invisibles',
    'minimap',
    'indentWithTabs',
  ] as const;

  let fontSize = $state(untrack(() => String(settings.values.fontSize)));
  const validSize = $derived(
    /^\d+$/.test(fontSize) &&
      Number(fontSize) >= FONT_SIZE.min &&
      Number(fontSize) <= FONT_SIZE.max,
  );
</script>

<FormDialog title={t('settings.title')} action={t('settings.done')} onsubmit={close} {close} single>
  <Choice
    label={t('settings.page')}
    bind:value={page}
    options={[
      { value: 'general', label: t('settings.general') },
      { value: 'shortcuts', label: t('settings.shortcuts') },
    ]}
  />
  <div class="page">
    {#if page === 'general'}
      <div class="grid">
        <span>{t('menu.theme')}</span>
        <Choice
          label={t('menu.theme')}
          bind:value={() => values.theme, (theme) => settings.set('theme', theme)}
          options={themeChoices.map((value) => ({ value, label: t(`theme.${value}`) }))}
        />
        <span>{t('menu.language')}</span>
        <Choice
          label={t('menu.language')}
          bind:value={() => values.language, (language) => settings.set('language', language)}
          options={[
            { value: 'system', label: t('language.system') },
            ...languages.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
        <span>{t('settings.fontFamily')}</span>
        <TextField
          label={t('settings.fontStandard')}
          bind:value={() => values.fontFamily, (family) => settings.set('fontFamily', family)}
        />
        <span>{t('settings.fontSize')}</span>
        <TextField
          label={t('settings.fontSize')}
          inputmode="numeric"
          invalid={!validSize}
          bind:value={
            () => fontSize,
            (size) => {
              fontSize = size;
              if (validSize) settings.set('fontSize', Number(size));
            }
          }
        />
        <span>{t('settings.tabSize')}</span>
        <Choice
          label={t('settings.tabSize')}
          bind:value={() => String(values.tabSize), (size) => settings.set('tabSize', Number(size))}
          options={TAB_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
        />
        {#if isLinux}
          <span>{t('settings.graphics')}</span>
          <div>
            <Choice
              label={t('settings.graphics')}
              bind:value={() => values.graphics, (choice) => settings.set('graphics', choice)}
              options={GRAPHICS.map((value) => ({ value, label: t(`graphics.${value}`) }))}
            />
            <p>{t('graphics.hint')}</p>
          </div>
        {/if}
      </div>
      {#each switches as name (name)}
        <Checkbox
          label={t(
            name === 'systemTitleBar' ||
              name === 'wrap' ||
              name === 'invisibles' ||
              name === 'minimap'
              ? `view.${name}`
              : `settings.${name}`,
          )}
          bind:checked={() => values[name], (on) => settings.set(name, on)}
        />
      {/each}
      <p>{t('settings.privacy')}</p>
    {:else}
      <ShortcutList {settings} {commands} {forms} />
    {/if}
  </div>
</FormDialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(620px, 80vw);
    height: min(420px, 60vh);
    padding: 3px;
    overflow-y: auto;
  }

  .grid {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 10px 16px;
    align-items: center;
    justify-items: start;
    margin-bottom: 6px;
  }

  p {
    margin: 0;
    color: var(--text-muted);
  }
</style>
