import { open, save } from '@tauri-apps/plugin-dialog';
import type { Dialogs } from '../dialog/dialogs.svelte';
import { openFile, saveFile, type FileError } from '../files';
import type { WorkspaceServices } from './workspace.svelte';

/** Connects the workspace to the backend, system file pickers and our own dialogs. */
export function createServices(dialogs: Dialogs): WorkspaceServices {
  return {
    openFile,
    saveFile,
    pickOpen: async () => (await open({ multiple: true })) ?? [],
    pickSave: (suggestion) => save({ defaultPath: suggestion }),
    confirmClose: (title) =>
      dialogs.ask({
        message: `Save changes to “${title}”?`,
        buttons: [
          { value: 'save', label: 'Save' },
          { value: 'discard', label: "Don't save" },
          { value: 'cancel', label: 'Cancel' },
        ],
        cancel: 'cancel',
      }),
    confirmOverwrite: async (title) =>
      (await dialogs.ask({
        message: `“${title}” was changed by another program. Overwrite it with your version?`,
        buttons: [
          { value: 'cancel', label: 'Cancel' },
          { value: 'overwrite', label: 'Overwrite' },
        ],
        cancel: 'cancel',
      })) === 'overwrite',
    report: (error, path) =>
      void dialogs.ask({
        message: `${describe(error)}\n${path}`,
        buttons: [{ value: 'ok', label: 'OK' }],
        cancel: 'ok',
      }),
  };
}

function describe({ details }: FileError): string {
  switch (details.kind) {
    case 'notFound':
      return 'The file or its folder does not exist.';
    case 'permissionDenied':
      return 'Access to the file is denied.';
    case 'isDirectory':
      return 'This is a folder, not a file.';
    case 'changedOnDisk':
      return 'The file was changed by another program.';
    case 'unknownEncoding':
      return 'The encoding is not supported.';
    case 'readOnly':
      return 'The file is binary or damaged, so saving it as text would corrupt it.';
    case 'alreadyOpen':
      return 'The file is open in another tab.';
    case 'unmappable':
      return `The character “${details.character}” in line ${details.line} does not exist in the file's encoding.`;
    case 'io':
      return details.message;
  }
}
