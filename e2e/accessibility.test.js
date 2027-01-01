import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { eventually, launch } from './webdriver.js';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let app;

before(async () => {
  app = await launch();
  await (await eventually(() => app.find('[role="textbox"]'))).type('const text = 1;');
  await app.execute(axe);
});
after(() => app?.close());

/** Runs the automatic accessibility checks on what is displayed now. */
async function check() {
  const violations = await app.execute(`
    return window.axe
      .run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
      .then(({ violations }) => violations.map(({ id, nodes }) =>
        id + ': ' + nodes.map((node) => node.target.join(' ')).join(', ')));
  `);
  assert.deepEqual(violations, []);
}

const click = async (selector) => (await eventually(() => app.find(selector))).click();

test('the main window', check);

test('the keyboard can leave the editor', async () => {
  const inEditor = () =>
    app.execute(`return document.activeElement.closest('.cm-editor') !== null`);
  await (await app.find('.cm-content')).type('\uE004');
  assert.equal(await inEditor(), true, 'Tab alone indents');
  await (await app.find('.cm-content')).type('\uE00C\uE004');
  await eventually(async () => assert.equal(await inEditor(), false));
});

test('an open menu', async () => {
  await click('//*[@role="menubar"]/button[text()="File"]');
  await eventually(() => app.find('[role="menu"]'));
  await check();
  await (await app.find('[role="menu"]')).type('\uE00C');
});

test('search panel and two panes', async () => {
  await (await app.find('.cm-content')).type('\uE009f\uE000');
  await (await eventually(() => app.find('[role="search"] input'))).type('text');
  await click('//button[contains(.,"Find in all tabs")]');
  await (await app.find('.cm-content')).type('\uE009\\\uE000');
  await eventually(() => app.find('.divider'));
  await check();
});

test('the settings', async () => {
  await (await app.find('.cm-content')).type('\uE009,\uE000');
  await eventually(() => app.find('dialog'));
  await check();
  await click('//label[contains(.,"Shortcuts")]');
  await check();
});
