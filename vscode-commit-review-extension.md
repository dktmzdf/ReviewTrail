# Spec: 커밋 리뷰 메모 확장 — V1

## Objective

커밋과 코드를 리뷰하면서 떠오른 생각을, 커밋 해시를 복사하지 않고 한 번에 `REVIEW.md`에 남긴다. 리뷰가 끝나면 그 파일을 `ReviewArchive/`에 시간 이름으로 보관하고 `$openspec-explore`에 넘겨 관련 코드·spec과 대조한 뒤 변경을 결정한다.

- **사용자:** 혼자 쓰는 개발자. diff 화면과 일반 파일 양쪽에서 리뷰한다.
- **핵심 불편:** 커밋 해시를 복사해 메모에 붙이는 일.
- **기록 목적:** `REVIEW.md`와 `ReviewArchive/`를 Git에 커밋해서, 나중에 "어떤 문제 때문에 이렇게 바꿨는지" 이력으로 추적한다.

### 사용 흐름

1. diff 화면이나 일반 파일에서 코드를 드래그해 선택한다(선택 없이도 가능).
2. 우클릭 메뉴나 Command Palette에서 **리뷰 메모 추가**를 실행한다.
3. 화면 위 입력창에 메모를 한 줄 적고 Enter를 누른다.
4. 확장이 저장소 루트의 `REVIEW.md`에 커밋 섹션, 파일·라인, 코드 블록, 메모를 추가하고 저장한다. Git 저장소가 아니면 작업 폴더 루트의 `REVIEW.md`에 해시 없이 추가한다.
5. 메모 수정·삭제는 `REVIEW.md`를 직접 편집한다. 여러 줄 메모가 필요하면 거기서 이어 쓴다.
6. 리뷰를 넘길 때는 둘 중 하나를 쓴다.
   - **A. 확장 명령 `리뷰 넘기기`:** `REVIEW.md`를 `ReviewArchive/<YYYY-MM-DD_HHmmss>.md`로 옮기고, 그 경로가 들어간 `$openspec-explore` 프롬프트를 클립보드에 복사한다. Codex나 Claude Code에 붙여넣기만 하면 된다.
   - **B. Hook:** Codex나 Claude Code에서 OpenSpec 작업을 시작하는 프롬프트를 입력하면 `UserPromptSubmit` hook이 같은 방식으로 옮기고, 옮긴 경로를 에이전트 컨텍스트에 넣는다. 트리거 문구는 아래 표와 같다.
   - A로 이미 옮겼다면 루트에 `REVIEW.md`가 없으므로 B는 아무것도 하지 않는다.

### 커밋 해시 규칙

| 리뷰 위치 | 섹션 키 | 예 |
|---|---|---|
| 커밋 diff 화면 (`git:`, `gitlens:` 문서) | 그 커밋의 짧은 해시 | `## abc1234 — Provider 선택 추가` |
| 일반 파일 (`file:` 문서) | `HEAD (<HEAD 짧은 해시>)` | `## HEAD (def5678) — 최근 커밋 제목` |
| 스테이징 diff 등 커밋이 아닌 ref(index) | 일반 파일과 같음 | `## HEAD (def5678) — …` |
| Git 저장소 밖, 커밋이 없는 저장소, Git 확장이 꺼진 경우 | `커밋 미지정` | `## 커밋 미지정` |

- diff 화면에서는 왼쪽(이전 버전)을 선택해도 오른쪽(modified) 문서의 커밋을 쓴다. 활성 탭이 `TabInputTextDiff`이면 `modified` URI를 기준으로 판단한다.
- `git:` URI는 query JSON의 `ref`를 쓴다(code-oss 1.138.0과 공식 빌드 1.151.1 내장 git 확장의 `toGitUri`에서 확인). `ref`가 `""`(작업 트리), `~`(index), `HEAD`이면 커밋이 아니므로 HEAD 모드로 처리한다. `gitlens:` URI도 query JSON에 `ref`가 있다(GitLens 19.8.0에서 확인). 짧은 ref일 수 있으므로 내장 Git API로 실제 커밋을 조회해 해시와 제목을 얻는다.
- 짧은 해시는 7자다. 제목은 커밋 subject 첫 줄이다.

### `REVIEW.md` 형식

````markdown
# 커밋 검증 메모

## abc1234 — 대시보드에서 Provider 선택 추가

### `src/dashboard/provider.ts:42-48`

```ts
if (prev) setProvider(prev)
```

