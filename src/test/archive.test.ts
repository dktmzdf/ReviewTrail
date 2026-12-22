import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveRelativePath } from '../archive.js';

const now = new Date(2026, 0, 2, 3, 4, 5);

test('로컬 시간으로 0을 채운 이름을 만든다', () => {
  assert.equal(archiveRelativePath(now, () => false), 'ReviewArchive/2026-01-02_030405.md');
});

test('같은 이름이 있으면 _2, _3을 붙이고 기존 경로는 돌려주지 않는다', () => {
  const taken = new Set(['ReviewArchive/2026-01-02_030405.md', 'ReviewArchive/2026-01-02_030405_2.md']);
  assert.equal(archiveRelativePath(now, p => taken.has(p)), 'ReviewArchive/2026-01-02_030405_3.md');
});
