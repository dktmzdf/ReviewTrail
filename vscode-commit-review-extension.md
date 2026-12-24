# Spec: 커밋 리뷰 메모 확장 — V2

## Objective

커밋과 코드를 리뷰하면서 떠오른 생각을, 커밋 해시를 복사하지 않고 한 번에 `REVIEW.md`에 남긴다. 쌓인 메모는 왼쪽 사이드바에서 커밋별로 한눈에 보고, 리뷰가 끝나면 사이드바 버튼 하나로 `ReviewArchive/`에 시간 이름으로 보관한다.

- **사용자:** 혼자 쓰는 개발자. diff 화면과 일반 파일 양쪽에서 리뷰한다.
- **핵심 불편:**
  - 커밋 해시를 복사해 메모에 붙이는 일 (V1에서 해결).
  - 메모를 보려면 `REVIEW.md`를 열어야 하는 일 (V2).
  - 보관하려면 파일을 찾아 폴더로 옮겨야 하는 일 (V2).
- **기록 목적:** `REVIEW.md`와 `ReviewArchive/`를 Git에 커밋해서, 나중에 "어떤 문제 때문에 이렇게 바꿨는지" 이력으로 추적한다.

### V1 → V2 변경

- **추가:** Activity Bar의 전용 사이드바. 메모 트리를 보여 주고, 제목 줄에 보관 버튼을 둔다.
- **변경:** `리뷰 넘기기`를 `리뷰 보관`으로 바꾼다. 파일만 옮기고 클립보드에는 아무것도 넣지 않는다.
- **삭제:** 에이전트 연동 전부.
  - `UserPromptSubmit` hook(`src/hook.ts`)
  - `hook 설치` 명령(`src/hookInstall.ts`)
  - 시작할 때 hook 경로를 갱신하는 동작과 `onStartupFinished` 활성화
  - `$openspec-explore` 프롬프트 복사
  - 관련 테스트와 README 내용
- 에이전트 연동은 나중에 다시 설계한다(Out of Scope 참고).

### 사용 흐름

1. diff 화면이나 일반 파일에서 코드를 드래그해 선택한다(선택 없이도 가능).
2. 우클릭 메뉴나 Command Palette에서 **리뷰 메모 추가**를 실행한다.
3. 화면 위 입력창에 메모를 한 줄 적고 Enter를 누른다.
4. 확장이 저장소 루트의 `REVIEW.md`에 커밋 섹션, 파일·라인, 코드 블록, 메모를 추가하고 저장한다. Git 저장소가 아니면 작업 폴더 루트의 `REVIEW.md`에 해시 없이 추가한다.
5. 사이드바 트리가 새 메모를 바로 보여 준다.
6. 메모 수정·삭제는 `REVIEW.md`를 직접 편집한다. 저장하면 사이드바가 갱신된다.
7. 리뷰가 끝나면 사이드바 제목 줄의 **리뷰 보관** 버튼을 누른다. `REVIEW.md`가 `ReviewArchive/<YYYY-MM-DD_HHmmss>.md`로 옮겨지고 사이드바는 빈 상태가 된다.

### 사이드바

