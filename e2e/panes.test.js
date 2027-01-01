import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launch, openFromOutside, temporaryDirectory } from './webdriver.js';

const directory = temporaryDirectory();
const dataDirectory = temporaryDirectory();
let app;

before(async () => {
  mkdirSync(join(directory, 'sub'));
  writeFileSync(join(directory, 'one.txt'), 'nothing here');
  writeFileSync(join(directory, 'sub', 'two.txt'), 'first line\nthe needle is here\n');
  writeFileSync(join(directory, 'sub', 'skipped.md'), 'needle');
  app = await launch({ dataDirectory });
  await eventually(() => app.find('[role="textbox"]'));
  await openFromOutside(join(directory, 'one.txt'), dataDirectory);
  await eventually(async () => assert.match((await texts())[0], /nothing here/));
});
after(() => app?.close());

const texts = () => app.findAll('.cm-content');
const click = async (selector) => (await eventually(() => app.find(selector))).click();

test('finds text in files and opens the result', async () => {
  await (await app.find('.cm-content')).type('\uE009\uE008f\uE000');
  const field = (label) => eventually(() => app.find(`input[aria-label^="${label}"]`));
  await (await field('Find')).type('needle');
  assert.equal(await (await field('Folder')).property('value'), directory);
  await (await field('Files')).type('*.txt');
  await click('//button[contains(.,"Find in files")]');
  await click('//button[contains(@class,"line")][contains(.,"needle")]');
  await eventually(async () =>
    assert.deepEqual(
      (await app.findAll('[role="tab"]')).map((tab) => tab.trim()),
      ['one.txt', 'two.txt'],
    ),
  );
  assert.equal((await app.findAll('section .line')).length, 1);
  await eventually(async () =>
    assert.match((await app.findAll('footer'))[0], /Ln 2, Col 11.*6 characters selected/),
  );
  await click('[aria-label="Close results"]');
  await click('[aria-label="Close search"]');
});

test('edits in one pane appear in the other, with a common undo', async () => {
  await (await app.find('.cm-content')).type('\uE009\\\uE000');
  await eventually(async () => assert.equal((await texts()).length, 2));
  const second = await app.find('section:last-child .cm-content');
  // Separate calls: within one, the driver keeps Ctrl pressed for the letters as well.
  await second.type('\uE009\uE011\uE000');
  await second.type('typed ');
  await eventually(async () => {
    for (const text of await texts()) assert.match(text, /^typed first line/);
  });
  const first = await app.find('section:first-child .cm-content');
  await first.click();
  await first.type('\uE009z\uE000');
  await eventually(async () => {
    for (const text of await texts()) assert.match(text, /^first line/);
  });
});

test('long lines do not push a pane out of the window', async () => {
  const width = async (selector) => (await app.find(selector)).property('clientWidth');
  await (await app.find('section:first-child .cm-content')).type('long'.repeat(100));
  const panes =
    (await width('.panes > section:first-child')) + (await width('.panes > section:last-child'));
  const available = await width('header');
  assert.ok(panes <= available, `${panes} of ${available} pixels`);
});
