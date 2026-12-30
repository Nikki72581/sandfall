// A page must never run with old cached scripts: the version is raised in sw.js and index.html together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('one version number everywhere, and every file the page loads works offline', () => {
  const sw = read('sw.js'), page = read('index.html');
  const version = /const VERSION = 'v(\d+)'/.exec(sw)[1];
  for (const [name, text] of [['sw.js', sw], ['index.html', page]]) {
    for (const [, n] of text.matchAll(/\?v=(\d+)/g)) assert.equal(n, version, `${name} has ?v=${n}, but VERSION is v${version}`);
  }
  for (const [, file] of page.matchAll(/(?:src|href)="\.?\/?([\w./-]+\?v=\d+)"/g)) assert.ok(sw.includes(`'/${file}'`), `${file} is missing from CORE`);
});
