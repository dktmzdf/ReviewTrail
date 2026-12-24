import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

const root = path.join(__dirname, '..', '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

/** 소스에서 vscode.l10n.t('...') / t("...")로 넘기는 원문을 모은다. */
function sourceStrings(): Set<string> {
  const found = new Set<string>();
  for (const file of ['src/extension.ts', 'src/commitContext.ts', 'src/memoTree.ts']) {
    for (const m of read(file).matchAll(/\bt\((?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g)) found.add((m[1] ?? m[2]).replace(/\\'/g, "'"));
  }
  return found;
}

const placeholders = (text: string) => [...text.matchAll(/\{\d+\}/g)].map(m => m[0]).sort();

test('한국어 번들은 소스의 모든 l10n 문자열을 빠짐없이, 남는 것 없이 번역한다', () => {
  const bundle: Record<string, string> = JSON.parse(read('l10n/bundle.l10n.ko.json'));
  assert.deepEqual(Object.keys(bundle).sort(), [...sourceStrings()].sort());
  for (const [key, value] of Object.entries(bundle)) assert.deepEqual(placeholders(value), placeholders(key), key);
});

test('package.json의 %키%는 영어·한국어 nls 파일에 모두 있다', () => {
  const keys = [...read('package.json').matchAll(/"%([^%]+)%"/g)].map(m => m[1]);
  for (const file of ['package.nls.json', 'package.nls.ko.json']) {
    const nls = JSON.parse(read(file));
    for (const key of keys) assert.ok(nls[key], `${file}: ${key}`);
  }
});