- **위치:** Activity Bar에 전용 컨테이너(`commitReview`)를 두고, 그 안에 트리 뷰 하나(`commitReview.memos`)를 둔다. 아이콘은 단색 SVG(`media/review.svg`)다.
- **데이터:** 현재 루트(메모 추가와 같은 규칙: Git 저장소 루트, 없으면 작업 폴더 루트)의 `REVIEW.md`를 읽는다. 별도 저장소는 두지 않는다. `REVIEW.md`가 유일한 원본이다.
- **트리 구조:** 세 단계다.

  | 단계 | `REVIEW.md` 줄 | 라벨 예 | 아이콘 |
  |---|---|---|---|
  | 섹션 | `## abc1234 — 제목` | `abc1234 — 제목` | `git-commit` |
  | 위치 | ``### `src/a.ts:2-3` `` | `src/a.ts:2-3` | `file-code` |
  | 메모 | `- 메모 내용` | `메모 내용` | `note` |

  - 위치 없이 추가한 메모(선택 없음)는 섹션 바로 아래에 둔다.
  - 위치 아래에서는 빈 줄 없이 이어진 첫 메모 묶음만 그 위치의 메모다. 빈 줄 뒤에 나온 메모는 섹션 메모로 본다. `formatEntry`가 위치마다 메모 한 줄을 쓰고, 선택 없는 메모는 빈 줄 뒤에 붙이기 때문이다.
  - 섹션과 위치 노드는 펼친 상태로 시작한다.
  - 코드 블록은 트리에 보이지 않는다. 위치 노드의 tooltip으로 코드를 보여 준다.
  - 긴 메모는 라벨이 잘릴 수 있으니 tooltip에 전체 문장을 넣는다.
  - 코드 펜스 안의 `##`, `###`, `-` 줄은 구조로 읽지 않는다. 메모 추가 때 섹션을 찾는 규칙(`findSection`)과 같다.
  - 사용자가 직접 쓴 다른 형식의 줄(문단, 여러 줄 메모의 이어지는 줄)은 무시하거나, 바로 앞 메모의 tooltip에 붙인다. 트리가 깨지거나 오류가 나면 안 된다.
- **보기 전용:** 노드 클릭으로 아무 동작도 하지 않는다. 컨텍스트 메뉴도 없다.
- **갱신:** 다음 경우에 트리를 다시 읽는다.
  - `REVIEW.md`가 만들어지거나, 바뀌거나, 지워질 때 (`FileSystemWatcher`)
  - 편집기에서 `REVIEW.md`를 저장할 때
  - 작업 폴더나 Git 저장소 목록이 바뀔 때
  - 저장하지 않은 편집은 반영하지 않는다. 사이드바는 디스크 내용을 보여 준다.
- **빈 상태:** `REVIEW.md`가 없거나 메모가 없으면 `viewsWelcome` 안내를 보여 준다. 안내 문구: "아직 메모가 없어. 코드를 선택하고 리뷰 메모 추가를 실행해."
- **보관 버튼:** 뷰 제목 줄(`view/title`, `navigation` 그룹)에 `archive` 아이콘으로 둔다. `REVIEW.md`가 있을 때만 보인다(context key `commitReview.hasReview`).

### 커밋 해시 규칙

| 리뷰 위치 | 섹션 키 | 예 |
|---|---|---|
| 커밋 diff 화면 (`git:`, `gitlens:` 문서) | 그 커밋의 짧은 해시 | `## abc1234 — Provider 선택 추가` |
| 일반 파일 (`file:` 문서) | `HEAD (<HEAD 짧은 해시>)` | `## HEAD (def5678) — 최근 커밋 제목` |
| 스테이징 diff 등 커밋이 아닌 ref(index) | 일반 파일과 같음 | `## HEAD (def5678) — …` |
| Git 저장소 밖, 커밋이 없는 저장소, Git 확장이 꺼진 경우 | `No commit` / `커밋 미지정` (표시 언어) | `## 커밋 미지정` |

- diff 화면에서는 왼쪽(이전 버전)을 선택해도 오른쪽(modified) 문서의 커밋을 쓴다. 활성 탭이 `TabInputTextDiff`이면 `modified` URI를 기준으로 판단한다.
- `git:` URI는 query JSON의 `ref`를 쓴다(code-oss 1.138.0과 공식 빌드 1.151.1 내장 git 확장의 `toGitUri`에서 확인).
  - `ref`가 `""`(작업 트리), `~`(index), `HEAD`이면 커밋이 아니므로 HEAD 모드로 처리한다.
  - `gitlens:` URI도 query JSON에 `ref`가 있다(GitLens 19.8.0에서 확인).
  - 짧은 ref일 수 있으므로 내장 Git API로 실제 커밋을 조회해 해시와 제목을 얻는다.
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

