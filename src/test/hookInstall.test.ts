import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { applyHookToFile, hookCommand, hookTargets, isOwnHookCommand } from '../hookInstall.js';

const dir = mkdtempSync(path.join(tmpdir(), 'review-hook-install-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const v1 = hookCommand('/home/u/.vscode/extensions/pub.commit-review-memo-0.1.1');
const v2 = hookCommand('/home/u/.vscode/extensions/pub.commit-review-memo-0.1.2');
const other = { type: 'command', command: 'node /x/ponytail.js' };

test('이 확장의 hook 명령만 알아본다', () => {
  assert.ok(isOwnHookCommand(v1));
  assert.ok(isOwnHookCommand('node /home/u/.vscode/extensions/local.commit-review-memo-0.1.1/out/hook.js'));
  assert.ok(!isOwnHookCommand('node /x/ponytail.js'));
  assert.ok(!isOwnHookCommand('node /x/commit-review-memo-0.1.1/out/other.js'));
});

test('없는 파일은 설치 때만 만들고, 기존 항목은 남긴 채 추가한다', () => {
  const file = path.join(dir, 'a', 'settings.json');
  assert.equal(applyHookToFile(file, v1, false), 'absent');
  assert.equal(applyHookToFile(file, v1, true), 'added');

  writeFileSync(file, JSON.stringify({ model: 'x', hooks: { UserPromptSubmit: [{ hooks: [other] }], Stop: [] } }));
  assert.equal(applyHookToFile(file, v1, true), 'added');
  const config = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(config.model, 'x');
  assert.deepEqual(config.hooks.Stop, []);
  assert.deepEqual(config.hooks.UserPromptSubmit[0].hooks[0], other);
  assert.equal(config.hooks.UserPromptSubmit[1].hooks[0].command, v1);
});

test('버전이 바뀌면 경로만 바꾸고, 같으면 그대로 둔다', () => {
  const file = path.join(dir, 'b.json');
  writeFileSync(file, JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [other] }, { hooks: [{ type: 'command', command: v1, timeout: 10 }] }] } }));
  assert.equal(applyHookToFile(file, v2, false), 'updated');
  assert.equal(applyHookToFile(file, v2, false), 'unchanged');
  const groups = JSON.parse(readFileSync(file, 'utf8')).hooks.UserPromptSubmit;
  assert.equal(groups.length, 2);
  assert.equal(groups[1].hooks[0].command, v2);
});

test('JSON이 깨진 파일은 건드리지 않는다', () => {
  const file = path.join(dir, 'broken.json');
  writeFileSync(file, '{ broken');
  assert.throws(() => applyHookToFile(file, v1, true), /untouched/);
  assert.equal(readFileSync(file, 'utf8'), '{ broken');
});

test('Codex 경로는 CODEX_HOME을 따른다', () => {
  assert.equal(hookTargets({ CODEX_HOME: '/c' }, '/h')[1].file, '/c/hooks.json');
  assert.equal(hookTargets({}, '/h')[1].file, '/h/.codex/hooks.json');
});