- 이전 Provider로 되돌렸을 때 모델 선택이 복원되면 좋겠어.

- 설정창의 중복 안내 문구는 빼고 싶어.

## HEAD (def5678) — 첫 실행 흐름 정리

### `src/onboarding/start.ts:10-12`

```ts
openModelSettings()
```

- 첫 실행 때 모델 설정 화면으로 진입하는 흐름을 같이 검토하고 싶어.
````

- 같은 섹션 키가 이미 있으면 그 섹션 끝(다음 `## ` 직전)에 추가한다. 없으면 파일 끝에 새 섹션을 만든다. 섹션은 `## <키> `로 시작하는 줄로 찾으므로, 사용자가 제목 뒷부분을 고쳐도 해시가 남아 있으면 계속 찾는다.
- 선택이 없으면 `###` 위치 줄과 코드 블록 없이 메모 줄만 추가한다.
- 라인 범위는 1부터 센다. 선택 끝이 다음 줄 0열이면 그 줄은 넣지 않는다. 한 줄이면 `:42`로 적는다.
- 코드 펜스 길이는 선택한 코드 안에서 가장 긴 연속 백틱보다 1 길게 한다(최소 3). 언어 태그는 문서의 `languageId`를 쓴다.
- 여러 영역을 선택했으면 기본 선택(primary selection)만 쓴다.
- 파일이 없으면 `# 커밋 검증 메모` 제목으로 새로 만든다.

### `$openspec-explore`에 넘길 프롬프트

A가 클립보드에 넣는 문구다. `<경로>`는 아카이브된 파일의 저장소 기준 경로로 바뀐다.

> `$openspec-explore` `<경로>`의 검증 메모를 읽고 관련 코드와 OpenSpec spec을 함께 보자. 각 항목의 현재 동작과 원하는 동작을 정리하고, 의도가 애매한 항목은 나한테 물어봐 줘.

B의 hook 트리거 문구. 프롬프트 어디에 있든 하나라도 포함되면 동작한다.

| 작업 | Codex | Claude Code |
|---|---|---|
| explore | `$openspec-explore` | `/openspec-explore`, `/opsx:explore` |
| propose | `$openspec-propose` | `/openspec-propose`, `/opsx:propose` |
| apply | `$openspec-apply-change` | `/openspec-apply-change`, `/opsx:apply` |

B의 hook이 넣는 컨텍스트:

> 검증 메모 `REVIEW.md`를 `<경로>`로 옮겼다. 이 파일을 이번 작업의 검증 메모로 읽어라.

### 아카이브 규칙 (A·B 공통)

- 대상: 저장소 루트의 `REVIEW.md`. 확장은 Git 확장이 아는 저장소 루트를, hook은 `git rev-parse --show-toplevel` 결과를 쓴다. Git 저장소 밖이면 확장은 작업 폴더 루트를 쓰고, hook은 아무것도 하지 않는다.
- 이름: 로컬 시간 기준 `ReviewArchive/YYYY-MM-DD_HHmmss.md`. 폴더가 없으면 만든다.
- 같은 이름이 이미 있으면 `_2`, `_3`…을 붙인다. 기존 아카이브는 절대 덮어쓰지 않는다.
- 이 규칙은 한 모듈(`src/archive.ts`)에만 두고 확장과 hook이 같이 쓴다.

## Tech Stack

