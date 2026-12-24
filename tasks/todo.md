# 작업 목록: V2 (사이드바와 보관)

계획: [`plan.md`](plan.md). Spec: [`vscode-commit-review-extension.md`](../vscode-commit-review-extension.md) V2.

## Task 1: hook·프롬프트 복사 제거, `리뷰 보관`으로 이름 변경, 0.3.0

**Description:** 에이전트 연동 코드를 모두 지우고, `리뷰 넘기기`를 클립보드 없이 파일만 옮기는 `리뷰 보관`(`commitReview.archive`)으로 바꾼다.

**Acceptance criteria:**
- [x] `src/hook.ts`, `src/hookInstall.ts`와 테스트, `installHook` 명령, `refreshHooks`, `onStartupFinished`, `handOffPrompt`가 없다
- [x] `commitReview.archive`가 `REVIEW.md`를 `ReviewArchive/…`로 옮기고 클립보드를 건드리지 않는다
- [x] nls·l10n 번들에 쓰지 않는 키가 없다(l10n 테스트 통과), 버전 0.3.0

**Verification:**
- [x] `npm test` 통과
- [x] `grep -rn "hook" src package.json`에 남은 참조 없음

**Dependencies:** None

**Files likely touched:** `src/extension.ts`, `package.json`, `package.nls*.json`, `l10n/bundle.l10n.ko.json`, `src/hook.ts`·`src/hookInstall.ts`·테스트(삭제)

**Estimated scope:** M

## Task 2: `parseReview` 파서와 단위 테스트

**Description:** `REVIEW.md` 본문을 섹션 → 위치(코드 포함) → 메모 구조로 읽는 순수 함수를 `reviewFile.ts`에 추가한다.

**Acceptance criteria:**
- [x] 섹션·위치·메모 세 단계와 위치 없는 메모를 읽는다
- [x] 코드 펜스 안의 `##`·`###`·`-` 줄을 구조로 읽지 않는다
- [x] 직접 쓴 문단·이어지는 줄, 빈 파일, 제목만 있는 파일에서 오류 없이 동작한다
- [x] `planInsertion`으로 만든 본문을 파싱하면 넣은 항목이 그대로 나온다(왕복)

**Verification:**
- [x] `npm test` 통과

**Dependencies:** None

**Files likely touched:** `src/reviewFile.ts`, `src/test/reviewFile.test.ts`

**Estimated scope:** S

## Task 3: 사이드바 트리, 갱신, 빈 상태

**Description:** Activity Bar 컨테이너와 트리 뷰를 추가하고, 현재 루트의 `REVIEW.md`를 파싱해 보여 준다. 파일 변경·저장·작업 폴더 변경 때 다시 읽는다.

**Acceptance criteria:**
- [x] 섹션(`git-commit`) → 위치(`file-code`, tooltip에 코드) → 메모(`note`, tooltip에 전체 문장)가 펼친 상태로 보인다
- [x] 메모 추가, 직접 편집 후 저장, 파일 삭제 때 트리가 바뀐다
- [x] `REVIEW.md`가 없거나 메모가 없으면 `viewsWelcome` 안내가 보인다

**Verification:**
- [x] `npm test` 통과
- [x] Manual: F5에서 사이드바 확인

**Dependencies:** Task 2

**Files likely touched:** `src/memoTree.ts`(새 파일), `src/extension.ts`, `package.json`, `package.nls*.json`, `media/review.svg`

**Estimated scope:** M

## Task 4: 사이드바 보관 버튼

**Description:** 뷰 제목 줄에 `archive` 아이콘 버튼으로 `commitReview.archive`를 붙인다. `REVIEW.md`가 있을 때만 보인다.

**Acceptance criteria:**
- [x] 버튼을 누르면 보관되고 트리가 빈 상태로 바뀐다
- [x] `REVIEW.md`가 없으면 버튼이 숨겨진다(context key `commitReview.hasReview`)

**Verification:**
- [x] Manual: F5에서 버튼 표시·숨김과 보관 확인

**Dependencies:** Task 1, Task 3

**Files likely touched:** `package.json`, `src/extension.ts`, `src/memoTree.ts`

**Estimated scope:** S

## Checkpoint: 사이드바
- [x] `npm test` 통과
- [ ] F5에서 메모 추가 → 사이드바 표시 → 보관 → 빈 상태 흐름 확인
- [ ] 사용자 리뷰 후 진행

## Task 5: 통합 검증 갱신

**Description:** 통합 검증에서 넘기기·클립보드 검사를 보관 검사로 바꾸고, 사이드바 트리 내용을 검사한다.

**Acceptance criteria:**
- [x] 메모 추가 후 provider의 트리가 섹션 → 위치 → 메모로 나온다
- [x] 보관 후 클립보드가 그대로이고 트리가 비어 있다
- [x] 세 작업 폴더(커밋 저장소, Git 아닌 폴더, 커밋 없는 저장소) 모두 통과

**Verification:**
- [x] `xvfb-run -a npm run test:vscode` 통과

**Dependencies:** Task 4

**Files likely touched:** `src/integration/suite.ts`, `src/extension.ts`(테스트용 export)

**Estimated scope:** S

## Task 6: README(영문·한국어)와 검증 기록

**Description:** hook 절을 지우고 사이드바 사용법을 넣는다. 한국어 문서의 검증 기록을 V2 기준으로 바꾼다.

**Acceptance criteria:**
- [ ] 두 README에 hook·트리거·`$openspec-explore` 언급이 없다
- [ ] 사이드바와 보관 버튼 사용법이 있다
- [ ] 검증 기록이 Spec Success Criteria 1~12 기준이다

**Verification:**
- [ ] `grep -n "hook\|openspec" README.md docs/README.ko.md` 결과 없음

**Dependencies:** Task 5

**Files likely touched:** `README.md`, `docs/README.ko.md`

**Estimated scope:** S

## Checkpoint: 완료
- [ ] Spec Success Criteria 1~12 충족
- [ ] 0.3.0 vsix 패키징
- [ ] 사용자 최종 리뷰
