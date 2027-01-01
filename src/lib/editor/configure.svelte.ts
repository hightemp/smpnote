import type { LanguageDescription } from '@codemirror/language';
import { untrack } from 'svelte';
import type { Settings } from '../settings/settings.svelte';
import type { Document } from '../workspace/document.svelte';
import type { Workspace } from '../workspace/workspace.svelte';
import { detectLanguage, findLanguage } from './languages';
import { setLanguage, setViewOptions, type ViewOptions } from './state';

/** Keeps language and view options of all documents up to date. Call where effects are allowed. */
export function configureDocuments(workspace: Workspace, settings: Settings) {
  const appliedOptions = new WeakMap<Document, ViewOptions>();
  const wanted = new WeakMap<Document, LanguageDescription | null>();

  const options = $derived.by((): ViewOptions => {
    const { wrap, invisibles, tabSize, indentWithTabs } = settings.values;
    return { wrap, invisibles, tabSize, indentWithTabs };
  });

  $effect(() => {
    for (const document of workspace.documents) {
      if (appliedOptions.get(document) === options) continue;
      appliedOptions.set(document, options);
      const effects = setViewOptions(options);
      untrack(() => document.dispatch({ effects }));
    }
  });

  $effect(() => {
    for (const document of workspace.documents) {
      const language = chooseLanguage(document);
      if ((wanted.get(document) ?? null) === language) continue;
      wanted.set(document, language);
      untrack(() => void load(document, language));
    }
  });

  async function load(document: Document, language: LanguageDescription | null) {
    try {
      const support = language && (await language.load());
      // Another language may have been chosen while this one was loading.
      if (wanted.get(document) !== language) return;
      document.dispatch({ effects: setLanguage(support) });
      document.languageName = language?.name ?? null;
    } catch {
      // Without its parser the text is still fully usable.
      if (wanted.get(document) === language) wanted.delete(document);
    }
  }
}

function chooseLanguage(document: Document): LanguageDescription | null {
  if (document.language !== null) return findLanguage(document.language) ?? null;
  if (document.path === null || document.large) return null;
  const firstLine = untrack(() => document.state.doc.line(1).text);
  return detectLanguage(document.path, firstLine) ?? null;
}
