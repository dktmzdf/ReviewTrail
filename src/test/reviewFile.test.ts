import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REVIEW_HEADER, fenceFor, formatLocation, lineRange, planInsertion, type ReviewEntry } from '../reviewFile.js';

/** planInsertion 결과를 본문에 적용한다. */
function apply(text: string, entry: ReviewEntry): string {
  const { offset, insert } = planInsertion(text, entry);
  return text.slice(0, offset) + insert + text.slice(offset);
}

const withCode: ReviewEntry = {
  sectionKey: 'abc1234',
  subject: 'Provider 선택 추가',
  location: 'src/a.ts:42-48',
  code: 'if (prev) setProvider(prev)\n',
  language: 'typescript',
  memo: '복원되면 좋겠어',
};

test('새 파일에 첫 섹션을 만든다', () => {
  assert.equal(
    apply(REVIEW_HEADER, withCode),
    '# 커밋 검증 메모\n\n## abc1234 — Provider 선택 추가\n\n### `src/a.ts:42-48`\n\n```typescript\nif (prev) setProvider(prev)\n```\n\n- 복원되면 좋겠어\n',
  );
});

test('같은 커밋이면 기존 섹션 끝에 붙고, 다른 섹션은 그대로 둔다', () => {
  const text = '# 커밋 검증 메모\n\n## abc1234 — 사용자가 고친 제목\n\n- 첫 메모\n\n## HEAD (def5678) — 다른 커밋\n\n- 다른 메모\n';
  const result = apply(text, { sectionKey: 'abc1234', subject: '무시됨', memo: '둘째 메모' });
  assert.equal(
    result,
    '# 커밋 검증 메모\n\n## abc1234 — 사용자가 고친 제목\n\n- 첫 메모\n\n- 둘째 메모\n\n## HEAD (def5678) — 다른 커밋\n\n- 다른 메모\n',
  );
});

test('없는 섹션은 파일 끝에 만든다 (HEAD 키, 선택 없음)', () => {
  const text = '# 커밋 검증 메모\n\n## abc1234 — A\n\n- 메모\n\n\n';
  assert.equal(
    apply(text, { sectionKey: 'HEAD (def5678)', subject: 'B', memo: '메모만' }),
    '# 커밋 검증 메모\n\n## abc1234 — A\n\n- 메모\n\n## HEAD (def5678) — B\n\n- 메모만\n\n\n',
  );
});

test('해시가 접두사만 같은 섹션은 다른 섹션으로 본다', () => {
  const text = '# 커밋 검증 메모\n\n## abc12345 — 다른 것\n\n- x\n';
  assert.match(apply(text, { sectionKey: 'abc1234', subject: 'S', memo: 'y' }), /\n## abc1234 — S\n\n- y\n$/);
});

test('코드 블록 안의 ## 줄은 섹션 제목으로 보지 않는다', () => {
  const text = '# 커밋 검증 메모\n\n## abc1234 — A\n\n### `doc.md:1`\n\n```markdown\n## def5678 가짜\n```\n\n- 첫\n';
  const result = apply(text, { sectionKey: 'def5678', subject: '진짜', memo: '새' });
  assert.ok(result.endsWith('- 첫\n\n## def5678 — 진짜\n\n- 새\n'));
});

test('줄바꿈 없이 끝난 파일에도 줄바꿈을 붙인다', () => {
  assert.equal(apply('# 커밋 검증 메모', { sectionKey: 'k', subject: '', memo: 'm' }), '# 커밋 검증 메모\n\n## k\n\n- m\n');
});

test('펜스는 코드 안 최장 백틱보다 길다', () => {
  assert.equal(fenceFor('plain'), '```');
  assert.equal(fenceFor('a ``` b'), '````');
  assert.equal(fenceFor('`````'), '``````');
});

test('줄 범위: 끝이 다음 줄 0열이면 그 줄은 뺀다', () => {
  assert.deepEqual(lineRange({ line: 41, character: 0 }, { line: 48, character: 0 }), [42, 48]);
  assert.deepEqual(lineRange({ line: 41, character: 3 }, { line: 41, character: 9 }), [42, 42]);
  assert.deepEqual(lineRange({ line: 41, character: 0 }, { line: 47, character: 5 }), [42, 48]);
  assert.equal(formatLocation('a.ts', [42, 42]), 'a.ts:42');
  assert.equal(formatLocation('a.ts', [42, 48]), 'a.ts:42-48');
});
