import { foldable, indentUnit, language } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { flushSync } from 'svelte';
import { effectRoot } from '../effect-root.svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Settings } from '../settings/settings.svelte';
import { Document } from '../workspace/document.svelte';
import { Workspace, type WorkspaceServices } from '../workspace/workspace.svelte';
import { configureDocuments } from './configure.svelte';
import { detectIndent, isLarge } from './state';

let workspace: Workspace;
let settings: Settings;
let stop: () => void;
const text = vi.fn(() => 'const a = {\n  b: 1,\n};\n');

beforeEach(() => {
  const openFile = async () => ({
    text: text(),
    format: { encoding: 'UTF-8', bom: false, eol: 'lf' },
    mixedEol: false,
    readOnly: false,
    fingerprint: null,
  });
  workspace = new Workspace({ openFile } as unknown as WorkspaceServices);
  settings = new Settings({}, vi.fn());
  stop = effectRoot(() => configureDocuments(workspace, settings));
});
afterEach(() => stop());

const languageOf = (document: Document) => document.state.facet(language)?.name;

describe('language', () => {
  it('follows the file name', async () => {
    await workspace.open('/a.js');
    flushSync();
    await vi.waitFor(() => expect(languageOf(workspace.active)).toBe('javascript'));
    expect(workspace.active.languageName).toBe('JavaScript');
    expect(foldable(workspace.active.state, 0, 11)).not.toBeNull();
  });

  it('can be chosen and switched off by hand', async () => {
    await workspace.open('/a.js');
    workspace.active.language = 'Python';
    flushSync();
    await vi.waitFor(() => expect(languageOf(workspace.active)).toBe('python'));
    workspace.active.language = '';
    flushSync();
    await vi.waitFor(() => expect(languageOf(workspace.active)).toBeUndefined());
    expect(workspace.active.languageName).toBeNull();
  });

  it('is not detected for large texts but can still be chosen', async () => {
    text.mockReturnValueOnce('x'.repeat(200_000));
    await workspace.open('/big.js');
    flushSync();
    expect(workspace.active.large).toBe(true);
    expect(workspace.active.languageName).toBeNull();
    workspace.active.language = 'JavaScript';
    flushSync();
    await vi.waitFor(() => expect(workspace.active.languageName).toBe('JavaScript'));
  });
});

describe('view settings', () => {
  const wraps = (document: Document) =>
    document.state
      .facet(EditorView.contentAttributes)
      .some(
        (value) => typeof value === 'object' && String(value.class).includes('cm-lineWrapping'),
      );

  it('apply to every document, including new ones, without making them unsaved', () => {
    flushSync();
    expect(wraps(workspace.active)).toBe(false);
    settings.set('wrap', true);
    flushSync();
    workspace.create();
    flushSync();
    expect(workspace.documents.map(wraps)).toEqual([true, true]);
    expect(workspace.documents.some((d) => d.dirty)).toBe(false);
  });
});

describe('text properties', () => {
  it.each([
    ['a\n\tb', '\t'],
    ['a\n  b\n    c', '  '],
    ['a\n    b', '    '],
    ['a', null],
    ['/*\n * x\n */', null],
  ])('indentation of %j', (text, indent) => expect(detectIndent(text)).toBe(indent));

  it('prefers the indentation of the text to the setting', () => {
    workspace.documents = [Document.untitled(1, 'a\n\tb'), Document.untitled(2, 'a')];
    const units = () => workspace.documents.map((d) => d.state.facet(indentUnit));
    flushSync();
    expect(units()).toEqual(['\t', '    ']);
    settings.set('tabSize', 2);
    flushSync();
    expect(units()).toEqual(['\t', '  ']);
    settings.set('indentWithTabs', true);
    flushSync();
    expect(units()).toEqual(['\t', '\t']);
  });

  it('treats huge texts and very long lines as large', () => {
    expect(isLarge('line\n'.repeat(1000))).toBe(false);
    expect(isLarge('x'.repeat(100_001))).toBe(true);
    expect(isLarge('line\n'.repeat(1_100_000))).toBe(true);
  });
});
