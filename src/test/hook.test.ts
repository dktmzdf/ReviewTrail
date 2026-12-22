import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { handlePrompt, hasTrigger } from '../hook.js';

const created: string[] = [];
after(() => created.forEach(dir => rmSync(dir, { recursive: true, force: true })));

/** 테스트가 끝나면 지울 임시 폴더를 만든다. */
function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'review-hook-'));
  created.push(dir);
  return dir;
}

/** REVIEW.md가 든 임시 git 저장소를 만든다. */
function repoWithReview(): string {
  const root = tempDir();
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(path.join(root, 'REVIEW.md'), '# 커밋 검증 메모\n');
  mkdirSync(path.join(root, 'sub'));
  return root;
}

const now = new Date(2026, 11, 21, 15, 30, 12);

test('트리거는 독립된 단어일 때만 맞는다', () => {
  assert.ok(hasTrigger('$openspec-explore 이거 보자'));
  assert.ok(hasTrigger('먼저\n/opsx:apply'));
  assert.ok(hasTrigger('/openspec-apply-change add-foo'));
  assert.ok(!hasTrigger('.claude/skills/openspec-explore/SKILL.md 읽어 봐'));
  assert.ok(!hasTrigger('$openspec-explorer'));
  assert.ok(!hasTrigger('그냥 질문'));
});

test('하위 폴더에서 트리거하면 루트 REVIEW.md를 옮기고 경로를 알린다', () => {
  const root = repoWithReview();
  const context = handlePrompt({ prompt: '$openspec-propose 하자', cwd: path.join(root, 'sub') }, now);
  assert.match(context ?? '', /ReviewArchive\/2026-12-21_153012\.md/);
  assert.ok(!existsSync(path.join(root, 'REVIEW.md')));
  assert.equal(readFileSync(path.join(root, 'ReviewArchive/2026-12-21_153012.md'), 'utf8'), '# 커밋 검증 메모\n');
});

test('같은 이름의 아카이브가 있으면 덮어쓰지 않는다', () => {
  const root = repoWithReview();
  mkdirSync(path.join(root, 'ReviewArchive'));
  writeFileSync(path.join(root, 'ReviewArchive/2026-12-21_153012.md'), '이전');
  assert.match(handlePrompt({ prompt: '/opsx:explore', cwd: root }, now) ?? '', /_2\.md/);
  assert.equal(readFileSync(path.join(root, 'ReviewArchive/2026-12-21_153012.md'), 'utf8'), '이전');
});

test('트리거가 없거나 REVIEW.md가 없으면 아무것도 안 한다', () => {
  const root = repoWithReview();
  assert.equal(handlePrompt({ prompt: '그냥 질문', cwd: root }, now), undefined);
  assert.ok(existsSync(path.join(root, 'REVIEW.md')));

  const empty = tempDir();
  execFileSync('git', ['init', '-q'], { cwd: empty });
  assert.equal(handlePrompt({ prompt: '$openspec-explore', cwd: empty }, now), undefined);
  assert.equal(handlePrompt({ prompt: '$openspec-explore', cwd: tempDir() }, now), undefined);
});

test('Git 저장소 밖이면 cwd의 REVIEW.md를 옮긴다', () => {
  const folder = tempDir();
  writeFileSync(path.join(folder, 'REVIEW.md'), '# 커밋 검증 메모\n');
  assert.match(handlePrompt({ prompt: '/opsx:propose', cwd: folder }, now) ?? '', /ReviewArchive\/2026-12-21_153012\.md/);
  assert.ok(!existsSync(path.join(folder, 'REVIEW.md')));
  assert.ok(existsSync(path.join(folder, 'ReviewArchive/2026-12-21_153012.md')));
});

test('실행 파일은 두 하네스 공통 JSON을 출력하고 exit 0으로 끝난다', () => {
  const root = repoWithReview();
  const hook = path.join(__dirname, '..', 'hook.js');
  const out = execFileSync('node', [hook], { input: JSON.stringify({ prompt: '/openspec-explore', cwd: root }), encoding: 'utf8' });
  const parsed = JSON.parse(out);
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(parsed.hookSpecificOutput.additionalContext, /ReviewArchive\//);
  assert.equal(execFileSync('node', [hook], { input: '깨진 입력', encoding: 'utf8' }), '');
});
