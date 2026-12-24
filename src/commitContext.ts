import * as path from 'node:path';
import * as vscode from 'vscode';
import type { API, GitExtension, Repository } from './git.js';
import { formatLocation, lineRange, type ReviewEntry } from './reviewFile.js';

const t = vscode.l10n.t;


/** 메모를 넣을 폴더(REVIEW.md가 놓일 곳)와, 메모를 뺀 나머지 항목 정보. */
export interface ReviewTarget {
  root: vscode.Uri;
  entry: Omit<ReviewEntry, 'memo'>;
}

type Section = Pick<ReviewEntry, 'sectionKey' | 'subject'>;

/** 사용자에게 그대로 보여 줄 수 있는 오류. */
export class UserError extends Error {}

/**
 * 내장 Git 확장 API를 가져온다. Git 확장이 꺼져 있으면 undefined를 돌려줘 Git 없이 동작하게 한다.
 * 확장이 막 켜진 직후에는 저장소 목록이 비어 있어 Git 저장소를 Git 밖으로 오판할 수 있으므로, 초기화를 최대 5초 기다린다.
 */
export async function gitApi(): Promise<API | undefined> {
  const extension = vscode.extensions.getExtension<GitExtension>('vscode.git');
  if (!extension) return undefined;
  const api = (extension.isActive ? extension.exports : await extension.activate()).getAPI(1);
  if (api.state === 'uninitialized') {
    await new Promise<void>(resolve => {
      const subscription = api.onDidChangeState(() => (subscription.dispose(), resolve()));
      setTimeout(() => (subscription.dispose(), resolve()), 5000);
    });
  }
  return api;
}

/** REVIEW.md가 놓일 폴더(사이드바와 `리뷰 보관`이 쓴다). 활성 편집기의 저장소나 작업 폴더를 쓰고, 편집기가 없으면 하나뿐인 저장소나 작업 폴더를 쓴다. */
export function currentRoot(git: API | undefined): vscode.Uri {
  const editor = vscode.window.activeTextEditor;
  if (editor) {
    const fileUri = fileUriOf(commitDocumentUri(editor));
    const root = git?.getRepository(fileUri)?.rootUri ?? vscode.workspace.getWorkspaceFolder(fileUri)?.uri;
    if (root) return root;
  }
  const root = soleRepository(git)?.rootUri ?? soleWorkspaceFolder();
  if (!root) throw new UserError(t('Open a repository or folder first.'));
  return root;
}

/**
 * 활성 탭·편집기에서 섹션 키, 제목, 위치, 코드를 판별한다.
 * 커밋 diff면 그 커밋, 일반 파일·index·작업 트리면 HEAD, Git 저장소 밖이거나 커밋이 없으면 `커밋 미지정`을 쓴다.
 */
export async function resolveReviewTarget(git: API | undefined): Promise<ReviewTarget> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return targetWithoutEditor(git);

  const docUri = commitDocumentUri(editor);
  const fileUri = fileUriOf(docUri);
  const ref = commitRefOf(docUri);
  const repository = git?.getRepository(fileUri) ?? undefined;

  if (!repository) {
    // Git 저장소 밖: 해시 없이 작업 폴더 루트의 REVIEW.md에 넣는다.
    const root = vscode.workspace.getWorkspaceFolder(fileUri)?.uri;
    if (!root) throw new UserError(t('This file is outside the workspace. Open the folder that contains it first.'));
    return { root, entry: { ...noCommitSection(), ...selectionOf(editor, root, fileUri) } };
  }

  const section = ref ? await commitSection(repository, ref) : await headSection(repository);
  return { root: repository.rootUri, entry: { ...section, ...selectionOf(editor, repository.rootUri, fileUri) } };
}

/** 편집기가 없을 때: 하나뿐인 저장소의 HEAD나, 하나뿐인 작업 폴더의 `커밋 미지정`에 메모만 넣는다. */
async function targetWithoutEditor(git: API | undefined): Promise<ReviewTarget> {
  const repository = soleRepository(git);
  if (repository) return { root: repository.rootUri, entry: await headSection(repository) };
  const root = soleWorkspaceFolder();
  if (!root) throw new UserError(t('Open a folder or file first.'));
  return { root, entry: noCommitSection() };
}

