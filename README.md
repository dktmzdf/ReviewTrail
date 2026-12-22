# ReviewTrail (Commit Review Memo)

**English** | [한국어](docs/README.ko.md)

A VS Code extension for reviewing commits. Select code, type a one-line note, and it is appended to `REVIEW.md` at the repository root together with the commit hash, file, lines and code. When the review is done, `REVIEW.md` is moved to `ReviewArchive/<YYYY-MM-DD_HHmmss>.md` and handed to an OpenSpec workflow (`$openspec-explore`, etc.) in Codex or Claude Code.

## Install

Search for **Commit Review Memo** in the Extensions view, or run:

```sh
code --install-extension dktmzdf.commit-review-memo
```

No build step is needed. The package ships the compiled JavaScript.

## Usage

1. Select code in a diff view or a regular file (a selection is optional).
2. Right-click → **Add Review Memo** (Command Palette: `Commit Review: Add Review Memo`).
3. Type one line and press Enter. Esc writes nothing.
4. Edit or delete notes by editing `REVIEW.md` directly.
5. To hand the review off, use either:
   - **Hand Off Review**: moves `REVIEW.md` to the archive and copies a `$openspec-explore …` prompt to the clipboard. Paste it into Codex or Claude Code.
   - **Hook**: start an OpenSpec command (table below) in Codex or Claude Code; the hook moves the file and tells the agent the archive path.

| Where you review | Section heading |
|---|---|
| Commit diff (`git:`, `gitlens:`) | `## abc1234 — commit subject` |
| Regular file, staged diff | `## HEAD (abc1234) — HEAD subject` |
| Outside Git, or a repository with no commits | `## No commit`, in the workspace folder's `REVIEW.md` |

Hook triggers:

| Step | Codex | Claude Code |
|---|---|---|
| explore | `$openspec-explore` | `/openspec-explore`, `/opsx:explore` |
| propose | `$openspec-propose` | `/openspec-propose`, `/opsx:propose` |
| apply | `$openspec-apply-change` | `/openspec-apply-change`, `/opsx:apply` |

A trigger matches only as a standalone word (surrounded by whitespace or line ends).

## Hook setup

The hook needs Node.js (`node` on `PATH`).

Run **Commit Review: Install Hook** from the Command Palette and confirm. It adds a `UserPromptSubmit` hook that runs the installed extension's `out/hook.js` to:

- Claude Code: `~/.claude/settings.json`
- Codex: `~/.codex/hooks.json` (or `$CODEX_HOME/hooks.json`)

Existing entries are never removed. If this extension's hook is already there, only its path is updated; otherwise a new entry is added. A file that is not valid JSON is left untouched and an error is shown.

Updating the extension changes the version in its install folder name. On VS Code startup the extension rewrites an already-registered hook to the current path; it never registers one on its own. Codex requires re-approval in `/hooks` whenever the hook command changes ([Codex Hooks docs](https://developers.openai.com/codex/hooks)).

Manual registration (same entry in both files; `<extension folder>` is `~/.vscode/extensions/<publisher>.commit-review-memo-<version>`):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "node \"<extension folder>/out/hook.js\"", "timeout": 10 }] }
    ]
  }
}
```

The hook prints nothing when there is no trigger or no `REVIEW.md`. Inside a Git repository it uses the repository root's `REVIEW.md`; outside Git it uses the one in `cwd`. It never blocks the prompt (always exits 0).

## Limitations (V1)

- In the Source Control Graph multi-diff view, selecting in the left pane may record the parent commit. Regular diff tabs record the right-hand commit for both panes.
- If `REVIEW.md` has unsaved edits when the hook archives it, saving that editor later recreates `REVIEW.md`. Save first (**Hand Off Review** saves for you).
- One repository or folder per window. With only a loose file open there is nowhere to put `REVIEW.md`, so an error is shown.
- Short hashes are fixed at 7 characters.
- UI languages: English (default) and Korean, following VS Code's display language. The `REVIEW.md` title, the `No commit` heading and the hand-off prompt follow it too, so switching languages mid-review starts a separate `No commit` section. Hook messages to the agent are English.

## Development

- Spec (Korean): [`vscode-commit-review-extension.md`](vscode-commit-review-extension.md)
- Plan and tasks (Korean): [`tasks/plan.md`](tasks/plan.md), [`tasks/todo.md`](tasks/todo.md)
- Verification record (Korean): [docs/README.ko.md](docs/README.ko.md#검증-기록)

### Build and run

```sh
npm install
npm run compile
```

Open this folder in VS Code and press F5 to start an Extension Development Host.

To add a hook trigger, append it to `TRIGGERS` in `src/hook.ts` and compile.

### Package

```sh
npx @vscode/vsce package
code --install-extension commit-review-memo-<version>.vsix
```

`vsce package` runs `npm run compile` first (`vscode:prepublish`). It rewrites relative README links to GitHub URLs using `repository` in `package.json`.

### Tests

```sh
npm test    # unit tests for pure logic, hook and hook installer (node:test)

# Real VS Code integration test. Run under Xvfb with X11 so diff-pane focus works.
env -u WAYLAND_DISPLAY \
  VSCODE_BIN="$HOME/.local/opt/VSCode-linux-x64/code --ozone-platform=x11" \
  VSCODE_TEST_EXTENSIONS=$HOME/.vscode/extensions/eamodio.gitlens-19.8.0 \
  xvfb-run -a npm run test:vscode
# code-oss: VSCODE_BIN="/usr/lib/electron42/electron /usr/lib/code/code.mjs --ozone-platform=x11"
```

`test:vscode` creates three temporary workspaces (a repository with two commits, a non-Git folder, a repository with no commits) and runs `out/integration/suite.js` in an isolated VS Code for each. `VSCODE_BIN` must be the Electron executable, not the `code` CLI wrapper. Extensions listed in `VSCODE_TEST_EXTENSIONS` (`:`-separated) are copied into the isolated profile; without GitLens the GitLens step is skipped. Launched directly in a Wayland desktop session, the window does not get OS focus and the left-pane step fails.

Run the hook by hand:

```sh
echo '{"prompt":"$openspec-explore","cwd":"'"$PWD"'"}' | node out/hook.js
```

## License

MIT. See [LICENSE](LICENSE).
