# Review-Trail (Commit Review Memo)

**English** | [한국어](docs/README.ko.md)

A VS Code extension for reviewing commits. Select code, type a one-line note, and it is appended to `REVIEW.md` at the repository root together with the commit hash, file, lines and code. When the review is done, `REVIEW.md` is moved to `ReviewArchive/<YYYY-MM-DD_HHmmss>.md` and handed to an OpenSpec workflow (`$openspec-explore`, etc.) in Codex or Claude Code.

- Spec (Korean): [`vscode-commit-review-extension.md`](vscode-commit-review-extension.md)
- Plan and tasks (Korean): [`tasks/plan.md`](tasks/plan.md), [`tasks/todo.md`](tasks/todo.md)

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

Hook triggers (`TRIGGERS` in `src/hook.ts`):

| Step | Codex | Claude Code |
|---|---|---|
| explore | `$openspec-explore` | `/openspec-explore`, `/opsx:explore` |
| propose | `$openspec-propose` | `/openspec-propose`, `/opsx:propose` |
| apply | `$openspec-apply-change` | `/openspec-apply-change`, `/opsx:apply` |

A trigger matches only as a standalone word (surrounded by whitespace or line ends). To add one, append it to `TRIGGERS` and run `npm run compile`.

## Build and run

```sh
npm install
npm run compile
```

Open this folder in VS Code and press F5 to start an Extension Development Host.

### Install

```sh
npx @vscode/vsce package --allow-missing-repository --skip-license --no-rewrite-relative-links
code --install-extension commit-review-memo-0.2.0.vsix
```

`npx @vscode/vsce` downloads the tool on first run. `--no-rewrite-relative-links` is needed while `package.json` has no repository URL.

## Hook setup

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

```sh
echo '{"prompt":"$openspec-explore","cwd":"'"$PWD"'"}' | node out/hook.js
```

## Tests

```sh
npm test    # unit tests for pure logic, hook and hook installer (node:test)

# Real VS Code integration test. Run under Xvfb with X11 so diff-pane focus works.
env -u WAYLAND_DISPLAY \
  VSCODE_BIN="$HOME/.local/opt/VSCode-linux-x64/code --ozone-platform=x11" \
  VSCODE_TEST_EXTENSIONS=$HOME/.vscode/extensions/eamodio.gitlens-19.8.0 \
  xvfb-run -a npm run test:vscode
```

`test:vscode` creates three temporary workspaces (a repository with two commits, a non-Git folder, a repository with no commits) and runs `out/integration/suite.js` in an isolated VS Code for each. `VSCODE_BIN` must be the Electron executable, not the `code` CLI wrapper. Extensions listed in `VSCODE_TEST_EXTENSIONS` (`:`-separated) are copied into the isolated profile; without GitLens the GitLens step is skipped.

## License

MIT. See [LICENSE](LICENSE).

## Limitations (V1)

- In the Source Control Graph multi-diff view, selecting in the left pane may record the parent commit. Regular diff tabs record the right-hand commit for both panes.
- If `REVIEW.md` has unsaved edits when the hook archives it, saving that editor later recreates `REVIEW.md`. Save first (**Hand Off Review** saves for you).
- One repository or folder per window. With only a loose file open there is nowhere to put `REVIEW.md`, so an error is shown.
- Short hashes are fixed at 7 characters.
- UI languages: English (default) and Korean, following VS Code's display language. The `REVIEW.md` title, the `No commit` heading and the hand-off prompt follow it too, so switching languages mid-review starts a separate `No commit` section. Hook messages to the agent are English.

Verification record: see the [Korean README](docs/README.ko.md#검증-기록).
# ReviewTrail
