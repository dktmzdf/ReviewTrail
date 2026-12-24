import { existsSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { ARCHIVE_DIR, REVIEW_FILE, archiveRelativePath } from './archive.js';
import { UserError, currentRoot, gitApi, resolveReviewTarget } from './commitContext.js';
import { MemoTreeProvider } from './memoTree.js';
import { planInsertion } from './reviewFile.js';

const t = vscode.l10n.t;

/**
 * 확장 진입점. 명령을 등록하고 사이드바 메모 트리를 연결한다.
 * 돌려주는 값은 통합 검증이 트리 내용을 읽는 데만 쓴다.
 */
export function activate(context: vscode.ExtensionContext): { memoTree: MemoTreeProvider } {
  const memoTree = new MemoTreeProvider(findRoot);
  const refresh = () => void memoTree.refresh();
  // 저장, 직접 편집 후 저장, 삭제를 모두 디스크 기준으로 따라간다. 저장하지 않은 편집은 반영하지 않는다.
  const watcher = vscode.workspace.createFileSystemWatcher(`**/${REVIEW_FILE}`);
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('commitReview.memos', memoTree),
    watcher,
    watcher.onDidCreate(refresh),
    watcher.onDidChange(refresh),
    watcher.onDidDelete(refresh),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    // 편집기에 따라 현재 저장소(루트)가 바뀔 수 있다.
    vscode.window.onDidChangeActiveTextEditor(refresh),
    vscode.commands.registerCommand('commitReview.addMemo', () => reportErrors(async () => {
      await addMemo();
      await memoTree.refresh();
    })),
    vscode.commands.registerCommand('commitReview.archive', () => reportErrors(async () => {
      await archive();
      await memoTree.refresh();
    })),
  );
  refresh();
  return { memoTree };
}

/** REVIEW.md가 놓일 현재 폴더. 저장소나 폴더를 열지 않았으면 undefined(사이드바는 빈 상태). */
async function findRoot(): Promise<vscode.Uri | undefined> {
  try {
    return currentRoot(await gitApi());
  } catch {
    return undefined;
  }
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

/** `리뷰 보관`: REVIEW.md를 ReviewArchive/<시간>.md로 옮긴다. 클립보드는 건드리지 않는다. */
async function archive(): Promise<void> {
  const root = currentRoot(await gitApi()).fsPath;
  const reviewPath = path.join(root, REVIEW_FILE);
  if (!existsSync(reviewPath)) {
    void vscode.window.showInformationMessage(t('There is no REVIEW.md to archive.'));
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

  void vscode.window.showInformationMessage(t('Archived to {0}.', archivePath));
}
