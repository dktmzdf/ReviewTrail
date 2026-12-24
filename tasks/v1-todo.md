# Tasks: 커밋 리뷰 메모 확장 — V1

Source: `tasks/plan.md`, spec `vscode-commit-review-extension.md`

## Phase 1: 메모 추가

### Task 1: 프로젝트 골격

**Description:** 확장이 빌드되고, 명령 두 개(`리뷰 메모 추가`, `리뷰 넘기기`)가 Command Palette에 보이고, `node:test` 러너가 도는 최소 골격을 만든다. 명령 본문은 아직 비어 있다.

**Acceptance criteria:**
- [x] `package.json`에 명령 두 개와 편집기 우클릭 메뉴(`editor/context`, 선택 여부와 무관)가 등록되어 있다.
- [x] `engines.vscode`가 `^1.138.0`이고, devDependencies는 `typescript`, `@types/vscode`, `@types/node`뿐이다.
- [x] `npm test`가 빈 테스트 하나로 통과한다.

**Verification:**
- [x] Build: `npm install && npm run compile`
- [x] Tests: `npm test`
- [x] Manual: F5로 Extension Development Host를 열고 Command Palette에서 명령 두 개가 보이는지 확인

**Dependencies:** None

**Files likely touched:** `package.json`, `tsconfig.json`, `src/extension.ts`, `src/test/smoke.test.ts`, `.vscode/launch.json`

**Estimated scope:** M

---

### Task 2: `REVIEW.md` 항목 생성과 삽입 위치 (순수 로직)

**Description:** 섹션 키, 제목, 위치, 코드, 메모를 받아 `REVIEW.md`에 넣을 문자열과 삽입 오프셋을 계산하는 순수 함수를 만든다. spec의 `REVIEW.md` 형식 규칙을 그대로 따른다.

**Acceptance criteria:**
- [x] 빈 파일, 기존 섹션 끝에 추가, 파일 끝에 새 섹션 추가를 처리한다. 섹션은 `## <키> `로 시작하는 줄로 찾는다.
- [x] 선택이 없으면 메모 줄만 만든다. 라인 범위는 `:42` 또는 `:42-48` 형식이다.
- [x] 코드 펜스 길이는 코드 안 최장 연속 백틱 + 1(최소 3)이다.

**Verification:**
- [x] Tests: `npm test` (`src/test/reviewFile.test.ts`)
- [x] Build: `npm run compile`

**Dependencies:** Task 1

**Files likely touched:** `src/reviewFile.ts`, `src/test/reviewFile.test.ts`

**Estimated scope:** S

---

### Task 3: `리뷰 메모 추가` 명령

**Description:** 활성 탭과 편집기에서 커밋 키, 파일 경로, 라인, 코드를 판별하고, 입력창으로 메모를 받아 `WorkspaceEdit`으로 `REVIEW.md`에 넣은 뒤 저장한다. 판별 순서는 `tasks/plan.md`의 Architecture Decisions를 따른다. GitLens diff부터 먼저 확인한다(가장 위험한 부분).

**Acceptance criteria:**
- [x] 커밋 diff(`git:`, `gitlens:`)에서는 그 커밋의 짧은 해시와 제목으로 섹션을 만든다. 왼쪽 창을 선택해도 같은 커밋으로 들어간다(`TabInputTextDiff`인 경우).
- [x] 일반 파일과 staged diff에서는 `HEAD (<짧은 해시>)` 섹션에 들어가고, 선택 없이 실행하면 메모 줄만 들어간다.
- [x] Esc나 빈 입력이면 파일이 바뀌지 않는다. 저장 안 된 `REVIEW.md` 편집 내용이 유실되지 않는다.

**Verification:**
- [x] Tests: `npm test`
- [x] Build: `npm run compile`
- [x] Manual: Extension Development Host에서 Spec Success Criteria 1~5를 차례로 실행

**Dependencies:** Task 2

**Files likely touched:** `src/commitContext.ts`, `src/extension.ts`, `src/git.d.ts`(내장 Git API 타입 중 필요한 부분만)

**Estimated scope:** M

---

### Checkpoint 1: 메모 추가
- [x] `npm test` 통과, `npm run compile` 오류 없음
- [x] Spec Success Criteria 1~5 확인 (Xvfb에서 diff 왼쪽 창, GitLens 포함)
- [ ] 사용자 리뷰 후 진행

## Phase 2: 넘기기 (A·B)

### Task 4: 아카이브 경로 규칙 (순수 로직)

**Description:** 저장소 루트, 현재 시각, 파일 존재 확인 함수를 받아 `ReviewArchive/YYYY-MM-DD_HHmmss.md` 경로를 돌려주는 함수를 만든다. 같은 이름이 있으면 `_2`, `_3`…을 붙인다.

**Acceptance criteria:**
- [x] 로컬 시간 기준 이름 형식이 spec과 같다(0으로 채운 두 자리 월·일·시·분·초).
- [x] 같은 이름이 있으면 접미사를 붙이고, 기존 경로를 절대 반환하지 않는다.

