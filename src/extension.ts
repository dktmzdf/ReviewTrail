import { existsSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { ARCHIVE_DIR, REVIEW_FILE, archiveRelativePath } from './archive.js';
import { UserError, currentRoot, gitApi, resolveReviewTarget } from './commitContext.js';
import { applyHookToFile, hookCommand, hookTargets, type HookResult } from './hookInstall.js';
import { REVIEW_HEADER, planInsertion } from './reviewFile.js';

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
  const answer = await vscode.window.showWarningMessage(
    'Claude Code·Codex 사용자 설정에 리뷰 아카이브 hook을 등록할까?',
    { modal: true, detail: `${targets.map(t => t.file).join('\n')}\n\n기존 항목은 지우지 않고 이 확장의 hook만 추가하거나 경로를 바꿔.` },
    '등록',
  );
  if (answer !== '등록') return;

  const command = hookCommand(extensionPath);
  const lines = targets.map(target => `${target.name}: ${describe(applyHookToFile(target.file, command, true))}`);
  void vscode.window.showInformationMessage(`${lines.join(' · ')}. Codex는 /hooks에서 승인해야 실행돼.`);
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
        const note = target.name === 'Codex' ? ' Codex는 /hooks에서 다시 승인해야 실행돼.' : '';
        void vscode.window.showInformationMessage(`${target.name} 리뷰 hook을 현재 확장 경로로 바꿨어.${note}`);
      }
    } catch (error) {
      void vscode.window.showWarningMessage(`${target.name} 리뷰 hook을 갱신하지 못했어: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** 처리 결과를 사람이 읽는 말로 바꾼다. */
function describe(result: HookResult): string {
  return { added: '추가함', updated: '경로 바꿈', unchanged: '이미 등록됨', absent: '없음' }[result];
}

/** 명령 실행 중 오류를 알림으로 보여 준다. UserError가 아닌 오류는 원인 메시지를 함께 보여 준다. */
async function reportErrors(command: () => Promise<void>): Promise<void> {
  try {
    await command();
  } catch (error) {
    const message = error instanceof UserError ? error.message : `커밋 리뷰 메모 오류: ${error instanceof Error ? error.message : String(error)}`;
    void vscode.window.showErrorMessage(message);
  }
}

/** `리뷰 메모 추가`: 커밋·선택 정보를 판별하고, 한 줄 메모를 받아 REVIEW.md에 넣는다. */
async function addMemo(): Promise<void> {
  const target = await resolveReviewTarget(await gitApi());
  const memo = await vscode.window.showInputBox({
    title: '리뷰 메모 추가',
    prompt: target.entry.location ? `${target.entry.sectionKey} · ${target.entry.location}` : target.entry.sectionKey,
    placeHolder: '메모를 한 줄로 적어 줘',
    validateInput: value => (value.trim() ? undefined : '메모를 적어 줘'),
  });
  if (memo === undefined) return;

  await insertIntoReviewFile(target.root, { ...target.entry, memo: memo.trim() });
  vscode.window.setStatusBarMessage(`REVIEW.md에 추가: ${target.entry.sectionKey}`, 3000);
}

/**
 * REVIEW.md에 항목을 넣고 저장한다.
 * 파일을 직접 쓰지 않고 WorkspaceEdit을 쓰는 이유: 편집기에 저장 안 된 사용자 편집이 있어도 그 버퍼 위에 삽입해 유실을 막는다.
 */
async function insertIntoReviewFile(root: vscode.Uri, entry: Parameters<typeof planInsertion>[1]): Promise<void> {
  const reviewUri = vscode.Uri.joinPath(root, REVIEW_FILE);
  if (!existsSync(reviewUri.fsPath)) await vscode.workspace.fs.writeFile(reviewUri, new TextEncoder().encode(REVIEW_HEADER));

  const document = await vscode.workspace.openTextDocument(reviewUri);
  const { offset, insert } = planInsertion(document.getText(), entry);
  const edit = new vscode.WorkspaceEdit();
  edit.insert(reviewUri, document.positionAt(offset), insert);
  if (!(await vscode.workspace.applyEdit(edit))) throw new UserError('REVIEW.md에 쓰지 못했어.');
  if (!(await document.save())) throw new UserError('REVIEW.md를 저장하지 못했어.');
}

/** `리뷰 넘기기`: REVIEW.md를 ReviewArchive로 옮기고, $openspec-explore 프롬프트를 클립보드에 넣는다. */
async function handOff(): Promise<void> {
  const root = currentRoot(await gitApi()).fsPath;
  const reviewPath = path.join(root, REVIEW_FILE);
  if (!existsSync(reviewPath)) {
    void vscode.window.showInformationMessage('넘길 REVIEW.md가 없어.');
    return;
  }

  // 저장 안 된 편집이 있으면 먼저 저장해야 아카이브에 빠짐없이 들어간다.
  const openDocument = vscode.workspace.textDocuments.find(d => d.uri.fsPath === reviewPath);
  if (openDocument?.isDirty && !(await openDocument.save())) throw new UserError('REVIEW.md를 저장하지 못했어.');

  const archivePath = archiveRelativePath(new Date(), relative => existsSync(path.join(root, relative)));
  await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.join(root, ARCHIVE_DIR)));
  // renameFile을 쓰면 열려 있던 REVIEW.md 편집기가 새 경로를 따라간다.
  const edit = new vscode.WorkspaceEdit();
  edit.renameFile(vscode.Uri.file(reviewPath), vscode.Uri.file(path.join(root, archivePath)), { overwrite: false });
  if (!(await vscode.workspace.applyEdit(edit))) throw new UserError('REVIEW.md를 옮기지 못했어.');

  await vscode.env.clipboard.writeText(handOffPrompt(archivePath));
  void vscode.window.showInformationMessage(`${archivePath}로 옮겼어. $openspec-explore 프롬프트를 클립보드에 복사했어.`);
}

/** 아카이브 경로를 넣은 $openspec-explore 프롬프트. */
function handOffPrompt(archivePath: string): string {
  return `$openspec-explore ${archivePath}의 검증 메모를 읽고 관련 코드와 OpenSpec spec을 함께 보자. 각 항목의 현재 동작과 원하는 동작을 정리하고, 의도가 애매한 항목은 나한테 물어봐 줘.`;
}
