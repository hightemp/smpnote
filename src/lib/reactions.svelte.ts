import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { untrack } from 'svelte';
import type { App } from './app';
import { i18n } from './i18n/i18n.svelte';
import { mainMenu } from './menu/model';
import { installSystemMenu } from './menu/system-menu';
import { isMac } from './platform';
import type { Settings } from './settings/settings.svelte';
import { followTheme } from './theme/theme';

/** Keeps language and theme in step with the settings. Call before anything is displayed. */
export function applyAppearance(settings: Settings) {
  $effect.root(() => {
    $effect.pre(() => {
      const { language } = settings.values;
      untrack(() => i18n.use(language));
    });
    $effect.pre(() => followTheme(settings.values.theme));
  });
}

/** Keeps the system window in step with the program. */
export function applyToWindow({ settings, workspace, commands }: App) {
  $effect.root(() => {
    $effect(() => {
      void invoke('set_system_title_bar', { enabled: settings.values.systemTitleBar });
    });
    $effect(() => {
      void getCurrentWindow().setTitle(`${workspace.active.title} – smpnote`);
    });
    if (isMac) {
      $effect(() => {
        // Labels and check marks depend on these.
        void [i18n.language, settings.values];
        untrack(() => void installSystemMenu(mainMenu(commands, settings)));
      });
    }
  });
}
