import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eventually, launch } from './webdriver.js';

let app;
before(async () => {
  app = await launch();
  await eventually(() => app.find('[role="textbox"]'));
});
after(() => app?.close());

const click = async (selector) => (await eventually(() => app.find(selector))).click();

test('tabs are reordered by dragging', async () => {
  const tabs = async () => (await app.findAll('[role="tab"]')).map((tab) => tab.trim());
  await click('[aria-label="New tab"]');
  await click('[aria-label="New tab"]');
  await eventually(async () => assert.deepEqual(await tabs(), ['new 1', 'new 2', 'new 3']));
  await app.drag('[role="tab"]', 110);
  await eventually(async () => assert.deepEqual(await tabs(), ['new 2', 'new 1', 'new 3']));
});

test('the theme changes from the menu at once', async () => {
  const background = () => app.css('.cm-editor', 'background-color');
  assert.match(await background(), /255, 255, 255/);
  await click('[role="menubar"] button:nth-child(3)');
  await click('[role="menu"] [aria-haspopup]');
  await click('[role="menu"] ~ [role="menu"] [role="menuitemcheckbox"]:nth-child(3)');
  await eventually(async () => assert.match(await background(), /30, 32, 36/));
});

test('the language changes from the menu at once', async () => {
  await click('[role="menubar"] button:nth-child(3)');
  await click('[role="menu"] [aria-haspopup] ~ [aria-haspopup]');
  await click('[role="menu"] ~ [role="menu"] [role="menuitemcheckbox"]:nth-child(3)');
  await eventually(async () =>
    assert.deepEqual(await app.findAll('[role="menubar"] button'), ['Файл', 'Правка', 'Вид']),
  );
});