- TypeScript 5.9, VS Code Extension API. `engines.vscode`는 `^1.138.0`이다. 로컬에 설치된 code-oss 1.138.0과 공식 빌드 1.151.1에서 검증한다.
- 커밋 조회는 내장 Git 확장 API(`vscode.git`의 `getAPI(1)`)를 쓴다. 새 런타임 의존성은 추가하지 않는다.
- devDependencies: `typescript`, `@types/vscode`, `@types/node`만 쓴다.
- Hook: Node.js 스크립트(`out/hook.js`). Claude Code와 Codex(`codex-cli 0.179.0`)가 같은 입출력 형식을 쓴다.
  - 입력: stdin JSON의 `prompt`, `cwd`.
  - 출력: `{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"…"}}`.
  - 등록 위치: Claude Code는 `~/.claude/settings.json`의 `hooks`, Codex는 `~/.codex/hooks.json`(`CODEX_HOME`이 없을 때). 근거: [Codex Hooks 문서](https://developers.openai.com/codex/hooks), 로컬 ponytail 플러그인의 `claude-codex-hooks.json`과 `ponytail-runtime.js`.

## Commands

```
설치:      npm install
빌드:      npm run compile        # tsc -p .
감시 빌드: npm run watch          # tsc -watch -p .
테스트:    npm test               # npm run compile && node --test "out/test/**/*.test.js"
통합 검증: VSCODE_BIN=<VS Code Electron 실행 파일> npm run test:vscode
실행:      VS Code에서 이 폴더를 열고 F5 → Extension Development Host
패키징:    npx @vscode/vsce package  (실행 전 확인 필요: 일회성 도구 다운로드)
```

## Project Structure

```
package.json            → 명령·메뉴 contribution, 스크립트
tsconfig.json
src/extension.ts        → activate: 명령 두 개 등록, vscode API로 입출력 연결
src/commitContext.ts    → 활성 탭/편집기에서 커밋 키·파일 경로·라인·코드 판별
src/reviewFile.ts       → REVIEW.md 항목 문자열 생성과 섹션 삽입 위치 계산 (vscode 비의존)
src/archive.ts          → 아카이브 경로 규칙 (vscode 비의존, hook과 공유)
src/hook.ts             → Codex/Claude Code UserPromptSubmit hook 진입점
src/test/*.test.ts      → node:test 단위 테스트 (vscode 비의존 모듈만)
README.md               → 로컬 실행, hook 등록 방법, 수동 검증 절차
```

## Code Style

```ts
/** REVIEW.md 본문에서 섹션 키에 해당하는 항목을 넣을 오프셋을 찾는다. 섹션이 없으면 undefined. */
export function findSectionEnd(text: string, sectionKey: string): number | undefined {
  const lines = text.split('\n');
  const start = lines.findIndex(l => l.startsWith(`## ${sectionKey} `));
  if (start < 0) return undefined;
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const endLine = next < 0 ? lines.length : next;
  return lines.slice(0, endLine).join('\n').length;
}
```

- 모든 함수·클래스에 한 줄 설명 주석을 단다. 핵심 규칙(섹션 키, 펜스 길이, 아카이브 이름)에는 이유를 적는다.
- vscode API를 쓰는 코드와 순수 로직(문자열 생성, 경로 규칙)을 분리해, 순수 로직은 `node:test`로 바로 테스트한다.
- 사용자에게 보이는 메시지는 한국어로 쓴다.

## Testing Strategy

- **단위 테스트 (`node:test`):**
  - `reviewFile.ts`: 새 파일, 기존 섹션 추가, 새 섹션 추가, 선택 없음, 백틱 포함 코드, 한 줄과 여러 줄 범위.
  - `archive.ts`: 이름 형식, 같은 이름이 있을 때 접미사.
  - `hook.ts`: 트리거 문구 매칭, `REVIEW.md` 없음, 저장소 밖 `cwd`.
- **통합 검증 (`npm run test:vscode`):** 설치된 VS Code를 `--extensionTestsPath`로 직접 띄워 Success Criteria 1~6을 실제 편집기에서 확인한다. `@vscode/test-electron` 같은 의존성은 추가하지 않는다.
- **수동 검증:** 통합 검증이 다루지 못하는 diff 왼쪽 창 선택, GitLens diff, 실제 Codex·Claude Code hook 동작을 직접 확인하고 README 검증 기록에 남긴다.

## Boundaries

- **Always:**
  - `REVIEW.md`에는 텍스트를 삽입만 한다. 사용자가 편집한 기존 내용을 다시 쓰지 않는다.
  - `REVIEW.md`가 편집기에 열려 있으면 `WorkspaceEdit`으로 넣고 저장한다. 저장하지 않은 사용자 편집을 잃지 않기 위해서다.
  - 아카이브할 때 기존 파일을 덮어쓰지 않는다.
  - hook은 실패해도 프롬프트를 막지 않는다. 항상 exit 0으로 끝내고, 실패하면 그 이유를 컨텍스트로 알린다.
- **Ask first:**
  - 위에 적지 않은 의존성 추가.
  - `~/.claude/settings.json`이나 Codex 설정 파일을 직접 수정하는 일. V1은 README 안내로 사용자가 등록한다.
  - Marketplace 배포.
- **Never:**
  - 확장이나 hook이 `git commit`, `git add`, `git push` 등 Git 상태를 바꾸는 명령을 실행하는 일. 커밋은 사용자나 하네스가 한다.
  - `REVIEW.md`나 아카이브 파일 내용을 삭제하는 일.

## Success Criteria

1. 커밋 diff 화면에서 코드를 선택하고 메모를 추가하면 `## <그 커밋 짧은 해시> — <제목>` 섹션 아래에 파일·라인, 코드, 메모가 들어간다. 왼쪽(이전 버전)을 선택해도 같은 커밋 섹션에 들어간다.
2. 다른 커밋 하나에 같은 방식으로 추가하면 별도 섹션이 생긴다. 같은 커밋에 두 번째 메모를 추가하면 기존 섹션 끝에 붙는다.
3. 일반 파일에서 추가하면 `## HEAD (<HEAD 짧은 해시>) — <제목>` 섹션에 들어간다.
4. 선택 없이 추가하면 메모 줄만 들어간다. 입력창에서 Esc를 누르거나 빈 값이면 파일이 바뀌지 않는다.
5. 커밋 해시를 직접 입력하거나 복사하는 단계가 없다.
6. `리뷰 넘기기`를 실행하면 `REVIEW.md`가 `ReviewArchive/YYYY-MM-DD_HHmmss.md`로 옮겨지고, 그 경로가 든 프롬프트가 클립보드에 들어간다. `REVIEW.md`가 없으면 안내 메시지만 보인다.
7. Codex와 Claude Code에서 각각 트리거 문구(explore·propose·apply 중 하나)가 든 프롬프트를 입력하면 hook이 `REVIEW.md`를 옮기고 에이전트가 옮긴 경로를 안다. `REVIEW.md`가 없거나 트리거 문구가 없으면 hook은 아무 출력도 하지 않는다.
8. 메모 추가부터 아카이브까지 터미널 입력 없이 끝난다(hook 최초 등록은 제외).
9. `npm test`가 통과한다.
10. 구현 코드, 로컬 실행 방법, hook 등록 방법, 1~8의 수동 검증 결과를 README에 함께 남긴다.

