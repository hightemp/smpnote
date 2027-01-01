import { documentDir } from '@tauri-apps/api/path';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { Dialogs } from '../dialog/dialogs.svelte';
import { openFile, saveFile, type FileError } from '../files';
import { t } from '../i18n/i18n.svelte';
import { joinPath } from '../paths';
import type { WorkspaceServices } from './workspace.svelte';

/** Lets the user pick a folder; null when cancelled. */
export const pickFolder = (): Promise<string | null> => open({ directory: true });

/** Connects the workspace to the backend, system file pickers and our own dialogs. */
export function createServices(dialogs: Dialogs): WorkspaceServices {
  return {
    openFile,
    saveFile,
    pickOpen: async (folder) =>
      (await open({ multiple: true, defaultPath: folder ?? (await documentDir()) })) ?? [],
    pickSave: async (folder, name) =>
      save({ defaultPath: joinPath(folder ?? (await documentDir()), name) }),
    confirmClose: (title) =>
      dialogs.ask({
        message: t('close.question', { title }),
        buttons: [
          { value: 'save', label: t('close.save') },
          { value: 'discard', label: t('close.discard') },
          { value: 'cancel', label: t('dialog.cancel') },
        ],
        cancel: 'cancel',
      }),
    confirmOverwrite: async (title) =>
      (await dialogs.ask({
        message: t('overwrite.question', { title }),
        buttons: [
          { value: 'cancel', label: t('dialog.cancel') },
          { value: 'overwrite', label: t('overwrite.confirm') },
        ],
        cancel: 'cancel',
      })) === 'overwrite',
    confirmDiscard: async (title) =>
      (await dialogs.ask({
        message: t('reopen.question', { title }),
        buttons: [
          { value: 'cancel', label: t('dialog.cancel') },
          { value: 'reopen', label: t('reopen.confirm') },
        ],
        cancel: 'cancel',
      })) === 'reopen',
    confirmLarge: async (path, size) =>
      (await dialogs.ask({
        message: t('large.question', {
          path,
          size: Math.round(size / 1e6),
          memory: Math.ceil((size * 15) / 1e9),
        }),
        buttons: [
          { value: 'cancel', label: t('dialog.cancel') },
          { value: 'open', label: t('large.open') },
        ],
        cancel: 'cancel',
      })) === 'open',
    report: (error, path) => void dialogs.tell(`${describe(error)}\n${path}`),
  };
}

function describe({ details }: FileError): string {
  switch (details.kind) {
    case 'io':
      return details.message;
    case 'unmappable':
      return t('error.unmappable', { character: details.character, line: details.line });
    default:
      return t(`error.${details.kind}`);
  }
}
