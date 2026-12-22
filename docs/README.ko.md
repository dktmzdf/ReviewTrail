# ReviewTrail (커밋 리뷰 메모)

[English](../README.md) | **한국어**

코드를 선택하고 한 줄 메모를 적으면, 커밋 해시·파일·라인·코드와 함께 저장소 루트의 `REVIEW.md`에 쌓는 VS Code 확장이다. 리뷰가 끝나면 `REVIEW.md`를 `ReviewArchive/<YYYY-MM-DD_HHmmss>.md`로 옮겨 Codex나 Claude Code의 OpenSpec 작업(`$openspec-explore` 등)에 넘긴다.

## 설치

확장 보기에서 **Commit Review Memo**를 검색하거나 다음을 실행한다.

```sh
code --install-extension dktmzdf.commit-review-memo
```

따로 빌드할 필요는 없다. 패키지에 빌드된 JavaScript가 들어 있다.

## 사용법

1. diff 화면이나 일반 파일에서 코드를 선택한다(선택 없이도 된다).
2. 우클릭 → **리뷰 메모 추가** (Command Palette: `커밋 리뷰: 리뷰 메모 추가`).
3. 입력창에 한 줄 적고 Enter. Esc를 누르면 아무것도 쓰지 않는다.
4. 수정·삭제는 `REVIEW.md`를 직접 편집한다.
5. 넘길 때는 둘 중 하나를 쓴다.
   - **리뷰 넘기기** 명령: `REVIEW.md`를 아카이브로 옮기고 `$openspec-explore …` 프롬프트를 클립보드에 넣는다. Codex나 Claude Code에 붙여넣으면 된다.
   - **hook**: Codex나 Claude Code에서 OpenSpec 명령(아래 표)으로 시작하면 hook이 옮기고 경로를 에이전트에 알린다.

| 리뷰 위치 | 섹션 |
|---|---|
| 커밋 diff (`git:`, `gitlens:`) | `## abc1234 — 커밋 제목` |
| 일반 파일, staged diff | `## HEAD (abc1234) — HEAD 커밋 제목` |
| Git 저장소 밖, 커밋 없는 저장소 | `## 커밋 미지정` (작업 폴더 루트의 `REVIEW.md`) |

hook 트리거 문구:

| 작업 | Codex | Claude Code |
|---|---|---|
| explore | `$openspec-explore` | `/openspec-explore`, `/opsx:explore` |
| propose | `$openspec-propose` | `/openspec-propose`, `/opsx:propose` |
| apply | `$openspec-apply-change` | `/openspec-apply-change`, `/opsx:apply` |

트리거 문구는 앞뒤가 공백이나 줄 끝일 때만 인식한다.

## Hook 등록

hook을 쓰려면 Node.js가 필요하다(`PATH`에 `node`).

Command Palette에서 **커밋 리뷰: hook 설치**를 실행한다. 확인 창에서 **등록**을 누르면 두 파일에 설치된 확장의 `out/hook.js`를 실행하는 `UserPromptSubmit` hook을 넣는다.

- Claude Code: `~/.claude/settings.json`
- Codex: `~/.codex/hooks.json` (`CODEX_HOME`이 있으면 `$CODEX_HOME/hooks.json`)

기존 항목은 지우지 않는다. 이 확장의 hook이 이미 있으면 경로만 바꾸고, 없으면 새로 추가한다. 파일이 JSON으로 읽히지 않으면 건드리지 않고 오류를 보여 준다.

확장을 업데이트하면 설치 폴더 이름의 버전이 바뀐다. 확장은 VS Code가 시작될 때 등록된 hook 경로를 현재 버전으로 바꿔 준다. 이미 등록된 경우에만 바꾸고, 새로 등록하지는 않는다. Codex는 hook 명령이 바뀔 때마다 `/hooks`에서 다시 승인해야 실행된다. 근거: [Codex Hooks 문서](https://developers.openai.com/codex/hooks).

직접 등록하려면 두 파일에 다음 항목을 넣는다. `<확장 설치 폴더>`는 `~/.vscode/extensions/<publisher>.commit-review-memo-<버전>`이다.

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "node \"<확장 설치 폴더>/out/hook.js\"", "timeout": 10 }] }
    ]
  }
}
```

hook은 트리거가 없거나 `REVIEW.md`가 없으면 아무것도 출력하지 않는다. Git 저장소 안이면 저장소 루트의 `REVIEW.md`를, 밖이면 `cwd`의 `REVIEW.md`를 옮긴다. 실패해도 프롬프트를 막지 않는다(항상 exit 0).

## 제한사항 (V1)

- Source Control Graph의 multi-diff 화면에서 왼쪽 창을 선택하면 부모 커밋 해시가 기록될 수 있다. 일반 diff 탭은 왼쪽 창도 오른쪽 커밋으로 기록한다.
- `REVIEW.md`를 직접 고치고 저장하지 않은 채 hook으로 넘기면, 남은 편집기 버퍼를 저장할 때 `REVIEW.md`가 되살아날 수 있다. 넘기기 전에 저장한다. (**리뷰 넘기기** 명령은 먼저 저장한다.)
- 저장소나 폴더 하나를 연 경우만 지원한다. 폴더 없이 파일만 열면 메모를 넣을 곳이 없어 오류를 보여 준다.
- 짧은 해시는 7자 고정이다.
- 화면 언어는 영어(기본)와 한국어이며 VS Code 표시 언어를 따른다. `REVIEW.md` 제목, `커밋 미지정` 섹션, 넘기기 프롬프트도 표시 언어를 따른다. 리뷰 중 언어를 바꾸면 `No commit` 섹션이 따로 생긴다. hook이 에이전트에 넘기는 문구는 영어다.

## 개발

- spec: [`vscode-commit-review-extension.md`](../vscode-commit-review-extension.md)
- 계획·작업: [`tasks/plan.md`](../tasks/plan.md), [`tasks/todo.md`](../tasks/todo.md)

### 빌드와 실행

```sh
npm install
npm run compile
```

이 폴더를 VS Code로 열고 F5를 누르면 Extension Development Host가 뜬다.

hook 트리거를 추가하려면 `src/hook.ts`의 `TRIGGERS`에 한 줄을 넣고 컴파일한다.

### 패키징

```sh
npx @vscode/vsce package
code --install-extension commit-review-memo-<버전>.vsix
```

`vsce package`는 먼저 `npm run compile`을 실행한다(`vscode:prepublish`). README의 상대 링크는 `package.json`의 `repository`를 기준으로 GitHub 주소로 바뀐다.

### 테스트

```sh
npm test    # 순수 로직, hook, hook 설치 단위 테스트 (node:test)

