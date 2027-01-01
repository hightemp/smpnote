import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { Dialogs } from './lib/dialog/dialogs.svelte';
import { Autosave } from './lib/session/autosave';
import { loadSession, sessionBackend, type RestoredSession } from './lib/session/backend';
import { createCloseGuard } from './lib/session/close';
import { describeProblems, restoreDocuments } from './lib/session/restore';
import { watchWorkspace } from './lib/session/watch.svelte';
import { SessionWriter } from './lib/session/writer';
import { createServices } from './lib/workspace/services';
import { Workspace } from './lib/workspace/workspace.svelte';

/** Texts above this many characters take long to write, so they are stored less often. */
const LARGE_TEXT = 5_000_000;

async function start() {
  const dialogs = new Dialogs();
  const tell = (message: string) =>
    dialogs.ask({ message, buttons: [{ value: 'ok', label: 'OK' }], cancel: 'ok' });

  let session: RestoredSession | null = null;
  let failure: unknown;
  try {
    session = await loadSession();
  } catch (error) {
    // Nothing may be stored now: that could delete texts which are still on disk.
    failure = error;
  }

  const documents = session ? restoreDocuments(session.tabs) : [];
  const workspace = new Workspace(createServices(dialogs), documents, session?.active);
  const writer = new SessionWriter(workspace, sessionBackend, session?.revision ?? 0);
  const autosave = new Autosave(
    () => (session ? writer.save() : Promise.reject(failure)),
    (error) => void tell(`Unsaved text cannot be stored and may be lost.\n${String(error)}`),
    () =>
      workspace.active.state.doc.length > LARGE_TEXT
        ? { idle: 3000, max: 15_000 }
        : { idle: 500, max: 2000 },
  );

  mount(App, { target: document.body, props: { dialogs, workspace } });
  const problems = session
    ? describeProblems(session)
    : `The previous session cannot be restored, and unsaved text will not be stored.\n${String(failure)}`;
  if (problems) void tell(problems);

  if (session) {
    watchWorkspace(workspace, () => autosave.touch());
    window.addEventListener('blur', () => autosave.saveInBackground());
  }

  const mayClose = createCloseGuard({
    flush: () => autosave.flush(),
    hasUnsaved: () => workspace.documents.some((d) => d.dirty),
    confirmLoss: async (reason) =>
      (await dialogs.ask({
        message: `Unsaved text cannot be stored and will be lost.\n${reason}`,
        buttons: [
          { value: 'cancel', label: 'Cancel' },
          { value: 'close', label: 'Close anyway' },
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