- 첫 실행 때 모델 설정 화면으로 진입하는 흐름을 같이 검토하고 싶어.
````

- 같은 섹션 키가 이미 있으면 그 섹션 끝(다음 `## ` 직전)에 추가한다. 없으면 파일 끝에 새 섹션을 만든다.
  - 섹션은 `## <키> `로 시작하는 줄로 찾는다. 그래서 사용자가 제목 뒷부분을 고쳐도 해시가 남아 있으면 계속 찾는다.
- 선택이 없으면 `###` 위치 줄과 코드 블록 없이 메모 줄만 추가한다.
- 라인 범위는 1부터 센다. 선택 끝이 다음 줄 0열이면 그 줄은 넣지 않는다. 한 줄이면 `:42`로 적는다.
- 코드 펜스 길이는 선택한 코드 안에서 가장 긴 연속 백틱보다 1 길게 한다(최소 3). 언어 태그는 문서의 `languageId`를 쓴다.
- 여러 영역을 선택했으면 기본 선택(primary selection)만 쓴다.
- 파일이 없으면 표시 언어의 제목(`# Commit Review Memos` / `# 커밋 검증 메모`)으로 새로 만든다.

### 보관 규칙

- 명령 `commitReview.archive`(**리뷰 보관**). 사이드바 버튼과 Command Palette 양쪽에서 실행한다.
- 대상: 현재 루트의 `REVIEW.md`. 없으면 안내 메시지만 보인다.
- 편집기에 저장하지 않은 `REVIEW.md` 편집이 있으면 먼저 저장한다. 그래야 아카이브에 빠짐없이 들어간다.
- 이름: 로컬 시간 기준 `ReviewArchive/YYYY-MM-DD_HHmmss.md`. 폴더가 없으면 만든다.
- 같은 이름이 이미 있으면 `_2`, `_3`…을 붙인다. 기존 아카이브는 절대 덮어쓰지 않는다.
- `WorkspaceEdit.renameFile`로 옮긴다. 열려 있던 `REVIEW.md` 편집기가 새 경로를 따라간다.
- 옮긴 뒤 "`<경로>`로 보관했어." 알림을 보이고 사이드바를 비운다. 클립보드는 건드리지 않는다.

## Tech Stack

- TypeScript 5.9, VS Code Extension API. `engines.vscode`는 `^1.138.0`이다. code-oss 1.138.0과 공식 빌드 1.151.1에서 검증한다.
- 커밋 조회는 내장 Git 확장 API(`vscode.git`의 `getAPI(1)`)를 쓴다. 새 런타임 의존성은 추가하지 않는다.
- 사이드바는 `TreeDataProvider`와 `viewsContainers.activitybar`, `views`, `viewsWelcome`, `menus.view/title` contribution으로 만든다.
- 활성화: 명령과 뷰의 암묵적 활성화 이벤트를 쓴다(VS Code 1.74+). `onStartupFinished`는 뺀다.
- 화면 문구: 영어 기본, 한국어(`package.nls.ko.json`, `l10n/bundle.l10n.ko.json`).
- devDependencies: `typescript`, `@types/vscode`, `@types/node`만 쓴다.

## Commands

```
설치:      npm install
빌드:      npm run compile        # tsc -p .
감시 빌드: npm run watch          # tsc -watch -p .
테스트:    npm test               # npm run compile && node --test "out/test/**/*.test.js"
통합 검증: VSCODE_BIN=<VS Code Electron 실행 파일> npm run test:vscode
실행:      VS Code에서 이 폴더를 열고 F5 → Extension Development Host
패키징:    npx @vscode/vsce package   # vscode:prepublish가 먼저 컴파일
```

## Project Structure

