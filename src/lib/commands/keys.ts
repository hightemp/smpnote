import { shortcut } from '../shortcuts';
import type { Command } from './command';

/** Returns a `keydown` handler that runs commands, unless `blocked` (a dialog is open). */
export function createKeyHandler(commands: Record<string, Command>, blocked: () => boolean) {
  const byShortcut = new Map(
    Object.values(commands)
      .filter((command) => !command.native)
      .flatMap((command) =>
        [command.shortcut, ...(command.aliases ?? [])].map((keys) => [keys, command] as const),
      ),
  );
  return (event: KeyboardEvent) => {
    const command = byShortcut.get(shortcut(event) ?? '');
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    if (!blocked() && (command.enabled?.() ?? true)) command.run();
  };
}
