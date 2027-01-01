import { t } from '../i18n/i18n.svelte';
import { Document, lowestFreeNumber } from '../workspace/document.svelte';
import type { RestoredSession, RestoredTab } from './backend';

export function restoreDocuments(tabs: RestoredTab[]): Document[] {
  const used = tabs.map((tab) => tab.untitledNumber);
  return tabs.map((tab) => {
    let untitledNumber = tab.untitledNumber;
    if (tab.path === null && untitledNumber === null) {
      untitledNumber = lowestFreeNumber(used);
      used.push(untitledNumber);
    }
    return Document.restore({ ...tab, untitledNumber });
  });
}

/** Describes what the user should know about the restored session; null when all is well. */
export function describeProblems(session: RestoredSession): string | null {
  const paths = (disk: RestoredTab['disk']) =>
    session.tabs.filter((tab) => tab.disk === disk).map((tab) => tab.path ?? '');
  const sections: [string, string[]][] = [
    [t('session.changed'), paths('changed')],
    [t('session.missing'), paths('missing')],
    [t('session.lost'), session.lost],
  ];
  const lines = sections
    .filter(([, files]) => files.length > 0)
    .map(([title, files]) => [title, ...files].join('\n'));
  if (session.recovered) lines.unshift(t('session.recovered'));
  return lines.length > 0 ? lines.join('\n\n') : null;
}