```
package.json            → 명령·메뉴·사이드바 contribution, 스크립트
package.nls*.json       → 명령·뷰 이름 (영어, 한국어)
l10n/                   → 런타임 문구 한국어 번들
media/review.svg        → Activity Bar 아이콘
src/extension.ts        → activate: 명령 등록, 사이드바 연결, 보관
src/commitContext.ts    → 활성 탭/편집기에서 커밋 키·파일 경로·라인·코드 판별, 현재 루트
src/reviewFile.ts       → REVIEW.md 항목 생성, 삽입 위치 계산, 트리용 파싱 (vscode 비의존)
src/archive.ts          → 아카이브 경로 규칙 (vscode 비의존)
src/memoTree.ts         → TreeDataProvider: 파싱 결과를 트리 항목으로 바꾸고 갱신 이벤트를 낸다
src/test/*.test.ts      → node:test 단위 테스트 (vscode 비의존 모듈만)
src/integration/        → 실제 VS Code 통합 검증
```

삭제: `src/hook.ts`, `src/hookInstall.ts`, `src/test/hook.test.ts`, `src/test/hookInstall.test.ts`.

## Code Style

```ts
/** REVIEW.md 본문을 사이드바용 섹션 → 위치 → 메모 구조로 읽는다. 코드 펜스 안은 건너뛴다. */
export function parseReview(text: string): ReviewSection[] {
  // …
}
```

- 모든 함수·클래스에 한 줄 설명 주석을 단다. 핵심 규칙(섹션 키, 펜스 길이, 아카이브 이름, 파싱 규칙)에는 이유를 적는다.
- vscode API를 쓰는 코드와 순수 로직(문자열 생성, 파싱, 경로 규칙)을 분리한다. 순수 로직은 `node:test`로 바로 테스트한다.
- 사용자에게 보이는 문구는 `vscode.l10n.t`와 `package.nls`로 영어·한국어를 둘 다 둔다.

## Testing Strategy

- **단위 테스트 (`node:test`):**
  - `reviewFile.ts` 생성·삽입: 새 파일, 기존 섹션 추가, 새 섹션 추가, 선택 없음, 백틱 포함 코드, 한 줄과 여러 줄 범위.
  - `reviewFile.ts` 파싱:
    - 섹션·위치·메모 세 단계
    - 위치 없는 메모
    - 코드 펜스 안의 `##`·`-`
    - 직접 쓴 문단·이어지는 줄
    - 빈 파일, 제목만 있는 파일
    - 생성 함수로 만든 텍스트를 파싱하면 같은 항목이 나오는지(왕복)
  - `archive.ts`: 이름 형식, 같은 이름이 있을 때 접미사.
  - l10n: 번들 키와 소스 문자열 일치, nls 키 누락 없음.
- **통합 검증 (`npm run test:vscode`):** 설치된 VS Code를 `--extensionTestsPath`로 직접 띄워 Success Criteria를 실제 편집기에서 확인한다. 트리 내용은 `activate`가 테스트용으로 돌려주는 provider에서 읽는다. `@vscode/test-electron` 같은 의존성은 추가하지 않는다.
- **수동 검증:** 사이드바 아이콘·버튼 모양, 빈 상태 안내, 한국어 표시를 직접 보고 README 검증 기록에 남긴다.

## Boundaries

- **Always:**
  - `REVIEW.md`에는 텍스트를 삽입만 한다. 사용자가 편집한 기존 내용을 다시 쓰지 않는다.
  - `REVIEW.md`가 편집기에 열려 있으면 `WorkspaceEdit`으로 넣고 저장한다. 저장하지 않은 사용자 편집을 잃지 않기 위해서다.
  - 보관할 때 기존 아카이브를 덮어쓰지 않는다.
  - 사이드바는 `REVIEW.md`를 읽기만 한다.
- **Ask first:**
  - 위에 적지 않은 의존성 추가.
  - 사용자 홈의 설정 파일(`~/.claude`, `~/.codex` 등)을 건드리는 기능.
  - Marketplace 게시.
