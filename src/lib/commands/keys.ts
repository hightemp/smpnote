import type { Settings } from '../settings/settings.svelte';
import { shortcut } from '../shortcuts';
import type { Command } from './command';

/** Lets the settings override the shortcuts of all commands that are not fixed. */
export function applyCustomShortcuts(commands: Record<string, Command>, settings: Settings) {
  for (const [id, command] of Object.entries(commands)) {
    const standard = command.shortcut;
    command.standard = standard;
    if (command.fixed) continue;
    Object.defineProperty(command, 'shortcut', {
      enumerable: true,
      get: () => {
        const custom = settings.values.shortcuts[id];
        return custom === undefined ? standard : (custom ?? undefined);
      },
    });
  }
}

const isStandard = (command: Command) => command.shortcut === command.standard;

/** Returns a `keydown` handler that runs commands, unless `blocked` (a dialog is open). */
export function createKeyHandler(commands: Record<string, Command>, blocked: () => boolean) {
  const all = Object.values(commands);
  return (event: KeyboardEvent) => {
    const pressed = shortcut(event);
    if (pressed === null) return;
    const command = all.find(
      (c) =>
        !(c.native && isStandard(c)) &&
        (c.shortcut === pressed || (isStandard(c) && c.aliases?.includes(pressed))),
    );
    // The editor does not know that the user took this key away from it.
    const takenAway = all.some((c) => c.native && c.standard === pressed && !isStandard(c));
    if (!command && !takenAway) return;
    event.preventDefault();
    event.stopPropagation();
    if (command && !blocked() && (command.enabled?.() ?? true)) command.run();
  };
}

/** Tells whether a command may get a shortcut and, if not, which command has it already. */
export function checkShortcut(
  commands: Record<string, Command>,
  id: string,
  pressed: string,
): { ok: true } | { ok: false; taken: string | null } {
  // Without a modifier the key would no longer type its character.
  if (!/^((Shift\+)?F\d+|(?:Mod|Ctrl|Alt)\+.+)$/.test(pressed)) return { ok: false, taken: null };
  const taken = Object.keys(commands).find(
    (other) => other !== id && commands[other]!.shortcut === pressed,
  );
  return taken ? { ok: false, taken } : { ok: true };
}
