# Implementation Plan: 커밋 리뷰 메모 확장 — V1

Source spec: `vscode-commit-review-extension.md`

## Overview

VS Code 확장으로 코드를 선택하고 한 줄 메모를 적으면 저장소 루트의 `REVIEW.md`에 커밋 섹션, 파일·라인, 코드, 메모를 추가한다. 리뷰를 넘길 때는 확장 명령(A)이나 Codex·Claude Code의 `UserPromptSubmit` hook(B)이 `REVIEW.md`를 `ReviewArchive/<YYYY-MM-DD_HHmmss>.md`로 옮긴다. 순수 로직은 `node:test`로 단위 테스트하고, VS Code 연동은 Extension Development Host에서 수동으로 검증한다.

## Architecture Decisions

- **순수 로직과 vscode 연동 분리.** `reviewFile.ts`(항목 문자열, 삽입 위치)와 `archive.ts`(아카이브 경로 규칙)는 `vscode`를 import하지 않는다. 그래서 `@vscode/test-electron` 없이 `node --test`로 바로 테스트할 수 있고, hook도 `archive.ts`를 그대로 쓴다.
- **아카이브 규칙은 한 곳에만 둔다.** 확장과 hook이 같은 이름 규칙을 지켜야 하므로 `archiveTargetPath(root, now, exists)` 하나를 공유한다. 실제 이동 방식은 다르다. 확장은 `WorkspaceEdit.renameFile`을 써서 열린 편집기가 새 경로를 따라가게 하고, hook은 `fs.renameSync`를 쓴다.
- **커밋 조회는 내장 Git API를 쓴다.** 확장은 `vscode.extensions.getExtension('vscode.git').exports.getAPI(1)`로 저장소를 찾고 `repository.getCommit(ref)`로 해시와 제목을 얻는다. git CLI를 직접 호출하지 않는다. hook은 vscode가 없으므로 `git rev-parse --show-toplevel`만 `execFileSync`로 실행한다.
- **커밋 문서 판별 순서.** (1) 활성 탭이 `TabInputTextDiff`이면 `modified` URI를 쓰고, 아니면 활성 편집기 문서 URI를 쓴다. (2) `git:`·`gitlens:`이면 query JSON의 `ref`를 쓰고, `ref`가 비었거나 `~`(index)면 HEAD 모드로 처리한다. (3) `file:`이면 HEAD 모드로 처리한다. (4) 그 밖의 scheme은 오류 메시지를 보여 준다. `git:`·`gitlens:` URI의 `path`는 실제 파일의 절대 경로이므로 `Uri.file(uri.path)`로 저장소를 찾고 상대 경로를 계산한다.
- **`REVIEW.md` 쓰기는 `WorkspaceEdit`을 쓴다.** `workspace.openTextDocument`로 문서를 열고, 계산한 오프셋에 삽입한 뒤 `document.save()`한다. 편집기에 저장 안 된 사용자 편집이 있어도 그 버퍼 위에 삽입하므로 내용이 유실되지 않는다. 파일이 없으면 먼저 `# 커밋 검증 메모\n`으로 만든다.
- **트리거 문구는 `TRIGGERS` 배열 하나에 모은다.** OpenSpec 밖의 명령을 추가할 때 한 줄만 고치면 된다. 설정 파일로 바꾸는 건 V2다.
- **Hook은 실행 파일 하나를 두 하네스가 공유한다.** `node <이 저장소>/out/hook.js`를 Claude Code와 Codex에 같은 명령으로 등록한다. 입출력 형식이 같다(spec의 Tech Stack 참고).

## Dependency Graph

```
Task 1 프로젝트 골격 (package.json, tsconfig, 빈 activate, 테스트 러너)
  ├── Task 2 reviewFile.ts (순수: 항목 생성·삽입 위치) ──┐
  │                                                     ├── Task 3 메모 추가 명령 (commitContext.ts + extension.ts)
  │                                                     │
  └── Task 4 archive.ts (순수: 아카이브 경로) ───────────┼── Task 5 리뷰 넘기기 명령
                                                        └── Task 6 hook.ts
                                                               └── Task 7 hook 등록 (Claude Code, Codex)
Task 3, 5, 7 ── Task 8 README·수동 검증 기록·vsix 패키징
```

## Task List

자세한 내용은 `tasks/todo.md`에 있다.

### Phase 1: 메모 추가 (핵심 흐름)
- [x] Task 1: 프로젝트 골격
- [x] Task 2: `REVIEW.md` 항목 생성과 삽입 위치 (순수 로직)
- [x] Task 3: `리뷰 메모 추가` 명령 (diff·일반 파일·선택 없음)

### Checkpoint 1: 메모 추가
- [ ] `npm test` 통과, `npm run compile` 오류 없음
- [ ] Spec Success Criteria 1~5를 Extension Development Host에서 확인
- [ ] 사용자 리뷰 후 진행

### Phase 2: 넘기기 (A·B)
- [x] Task 4: 아카이브 경로 규칙 (순수 로직)
- [x] Task 5: `리뷰 넘기기` 명령
- [x] Task 6: `UserPromptSubmit` hook 스크립트
- [ ] Task 7: Claude Code·Codex hook 등록과 동작 확인

### Checkpoint 2: 넘기기
- [ ] `npm test` 통과
- [ ] Spec Success Criteria 6~8 확인
- [ ] 사용자 리뷰 후 진행

### Phase 3: 마무리
- [ ] Task 8: README, 수동 검증 기록, vsix 패키징

### Checkpoint 3: 완료
- [ ] Spec Success Criteria 1~10 모두 충족
- [ ] 사용자 최종 리뷰

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| GitLens의 `ref`가 짧은 해시라 `repository.getCommit`이 못 찾음 | Med | Task 3에서 GitLens diff로 가장 먼저 확인한다. 실패하면 `git rev-parse <ref>`로 전체 해시를 구하는 대체 경로를 넣는다. |
| Source Control Graph의 multi-diff에서 왼쪽 창을 선택하면 부모 해시가 기록됨 | Low | spec의 Known Limitations로 받아들였다. README에 적는다. |
| Codex 사용자 수준 hook 등록 위치를 모름 | Med | Task 7에서 공식 문서나 `codex` 동작으로 확인한다. 확인 전에는 Codex 설정을 건드리지 않는다. |
| 대화 중 트리거 문구를 언급만 해도 아카이브됨 | Low | 의도한 동작이다. 아카이브는 덮어쓰지 않고 이동만 하므로 데이터는 사라지지 않는다. |
| hook이 `node`를 찾지 못함 | Low | 등록할 때 `node` 절대 경로를 쓰는 방법을 README에 안내한다. |
| 저장 안 된 `REVIEW.md` 버퍼가 아카이브 뒤 되살아남 | Low | Known Limitations로 받아들였다. 확장의 A 명령은 옮기기 전에 저장한다. |

## Parallelization

Task 2와 Task 4는 서로 독립된 순수 모듈이라 병렬로 할 수 있다. 다만 둘 다 작아서 순서대로 하는 편이 단순하다.

## Open Questions

- Codex 사용자 수준 hook 등록 위치. Task 7에서 해결한다.