- **Never:**
  - 확장이 `git commit`, `git add`, `git push` 등 Git 상태를 바꾸는 명령을 실행하는 일. 커밋은 사용자가 한다.
  - `REVIEW.md`나 아카이브 파일 내용을 삭제하는 일.

## Success Criteria

1. 커밋 diff 화면에서 코드를 선택하고 메모를 추가하면 `## <그 커밋 짧은 해시> — <제목>` 섹션 아래에 파일·라인, 코드, 메모가 들어간다. 왼쪽(이전 버전)을 선택해도 같은 커밋 섹션에 들어간다.
2. 다른 커밋 하나에 같은 방식으로 추가하면 별도 섹션이 생긴다. 같은 커밋에 두 번째 메모를 추가하면 기존 섹션 끝에 붙는다.
3. 일반 파일에서 추가하면 `## HEAD (<HEAD 짧은 해시>) — <제목>` 섹션에 들어간다.
4. 선택 없이 추가하면 메모 줄만 들어간다. 입력창에서 Esc를 누르거나 빈 값이면 파일이 바뀌지 않는다.
5. 커밋 해시를 직접 입력하거나 복사하는 단계가 없다.
6. 메모를 추가하면 `REVIEW.md`를 열지 않아도 사이드바에 섹션 → 위치 → 메모로 나타난다.
7. `REVIEW.md`를 직접 고쳐 저장하면 사이드바가 그 내용으로 바뀐다. 코드 블록 안의 `##`나 `-` 줄은 노드로 나오지 않는다.
8. 사이드바의 보관 버튼을 한 번 누르면 `REVIEW.md`가 `ReviewArchive/YYYY-MM-DD_HHmmss.md`로 옮겨진다. 사이드바는 빈 상태 안내로 바뀌고, 클립보드는 바뀌지 않는다.
9. `REVIEW.md`가 없으면 사이드바에 빈 상태 안내가 보이고 보관 버튼은 숨겨진다.
10. 확장 패키지와 저장소에 hook 관련 코드·명령·문서가 남지 않는다. 확장은 사용자 홈의 설정 파일을 읽거나 쓰지 않는다.
11. `npm test`와 `npm run test:vscode`가 통과한다.
12. README(영문·한국어)에 사이드바 사용법과 검증 결과를 남긴다.

## Out of Scope (Deferred)

- 메모 클릭으로 코드 위치 열기: 보기 전용으로 충분하다고 확인했다.
- 사이드바에서 메모 수정·삭제: `REVIEW.md` 직접 편집으로 대체한다.
- 지난 아카이브 목록 보기: V2는 현재 `REVIEW.md`만 보여 준다.
- 에이전트 연동(hook, 프롬프트 복사, OpenSpec 트리거): 써 보니 거슬려서 뺐다. 나중에 다시 설계한다.
- 저장하지 않은 편집의 실시간 반영.
- Markdown 내보내기 명령: `REVIEW.md` 자체가 결과물이다.
- 여러 줄 메모 입력창: 필요하면 `REVIEW.md`에서 직접 쓴다.
- 여러 저장소나 multi-root workspace 지원: 저장소 폴더 하나를 연 경우만 지원한다.
- 확장의 자동 커밋.

## Known Limitations

- **Multi-diff 편집기(Source Control Graph에서 커밋 전체를 열 때):** 활성 탭 입력이 `TabInputTextDiff`가 아니면 편집기 URI만 보게 된다. 그때 왼쪽 창을 선택하면 부모 커밋 해시가 기록될 수 있다. README에 적는다.
- **표시 언어 변경:** `REVIEW.md` 제목과 `No commit`/`커밋 미지정` 섹션은 표시 언어를 따른다. 리뷰 중 언어를 바꾸면 해시 없는 섹션이 두 개 생긴다.

## Decisions

- 0.2.x에서 등록한 hook: 사용자가 한 명뿐이고 그 설정은 2026-12-24에 이미 지웠다. README에 이전 안내를 두지 않는다.
- 버전: 0.3.0.

## Open Questions

없음.