**Verification:**
- [x] Tests: `npm test` (`src/test/archive.test.ts`)

**Dependencies:** Task 1

**Files likely touched:** `src/archive.ts`, `src/test/archive.test.ts`

**Estimated scope:** XS

---

### Task 5: `리뷰 넘기기` 명령

**Description:** `REVIEW.md`가 열려 있고 저장 안 된 편집이 있으면 먼저 저장한다. 그다음 `WorkspaceEdit.renameFile`로 아카이브 경로로 옮기고, spec의 프롬프트 문구를 클립보드에 넣는다.

**Acceptance criteria:**
- [x] 실행 후 루트에 `REVIEW.md`가 없고, `ReviewArchive/<시간>.md`에 같은 내용이 있다.
- [x] 클립보드에 아카이브 경로가 든 `$openspec-explore` 프롬프트가 들어가고, 완료 메시지가 보인다.
- [x] `REVIEW.md`가 없으면 안내 메시지만 보이고 아무것도 바뀌지 않는다.

**Verification:**
- [x] Build: `npm run compile`
- [x] Manual: Spec Success Criteria 6 실행

**Dependencies:** Task 3, Task 4

**Files likely touched:** `src/extension.ts`

**Estimated scope:** S

---

### Task 6: `UserPromptSubmit` hook 스크립트

**Description:** stdin JSON의 `prompt`와 `cwd`를 읽어, `TRIGGERS` 중 하나가 있고 저장소 루트에 `REVIEW.md`가 있으면 아카이브로 옮기고 `hookSpecificOutput.additionalContext`로 경로를 알린다. 어떤 경우에도 exit 0으로 끝낸다.

**Acceptance criteria:**
- [x] `TRIGGERS`는 spec 표의 9개 문구를 담은 배열 하나다.
- [x] 트리거가 없거나, `REVIEW.md`가 없거나, `cwd`가 저장소 밖이면 아무 출력도 하지 않는다.
- [x] 옮기다 실패하면 실패 이유를 `additionalContext`로 알리고 `REVIEW.md`는 그대로 둔다.

**Verification:**
- [x] Tests: `npm test` (`src/test/hook.test.ts`, 임시 git 저장소에서 실행)
- [x] Manual: `echo '{"prompt":"$openspec-explore 보자","cwd":"<테스트 저장소>"}' | node out/hook.js`

**Dependencies:** Task 4

**Files likely touched:** `src/hook.ts`, `src/test/hook.test.ts`

**Estimated scope:** S

---

### Task 7: Claude Code·Codex hook 등록과 동작 확인

**Description:** Codex 사용자 수준 hook 등록 위치를 공식 문서나 실제 동작으로 확인한다. 두 하네스의 등록 예시를 README에 적고, 실제 설정 파일(`~/.claude/settings.json`, Codex 설정)은 사용자 승인을 받은 뒤에만 수정한다.

**Acceptance criteria:**
- [x] Codex hook 등록 위치를 근거(문서 링크나 실행 결과)와 함께 README에 적는다.
- [ ] Claude Code와 Codex에서 각각 트리거 프롬프트를 입력하면 `REVIEW.md`가 옮겨지고, 에이전트가 경로를 알고 있다. (Claude Code 통과. Codex는 사용자 hook 검사와 `/hooks` 승인 대기)

**Verification:**
- [ ] Manual: Spec Success Criteria 7을 두 하네스에서 실행

**Dependencies:** Task 6

**Files likely touched:** `README.md`, (승인 후) `~/.claude/settings.json`, Codex hook 설정 파일

**Estimated scope:** S

---

### Checkpoint 2: 넘기기
- [x] `npm test` 통과
- [ ] Spec Success Criteria 6~8 확인
- [ ] 사용자 리뷰 후 진행

## Phase 3: 마무리

### Task 8: README, 수동 검증 기록, vsix 패키징

**Description:** 로컬 실행 방법, 설치 방법, hook 등록, Known Limitations, Success Criteria 1~8의 수동 검증 결과를 README에 정리한다. vsix 패키징은 `npx @vscode/vsce`를 내려받으므로 실행 전에 사용자 승인을 받는다.

**Acceptance criteria:**
- [x] README만 보고 빌드, 설치, hook 등록까지 할 수 있다.
- [x] Success Criteria 1~8 각각에 대해 실행한 날짜와 결과(통과/실패, 실패 이유)가 기록되어 있다.

**Verification:**
- [x] Tests: `npm test`
- [x] Manual: README 절차대로 새로 빌드하고 설치해서 메모 추가부터 아카이브까지 한 번 실행 (설치본 사본으로 통합 검증 통과)

**Dependencies:** Task 3, Task 5, Task 7

**Files likely touched:** `README.md`, `package.json`(패키징 메타데이터)

**Estimated scope:** S

---

### Checkpoint 3: 완료
- [ ] Spec Success Criteria 1~10 모두 충족
- [ ] 사용자 최종 리뷰
