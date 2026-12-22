import { existsSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { ARCHIVE_DIR, REVIEW_FILE, archiveRelativePath } from './archive.js';
import { UserError, currentRoot, gitApi, resolveReviewTarget } from './commitContext.js';
import { applyHookToFile, hookCommand, hookTargets, type HookResult } from './hookInstall.js';
import { planInsertion } from './reviewFile.js';

const t = vscode.l10n.t;

/** 확장 진입점. 명령 세 개를 등록하고, 설치본이면 등록된 hook 경로를 현재 버전으로 맞춘다. */
export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('commitReview.addMemo', () => reportErrors(addMemo)),
    vscode.commands.registerCommand('commitReview.handOff', () => reportErrors(handOff)),
    vscode.commands.registerCommand('commitReview.installHook', () => reportErrors(() => installHook(context.extensionPath))),
  );
  // F5 개발 호스트나 테스트에서 돌리면 사용자 설정이 개발 폴더를 가리키게 되므로 설치본에서만 갱신한다.
  if (context.extensionMode === vscode.ExtensionMode.Production) refreshHooks(context.extensionPath);
}

/** `hook 설치`: 확인을 받은 뒤 Claude Code·Codex 사용자 설정에 hook을 등록하거나 현재 경로로 바꾼다. */
async function installHook(extensionPath: string): Promise<void> {
  const targets = hookTargets();
  const register = t('Register');
  const answer = await vscode.window.showWarningMessage(
    t('Register the review archive hook in your Claude Code and Codex user settings?'),
    { modal: true, detail: `${targets.map(target => target.file).join('\n')}\n\n${t("Existing entries are kept. Only this extension's hook is added or its path updated.")}` },
    register,
  );
  if (answer !== register) return;

  const command = hookCommand(extensionPath);
  const lines = targets.map(target => `${target.name}: ${describe(applyHookToFile(target.file, command, true))}`);
  void vscode.window.showInformationMessage(t('{0}. Approve it in Codex with /hooks before it runs there.', lines.join(' · ')));
}

/**
 * 이미 등록된 이 확장의 hook이 예전 버전 폴더를 가리키면 현재 설치 경로로 바꾼다.
 * 확장을 업데이트하면 설치 폴더 이름에 든 버전이 바뀌어 hook이 끊기기 때문이다. 등록돼 있지 않으면 추가하지 않는다.
 */
function refreshHooks(extensionPath: string): void {
  const command = hookCommand(extensionPath);
  for (const target of hookTargets()) {
    try {
      if (applyHookToFile(target.file, command, false) === 'updated') {
        const note = target.name === 'Codex' ? ` ${t('Re-approve it in Codex with /hooks.')}` : '';
        void vscode.window.showInformationMessage(t('Updated the {0} review hook to the current extension path.', target.name) + note);
      }
    } catch (error) {
      void vscode.window.showWarningMessage(t('Could not update the {0} review hook: {1}', target.name, error instanceof Error ? error.message : String(error)));
    }
  }
}

/** 처리 결과를 사람이 읽는 말로 바꾼다. */
function describe(result: HookResult): string {
  return { added: t('added'), updated: t('path updated'), unchanged: t('already registered'), absent: t('not found') }[result];
}

/** 명령 실행 중 오류를 알림으로 보여 준다. UserError가 아닌 오류는 원인 메시지를 함께 보여 준다. */
async function reportErrors(command: () => Promise<void>): Promise<void> {
  try {
    await command();
  } catch (error) {
    const message = error instanceof UserError ? error.message : t('Commit Review Memo error: {0}', error instanceof Error ? error.message : String(error));
    void vscode.window.showErrorMessage(message);
  }
}

/** `리뷰 메모 추가`: 커밋·선택 정보를 판별하고, 한 줄 메모를 받아 REVIEW.md에 넣는다. */
async function addMemo(): Promise<void> {
  const target = await resolveReviewTarget(await gitApi());
  const memo = await vscode.window.showInputBox({
    title: t('Add Review Memo'),
    prompt: target.entry.location ? `${target.entry.sectionKey} · ${target.entry.location}` : target.entry.sectionKey,
    placeHolder: t('Write a one-line memo'),
    validateInput: value => (value.trim() ? undefined : t('Enter a memo')),
  });
  if (memo === undefined) return;

  await insertIntoReviewFile(target.root, { ...target.entry, memo: memo.trim() });
  vscode.window.setStatusBarMessage(t('Added to REVIEW.md: {0}', target.entry.sectionKey), 3000);
}

/**
 * REVIEW.md에 항목을 넣고 저장한다.
 * 파일을 직접 쓰지 않고 WorkspaceEdit을 쓰는 이유: 편집기에 저장 안 된 사용자 편집이 있어도 그 버퍼 위에 삽입해 유실을 막는다.
 */
async function insertIntoReviewFile(root: vscode.Uri, entry: Parameters<typeof planInsertion>[1]): Promise<void> {
  const reviewUri = vscode.Uri.joinPath(root, REVIEW_FILE);
  if (!existsSync(reviewUri.fsPath)) await vscode.workspace.fs.writeFile(reviewUri, new TextEncoder().encode(`# ${t('Commit Review Memos')}\n`));

  const document = await vscode.workspace.openTextDocument(reviewUri);
  const { offset, insert } = planInsertion(document.getText(), entry);
  const edit = new vscode.WorkspaceEdit();
  edit.insert(reviewUri, document.positionAt(offset), insert);
  if (!(await vscode.workspace.applyEdit(edit))) throw new UserError(t('Could not write to REVIEW.md.'));
  if (!(await document.save())) throw new UserError(t('Could not save REVIEW.md.'));
}

/** `리뷰 넘기기`: REVIEW.md를 ReviewArchive로 옮기고, $openspec-explore 프롬프트를 클립보드에 넣는다. */
async function handOff(): Promise<void> {
  const root = currentRoot(await gitApi()).fsPath;
  const reviewPath = path.join(root, REVIEW_FILE);
  if (!existsSync(reviewPath)) {
    void vscode.window.showInformationMessage(t('There is no REVIEW.md to hand off.'));
    return;
  }

  // 저장 안 된 편집이 있으면 먼저 저장해야 아카이브에 빠짐없이 들어간다.
  const openDocument = vscode.workspace.textDocuments.find(d => d.uri.fsPath === reviewPath);
  if (openDocument?.isDirty && !(await openDocument.save())) throw new UserError(t('Could not save REVIEW.md.'));

  const archivePath = archiveRelativePath(new Date(), relative => existsSync(path.join(root, relative)));
  await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.join(root, ARCHIVE_DIR)));
  // renameFile을 쓰면 열려 있던 REVIEW.md 편집기가 새 경로를 따라간다.
  const edit = new vscode.WorkspaceEdit();
  edit.renameFile(vscode.Uri.file(reviewPath), vscode.Uri.file(path.join(root, archivePath)), { overwrite: false });
  if (!(await vscode.workspace.applyEdit(edit))) throw new UserError(t('Could not move REVIEW.md.'));

  await vscode.env.clipboard.writeText(handOffPrompt(archivePath));
  void vscode.window.showInformationMessage(t('Moved to {0}. Copied the $openspec-explore prompt to the clipboard.', archivePath));
}

/** 아카이브 경로를 넣은 $openspec-explore 프롬프트. */
function handOffPrompt(archivePath: string): string {
  return t('$openspec-explore Read the review memos in {0} and look at the related code and OpenSpec specs together. Summarize the current and desired behavior of each item, and ask me about any item whose intent is unclear.', archivePath);
}
