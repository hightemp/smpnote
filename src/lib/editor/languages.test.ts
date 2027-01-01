import { syntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { expect, it } from 'vitest';
import { detectLanguage, findLanguage, languageNames } from './languages';

it.each([
  ['main.py', '', 'Python'],
  ['C:\\dir\\App.TSX', '', 'TSX'],
  ['/src/Dockerfile', '', 'Dockerfile'],
  ['config.ini', '', 'Properties files'],
  ['script', '#!/usr/bin/env python3', 'Python'],
  ['run', '#!/bin/bash -e', 'Shell'],
  ['data', '<?xml version="1.0"?>', 'XML'],
  ['notes', 'plain words', undefined],
  ['notes.txt', '#!/bin/bash', undefined],
])('detects %s', (path, firstLine, name) => {
  expect(detectLanguage(path, firstLine)?.name).toBe(name);
});

it('finds languages by name and lists them in order', () => {
  expect(findLanguage('Rust')?.name).toBe('Rust');
  expect(findLanguage('Klingon')).toBeUndefined();
  expect(languageNames.length).toBeGreaterThan(80);
  expect(languageNames).toEqual([...languageNames].sort((a, b) => a.localeCompare(b)));
});

it('loads a parser on demand', async () => {
  const support = await findLanguage('JSON')!.load();
  const state = EditorState.create({ doc: '{"a": 1}', extensions: support });
  expect(syntaxTree(state).toString()).toContain('Number');
});
