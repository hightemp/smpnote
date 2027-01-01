import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';
import { mount } from 'svelte';
import AppView from './App.svelte';
import './app.css';
import { createApp } from './lib/app';
import { disableBrowserUi } from './lib/browser';
import { t } from './lib/i18n/i18n.svelte';
import { isMac } from './lib/platform';
import { applyAppearance, applyToWindow } from './lib/reactions.svelte';
import { Autosave } from './lib/session/autosave';
import { loadSession, sessionBackend, type RestoredSession } from './lib/session/backend';
import { createCloseGuard } from './lib/session/close';
import { describeProblems, restoreDocuments } from './lib/session/restore';
import { watchWorkspace } from './lib/session/watch.svelte';
import { SessionWriter } from './lib/session/writer';
import { Settings } from './lib/settings/settings.svelte';
import { createWindowFrame } from './lib/window/frame.svelte';

/** Texts above this many characters take long to write, so they are stored less often. */
const LARGE_TEXT = 5_000_000;

async function start() {
  disableBrowserUi(window);
  document.documentElement.dataset.platform = isMac
    ? 'mac'
    : navigator.userAgent.includes('Windows')
      ? 'windows'
      : 'linux';

  const settings = new Settings(await invoke('load_settings'), (values) => {
    // Losing a preference is not worth a dialog.
    invoke('save_settings', { settings: values }).catch(console.error);
  });
  applyAppearance(settings);

  let session: RestoredSession | null = null;
  let failure: unknown;
  try {
    session = await loadSession();
  } catch (error) {
    // Nothing may be stored now: that could delete texts which are still on disk.
    failure = error;
  }

  const app = createApp({
    settings,
    frame: await createWindowFrame(),
    clipboard: { read: readText, write: writeText },
    documents: session ? restoreDocuments(session.tabs) : [],
    activeId: session?.active,
  });
  const { dialogs, workspace } = app;

  const writer = new SessionWriter(workspace, sessionBackend, session?.revision ?? 0);
  const autosave = new Autosave(
    () => (session ? writer.save() : Promise.reject(failure)),
    (error) => void dialogs.tell(`${t('session.notStored')}\n${String(error)}`),
    () =>
      workspace.active.state.doc.length > LARGE_TEXT
        ? { idle: 3000, max: 15_000 }
        : { idle: 500, max: 2000 },
  );

  mount(AppView, { target: document.body, props: { app } });
  applyToWindow(app);
  await invoke('show_window');

  const problems = session
    ? describeProblems(session)
    : `${t('session.notLoaded')}\n${String(failure)}`;
  if (problems) void dialogs.tell(problems);

  if (session) {
    watchWorkspace(workspace, () => autosave.touch());
    window.addEventListener('blur', () => autosave.saveInBackground());
  }

  const mayClose = createCloseGuard({
    flush: () => autosave.flush(),
    hasUnsaved: () => workspace.documents.some((d) => d.dirty),
    confirmLoss: async (reason) =>
      (await dialogs.ask({
        message: `${t('session.closeQuestion')}\n${reason}`,
        buttons: [
          { value: 'cancel', label: t('dialog.cancel') },
          { value: 'close', label: t('session.closeAnyway') },
        ],
        cancel: 'cancel',
      })) === 'close',
  });
  await getCurrentWindow().onCloseRequested(async (event) => {
    if (!(await mayClose())) event.preventDefault();
  });

  const openRequested = async () => {
    for (const path of await invoke<string[]>('take_requested_files')) await workspace.open(path);
  };
  await listen('files-requested', openRequested);
  await openRequested();
}

void start();