## Hook 설치 (V1에 추가)

- 명령 `커밋 리뷰: hook 설치`: 확인을 받은 뒤 `~/.claude/settings.json`과 `~/.codex/hooks.json`(`CODEX_HOME` 우선)에 설치된 확장의 `out/hook.js`를 실행하는 `UserPromptSubmit` hook을 추가하거나 경로를 바꾼다. 기존 항목은 지우지 않고, JSON이 깨진 파일은 건드리지 않는다.
- 설치본(`ExtensionMode.Production`)이 시작될 때 이미 등록된 이 확장의 hook이 예전 버전 폴더를 가리키면 현재 경로로 바꾼다. 등록돼 있지 않으면 추가하지 않는다.
- hook은 Git 저장소 밖이면 `cwd`의 `REVIEW.md`를 옮긴다.

## Out of Scope (Deferred)

- 사이드바 메모 목록과 별도 저장소: `REVIEW.md` 직접 편집으로 대체했다.
- Markdown 내보내기 명령: `REVIEW.md` 자체가 결과물이다.
- 여러 줄 메모 입력창: 필요하면 `REVIEW.md`에서 직접 쓴다.
- 여러 저장소나 multi-root workspace 지원: V1은 저장소 폴더 하나를 연 경우만 지원한다.
- Marketplace 배포.
- 확장이나 hook의 자동 커밋.
- 트리거 문구를 사용자 설정 파일로 바꾸는 기능: V1은 `src/hook.ts`의 `TRIGGERS` 배열 하나에 모아 두고, OpenSpec 밖의 하네스나 명령을 추가할 때는 그 배열에 한 줄을 넣는다.

## Known Limitations (V1)

- **Multi-diff 편집기(Source Control Graph에서 커밋 전체를 열 때):** 활성 탭 입력이 `TabInputTextDiff`가 아니면 편집기 URI만 보게 된다. 그때 왼쪽 창을 선택하면 부모 커밋 해시가 기록될 수 있다. V1은 제한사항으로 두고 README에 적는다.
- **저장 안 된 `REVIEW.md`와 hook:** 사용자가 `REVIEW.md`를 직접 고치고 저장하지 않은 상태에서 hook이 파일을 옮기면, 편집기 버퍼가 남아 다시 저장할 때 `REVIEW.md`가 되살아날 수 있다. V1은 README에 "넘기기 전에 저장"이라고 안내한다.

## Open Questions

없음. Codex hook 등록 위치는 `~/.codex/hooks.json`으로 확인했다. 새로 등록하거나 바뀐 hook은 Codex의 `/hooks`에서 한 번 검토해야 실행된다([Codex Hooks 문서](https://developers.openai.com/codex/hooks)).
