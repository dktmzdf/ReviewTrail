# Implementation Plan: 커밋 리뷰 메모 — V2 (사이드바와 보관)

Source spec: [`vscode-commit-review-extension.md`](../vscode-commit-review-extension.md) (V2)
V1 계획과 작업 기록: [`v1-plan.md`](v1-plan.md), [`v1-todo.md`](v1-todo.md)

## Overview

hook과 프롬프트 복사를 걷어 내고, Activity Bar 사이드바에 `REVIEW.md` 메모를 섹션 → 위치 → 메모 트리로 보여 준다. 사이드바 제목 줄의 버튼 하나로 `REVIEW.md`를 `ReviewArchive/`에 보관한다. 버전은 0.3.0.

## Architecture Decisions

- **`REVIEW.md`가 유일한 원본이다.** 사이드바는 파일을 파싱해 보여 주기만 한다. 별도 상태나 저장소를 두지 않아서, 직접 편집과 사이드바가 어긋날 일이 없다.
- **파서는 `reviewFile.ts`의 순수 함수(`parseReview`)로 둔다.** 생성 규칙(`formatEntry`, `findSection`)과 같은 파일에 두어 코드 펜스 처리 규칙을 공유한다. 생성 → 파싱 왕복 테스트로 둘이 어긋나지 않게 묶는다.
- **트리 provider(`memoTree.ts`)는 얇게 둔다.** 파싱 결과를 `TreeItem`으로 바꾸고, 갱신 이벤트를 내는 일만 한다.
- **갱신은 디스크 기준이다.** `FileSystemWatcher`와 저장 이벤트로 다시 읽는다. 저장하지 않은 편집까지 따라가면 입력할 때마다 파싱해야 하고, 보관 결과(디스크)와 화면이 달라질 수 있다.
- **보관은 기존 `handOff` 흐름을 재사용한다.** 저장 → 이름 계산 → `renameFile`은 그대로 두고, 클립보드 복사만 뺀다. 명령 ID는 `commitReview.archive`로 바꾼다.
- **활성화는 암묵적 이벤트에 맡긴다.** 뷰를 열거나 명령을 실행하면 켜진다. hook 갱신이 사라졌으니 `onStartupFinished`는 필요 없다.

## Task List

### Phase 1: 걷어 내기
- [x] Task 1: hook·프롬프트 복사 제거, `리뷰 보관`으로 이름 변경, 0.3.0

### Phase 2: 사이드바
- [x] Task 2: `parseReview` 파서와 단위 테스트
- [x] Task 3: 사이드바 트리, 갱신, 빈 상태
- [x] Task 4: 사이드바 보관 버튼

### Checkpoint: 사이드바
- [ ] `npm test` 통과, F5에서 사이드바·보관 동작 확인

### Phase 3: 검증과 문서
- [x] Task 5: 통합 검증 갱신
- [ ] Task 6: README(영문·한국어)와 검증 기록

### Checkpoint: 완료
- [ ] Spec Success Criteria 1~12 충족, 사용자 리뷰

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| 사용자가 `REVIEW.md`를 형식 밖으로 고쳐 파서가 깨짐 | Med | 모르는 줄은 무시하거나 앞 메모 tooltip에 붙인다. 이상한 입력 단위 테스트를 둔다 |
| Activity Bar 아이콘이 안 보이거나 테마에서 깨짐 | Low | 단색 SVG(`currentColor`)를 쓰고 수동 확인한다 |
| 통합 검증에서 트리 내용을 읽을 공식 API가 없음 | Med | `activate`가 테스트용으로 provider를 돌려준다 |
| `FileSystemWatcher`가 저장소 밖 파일이나 일부 환경에서 이벤트를 놓침 | Low | 저장 이벤트와 명령 실행 후 직접 refresh를 함께 쓴다 |

## Open Questions

없음.
