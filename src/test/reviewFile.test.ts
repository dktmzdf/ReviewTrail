import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fenceFor, formatLocation, lineRange, parseReview, planInsertion, type ReviewEntry } from '../reviewFile.js';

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
    apply('# 커밋 검증 메모\n', withCode),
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

test('parseReview: 섹션 → 위치(코드) → 메모, 위치 없는 메모는 섹션에 둔다', () => {
  const text = [
    '# 커밋 검증 메모', '', '## abc1234 — 제목', '', '### `src/a.ts:2-3`', '', '```typescript', 'const a = 1;', '```', '', '- 위치 메모', '',
    '- 섹션 메모', '', '## HEAD (def5678) — 다른', '', '- 메모만', '',
  ].join('\n');
  assert.deepEqual(parseReview(text), [
    {
      heading: 'abc1234 — 제목',
      items: [
        { kind: 'location', location: 'src/a.ts:2-3', code: 'const a = 1;', memos: [{ kind: 'memo', text: '위치 메모' }] },
        { kind: 'memo', text: '섹션 메모' },
      ],
    },
    { heading: 'HEAD (def5678) — 다른', items: [{ kind: 'memo', text: '메모만' }] },
  ]);
});

test('parseReview: 코드 펜스 안의 ##, ###, - 줄은 구조로 읽지 않는다', () => {
  const text = '## k\n\n### `a.md:1-4`\n\n````markdown\n## 가짜 섹션\n### 가짜 위치\n- 가짜 메모\n```\n````\n\n- 진짜\n';
  const [section] = parseReview(text);
  assert.equal(parseReview(text).length, 1);
  assert.deepEqual(section.items, [
    { kind: 'location', location: 'a.md:1-4', code: '## 가짜 섹션\n### 가짜 위치\n- 가짜 메모\n```', memos: [{ kind: 'memo', text: '진짜' }] },
  ]);
});

test('parseReview: 직접 쓴 문단은 무시하고, 메모 바로 아래 줄은 그 메모에 붙인다', () => {
  const text = '# 제목\n\n- 섹션 전 메모\n\n## k\n\n아무 문단\n\n- 첫 줄\n  이어 쓴 줄\n* 별표 메모\n\n### 백틱 없는 위치\n- 위치 메모 1\n- 위치 메모 2\n\n- 섹션 메모\n';
  assert.deepEqual(parseReview(text), [
    {
      heading: 'k',
      items: [
        { kind: 'memo', text: '첫 줄\n이어 쓴 줄' },
        { kind: 'memo', text: '별표 메모' },
        { kind: 'location', location: '백틱 없는 위치', code: '', memos: [{ kind: 'memo', text: '위치 메모 1' }, { kind: 'memo', text: '위치 메모 2' }] },
        { kind: 'memo', text: '섹션 메모' },
      ],
    },
  ]);
});

test('parseReview: 빈 파일과 제목만 있는 파일은 빈 목록, CRLF도 읽는다', () => {
  assert.deepEqual(parseReview(''), []);
  assert.deepEqual(parseReview('# 커밋 검증 메모\n'), []);
  assert.deepEqual(parseReview('## k\r\n\r\n- 메모\r\n'), [{ heading: 'k', items: [{ kind: 'memo', text: '메모' }] }]);
});

test('parseReview: planInsertion으로 쌓은 본문을 그대로 읽는다(왕복)', () => {
  let text = '# 커밋 검증 메모\n';
  text = apply(text, withCode);
  text = apply(text, { sectionKey: 'abc1234', subject: '', memo: '선택 없는 메모' });
  text = apply(text, { ...withCode, location: 'src/b.ts:1', code: 'x\n', memo: '둘째 위치' });
  text = apply(text, { sectionKey: 'HEAD (def5678)', subject: 'HEAD 제목', memo: 'HEAD 메모' });
  assert.deepEqual(parseReview(text), [
    {
      heading: 'abc1234 — Provider 선택 추가',
      items: [
        { kind: 'location', location: 'src/a.ts:42-48', code: 'if (prev) setProvider(prev)', memos: [{ kind: 'memo', text: '복원되면 좋겠어' }] },
        { kind: 'memo', text: '선택 없는 메모' },
        { kind: 'location', location: 'src/b.ts:1', code: 'x', memos: [{ kind: 'memo', text: '둘째 위치' }] },
      ],
    },
    { heading: 'HEAD (def5678) — HEAD 제목', items: [{ kind: 'memo', text: 'HEAD 메모' }] },
  ]);
});