# 실제 VS Code 통합 검증. Xvfb 가상 화면에서 X11로 띄워야 diff 왼쪽 창 포커스가 동작한다.
env -u WAYLAND_DISPLAY \
  VSCODE_BIN="$HOME/.local/opt/VSCode-linux-x64/code --ozone-platform=x11" \
  VSCODE_TEST_EXTENSIONS=$HOME/.vscode/extensions/eamodio.gitlens-19.8.0 \
  xvfb-run -a npm run test:vscode
# code-oss: VSCODE_BIN="/usr/lib/electron42/electron /usr/lib/code/code.mjs --ozone-platform=x11"
```

`test:vscode`는 임시 작업 폴더 세 개(커밋 두 개인 저장소, Git이 아닌 폴더, 커밋 없는 저장소)를 차례로 만들고, 격리된 사용자·확장 폴더로 VS Code를 띄워 `out/integration/suite.js`를 실행한다. `VSCODE_TEST_EXTENSIONS`(`:`로 구분)에 준 확장은 격리 폴더로 복사해 함께 띄운다. GitLens가 없으면 GitLens 단계는 건너뛴다. Wayland 데스크톱 창에서 바로 띄우면 창이 OS 포커스를 못 받아 diff 왼쪽 창 단계가 실패한다. `VSCODE_BIN`에는 `code` CLI 래퍼가 아니라 Electron 실행 파일을 줘야 한다. 래퍼는 창만 띄우고 바로 끝나기 때문이다.

hook 직접 확인:

```sh
echo '{"prompt":"$openspec-explore","cwd":"'"$PWD"'"}' | node out/hook.js
```

### 검증 기록

2026-12-21 기준. 자동: `npm test` 15개 통과. `npm run test:vscode`(Xvfb)가 VS Code 1.151.1 + GitLens 19.8.0과 code-oss 1.138.0에서 통과. 2026-12-22: Git이 아닌 폴더와 커밋 없는 저장소 검증 추가, VS Code 1.151.1에서 세 작업 폴더 모두 통과. hook 설치 명령과 Git 밖 hook 추가 후 `npm test` 21개 통과.

| # | Spec Success Criteria | 결과 |
|---|---|---|
| 1 | 커밋 diff 선택 → 그 커밋 섹션 | 오른쪽·왼쪽 창 모두 자동 통과 (Xvfb) |
| 2 | 다른 커밋 → 별도 섹션, 같은 커밋 → 기존 섹션 끝 | 자동 통과 (통합 + 단위) |
| 3 | 일반 파일 → `HEAD (…)` 섹션 | 자동 통과 |
| 4 | 선택 없음 → 메모만, Esc·빈 값 → 변경 없음 | 자동 통과 (빈 값은 입력창 검증으로 막음) |
| 5 | 해시 복사·입력 단계 없음 | 통과 (흐름상) |
| 6 | 리뷰 넘기기 → 아카이브·클립보드, 없으면 안내만 | 자동 통과 |
| 7 | Codex·Claude Code hook | Claude Code: 통과 (`claude -p --model haiku`로 임시 저장소에서 실행, `REVIEW.md` 이동, 에이전트가 경로를 답함). Codex: `~/.codex/hooks.json` 등록 완료. 사용자 hook 검사와 `/hooks` 승인 대기 중이라 **미확인**. |
| 8 | 터미널 입력 없이 메모 → 아카이브 | 확장 명령 경로와 Claude Code hook 경로 통과. Codex hook 경로는 `/hooks` 검토 후. |
| 9 | `npm test` 통과 | 통과 |
| 10 | 코드·실행 방법·검증 결과 제공 | 이 README |
| – | GitLens diff (`gitlens:`) | 자동 통과. `gitlens.diffWith`로 GitLens가 직접 연 diff에서 확인 (GitLens 19.8.0) |
| – | 저장 안 된 `REVIEW.md` 편집 보존 | 자동 통과 |
| – | Git 아닌 폴더·커밋 없는 저장소 → `커밋 미지정` | 자동 통과 (메모 추가, 선택 없음, 넘기기) |
| – | vsix 설치본 | VS Code 1.151.1(`~/.vscode/extensions`), code-oss 1.138.0(`~/.vscode-oss/extensions`)에 설치. 설치된 폴더 사본을 `VSCODE_EXTENSION_PATH`로 띄워 통합 검증 전체 통과 (GitLens 포함) |

## 라이선스

MIT. [LICENSE](../LICENSE) 참고.