/**
 * 커밋을 판별할 문서 URI. diff 탭이면 오른쪽(modified) 문서를 쓴다.
 * 왼쪽(이전 버전)을 선택해도 그 커밋에 대한 리뷰이기 때문이다.
 */
function commitDocumentUri(editor: vscode.TextEditor): vscode.Uri {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  const docUri = editor.document.uri.toString();
  if (input instanceof vscode.TabInputTextDiff && (input.original.toString() === docUri || input.modified.toString() === docUri)) {
    return input.modified;
  }
  return editor.document.uri;
}

/**
 * 문서 URI의 커밋 ref. 커밋이 아니면(작업 트리 `""`, index `~`, `HEAD`, 일반 파일) undefined.
 * `git:`은 내장 Git 확장, `gitlens:`은 GitLens가 query JSON의 ref에 리비전을 넣는다.
 */
function commitRefOf(uri: vscode.Uri): string | undefined {
  if (uri.scheme === 'file') return undefined;
  if (uri.scheme !== 'git' && uri.scheme !== 'gitlens') throw new UserError(t('Cannot tell the commit for this document ({0}:).', uri.scheme));

  let ref: unknown;
  try {
    ref = uri.query ? JSON.parse(uri.query).ref : undefined;
  } catch {
    throw new UserError(t('Could not read the commit from this diff document.'));
  }
  if (typeof ref !== 'string') return undefined;
  // GitLens는 브랜치 이름의 `/`를 ` ∕ `로 바꿔 둔다.
  const normalized = ref.replaceAll(' ∕ ', '/');
  return ['', '~', 'HEAD'].includes(normalized) ? undefined : normalized;
}

/** git:/gitlens: URI의 path는 실제 파일의 절대 경로라서 file URI로 바꿔 저장소를 찾는다. */
function fileUriOf(uri: vscode.Uri): vscode.Uri {
  return uri.scheme === 'file' ? uri : vscode.Uri.file(uri.path);
}

/** 열린 저장소가 하나뿐이면 그 저장소. */
function soleRepository(git: API | undefined): Repository | undefined {
  return git?.repositories.length === 1 ? git.repositories[0] : undefined;
}

/** 작업 폴더가 하나뿐이면 그 폴더. */
function soleWorkspaceFolder(): vscode.Uri | undefined {
  const folders = vscode.workspace.workspaceFolders ?? [];
  return folders.length === 1 ? folders[0].uri : undefined;
}

/** 해시 없는 섹션: Git 밖이거나 커밋이 없을 때. 표시 언어에 따라 `No commit` / `커밋 미지정`. */
function noCommitSection(): Section {
  return { sectionKey: t('No commit'), subject: '' };
}

/** 커밋 diff의 섹션: `abc1234`. */
async function commitSection(repository: Repository, ref: string): Promise<Section> {
  const commit = await getCommit(repository, ref);
  return { sectionKey: commit.hash.slice(0, 7), subject: firstLine(commit.message) };
}

/** 일반 파일의 섹션: `HEAD (abc1234)`. 커밋이 하나도 없는 저장소면 `커밋 미지정`. */
async function headSection(repository: Repository): Promise<Section> {
  const head = repository.state.HEAD?.commit;
  if (!head) return noCommitSection();
  const commit = await getCommit(repository, head);
  return { sectionKey: `HEAD (${commit.hash.slice(0, 7)})`, subject: firstLine(commit.message) };
}

/** ref로 커밋을 조회하고, 실패하면 어떤 ref였는지 알려 준다. */
async function getCommit(repository: Repository, ref: string) {
  try {
    return await repository.getCommit(ref);
  } catch {
    throw new UserError(t('Commit {0} not found.', ref));
  }
}

/** 선택이 있으면 root 기준 위치·코드·언어, 없으면 빈 객체. */
function selectionOf(editor: vscode.TextEditor, root: vscode.Uri, fileUri: vscode.Uri): Partial<ReviewEntry> {
  const { selection, document } = editor;
  if (selection.isEmpty) return {};
  const relativePath = path.relative(root.fsPath, fileUri.fsPath).split(path.sep).join('/');
  return {
    location: formatLocation(relativePath, lineRange(selection.start, selection.end)),
    code: document.getText(selection),
    language: document.languageId,
  };
}

/** 커밋 메시지의 첫 줄. */
function firstLine(message: string): string {
  return message.split('\n')[0].trim();
}
