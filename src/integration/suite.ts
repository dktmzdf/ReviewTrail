/**
 * Extension Development Host 안에서 실행되는 통합 검증. 커밋이 있는 저장소면 spec Success Criteria 1~9를,
 * Git이 아니거나 커밋이 없는 폴더면 `커밋 미지정` 섹션 동작을 확인한다.
 * 입력창은 정해 둔 답을 돌려주도록 바꿔치기하고, 오류 알림은 실패로 처리한다.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { GitExtension } from '../git.js';
import type { MemoTreeProvider } from '../memoTree.js';

const t = vscode.l10n.t;
let nextAnswer: string | undefined;
let memoTree: MemoTreeProvider;
const errors: string[] = [];

/** VS Code 테스트 러너가 부르는 진입점. 실패하면 throw해서 VS Code가 exit 1로 끝난다. */
export async function run(): Promise<void> {
  const window = vscode.window as { -readonly [K in keyof typeof vscode.window]: (typeof vscode.window)[K] };
  window.showInputBox = async () => nextAnswer;
  window.showErrorMessage = async (message: string) => (errors.push(message), undefined);

  const folder = vscode.workspace.workspaceFolders![0].uri.fsPath;
  const extension = vscode.extensions.all.find(e => e.id.endsWith('.commit-review-memo'))!;
  memoTree = (await extension.activate()).memoTree;
  step(`표시 언어: ${vscode.env.language}`);
  // 한국어로 띄웠으면 l10n 번들이 실제로 적용됐는지 본다. 기대값은 아래에서 모두 t()로 만들어 언어와 무관하게 비교한다.
  if (vscode.env.language === 'ko') assert.equal(t('No commit'), '커밋 미지정', '한국어 l10n 번들이 적용되지 않음');
  if (hasCommits(folder)) await commitScenario(folder);
  else await noCommitScenario(folder);
  console.log('[integration] 모두 통과');
}

/** 폴더가 커밋이 있는 Git 저장소인지 본다. */
function hasCommits(folder: string): boolean {
  try {
    execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: folder, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Git이 아니거나 커밋이 없는 폴더: 해시 없이 `커밋 미지정` 섹션에 쌓이고 넘기기도 되는지 본다. */
async function noCommitScenario(folder: string): Promise<void> {
  const aPath = path.join(folder, 'src/a.ts');
  const reviewPath = path.join(folder, 'REVIEW.md');
  const review = () => readFileSync(reviewPath, 'utf8');
  // 커밋 없는 저장소는 Git 확장이 저장소를 연 뒤에 실행해야 "저장소는 있지만 HEAD가 없는" 경로를 탄다.
  if (existsSync(path.join(folder, '.git'))) await waitForRepository(false);

  step('커밋 없음: 선택 → 커밋 미지정 섹션');
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(aPath));
  select(0, 0, 2, 0);
  await addMemo('해시 없는 메모');
  assert.equal(review(), `# ${t('Commit Review Memos')}\n\n## ${t('No commit')}\n\n### \`src/a.ts:1-2\`\n\n\`\`\`typescript\nexport const v1 = 1;\nexport const v2 = 2;\n\`\`\`\n\n- 해시 없는 메모\n`);

  step('커밋 없음: 선택 없음 → 같은 섹션에 메모만');
  select(0, 0, 0, 0);
  await addMemo('메모만');
  assert.match(review(), /- 해시 없는 메모\n\n- 메모만\n$/);

  step('커밋 없음: 사이드바 트리');
  assert.deepEqual(tree(), [{ heading: t('No commit'), items: [
    { kind: 'location', location: 'src/a.ts:1-2', code: 'export const v1 = 1;\nexport const v2 = 2;', memos: [{ kind: 'memo', text: '해시 없는 메모' }] },
    { kind: 'memo', text: '메모만' },
  ] }]);

  step('커밋 없음: 리뷰 보관');
  await vscode.commands.executeCommand('commitReview.archive');
  assertNoErrors();
  assert.ok(!existsSync(reviewPath), 'REVIEW.md가 남아 있음');
  assert.equal(readdirSync(path.join(folder, 'ReviewArchive')).length, 1);
  assert.deepEqual(tree(), []);
}

/** 커밋 두 개인 저장소: spec Success Criteria 1~6. */
async function commitScenario(repo: string): Promise<void> {
  const rev = (ref: string) => execFileSync('git', ['rev-parse', ref], { cwd: repo, encoding: 'utf8' }).trim();
  const [first, second] = [rev('HEAD~1'), rev('HEAD')];
  const short = (hash: string) => hash.slice(0, 7);
  const aPath = path.join(repo, 'src/a.ts');
  const reviewPath = path.join(repo, 'REVIEW.md');
  const review = () => readFileSync(reviewPath, 'utf8');
  const gitUri = (ref: string) => vscode.Uri.file(aPath).with({ scheme: 'git', query: JSON.stringify({ path: aPath, ref }) });

  await waitForRepository(true);

  step('1. 커밋 diff 오른쪽 선택 → 그 커밋 섹션');
  await vscode.commands.executeCommand('vscode.diff', gitUri(first), gitUri(second), 'a.ts (diff)');
  assert.ok(vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputTextDiff, 'diff 탭이 아님');
  select(1, 0, 3, 0);
  await addMemo('오른쪽 메모');
  assert.match(review(), new RegExp(`^# ${t('Commit Review Memos')}\\n\\n## ${short(second)} — 둘째 커밋: Provider 선택 추가\\n\\n### \`src/a.ts:2-3\`\\n\\n\`\`\`typescript\\nexport const v2 = 200;\\nexport const v3 = 300;\\n\`\`\`\\n\\n- 오른쪽 메모\\n$`));

  step('1. 커밋 diff 왼쪽 선택 → 같은 커밋 섹션');
  // 창이 OS 포커스를 가져야 편집기 포커스가 옮겨진다. Wayland 데스크톱에서는 못 가지므로 xvfb-run으로 실행한다.
  await vscode.commands.executeCommand('workbench.action.compareEditor.focusSecondarySide');
  await waitFor(() => JSON.parse(vscode.window.activeTextEditor!.document.uri.query).ref === first, '왼쪽 창에 포커스되지 않음 (xvfb-run으로 실행했는지 확인)');
  select(0, 0, 0, 5);
  await addMemo('왼쪽 메모');
  assert.equal(review().match(/^## /gm)?.length, 1, '왼쪽 선택이 새 섹션을 만듦');
  assert.match(review(), /### `src\/a\.ts:1`\n\n```typescript\nexpor\n```\n\n- 왼쪽 메모\n$/);

  const gitlens = vscode.extensions.getExtension('eamodio.gitlens');
  if (!gitlens) {
    step('GitLens diff: GitLens가 없어 건너뜀 (VSCODE_TEST_EXTENSIONS로 넣을 수 있음)');
  } else {
    step('GitLens diff → 그 커밋 섹션');
    await gitlens.activate();
    // GitLens 자체 명령으로 열어야 GitLens가 실제로 만드는 gitlens: URI를 검증할 수 있다.
    const file = vscode.Uri.file(aPath);
    await vscode.commands.executeCommand('gitlens.diffWith', { repoPath: repo, lhs: { sha: first, uri: file }, rhs: { sha: second, uri: file } });
    await waitFor(() => vscode.window.activeTextEditor?.document.uri.scheme === 'gitlens', 'GitLens diff가 열리지 않음', 15000);
    select(6, 0, 7, 0);
    await addMemo('GitLens 메모');
    assert.equal(review().match(/^## /gm)?.length, 1, 'GitLens diff가 새 섹션을 만듦');
    assert.match(review(), /### `src\/a\.ts:7`\n\n```typescript\nexport const v7 = 7;\n```\n\n- GitLens 메모\n$/);
  }

  step('2. 다른 커밋 문서 → 별도 섹션');
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(gitUri(first)));
  select(4, 0, 5, 0);
  await addMemo('첫 커밋 메모');
  assert.match(review(), new RegExp(`\\n## ${short(first)} — 첫 커밋\\n\\n### \`src/a.ts:5\``));

  step('3·4. 일반 파일 → HEAD 섹션, 선택 없음 → 메모 줄만');
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(aPath));
  select(0, 0, 0, 0);
  await addMemo('메모만');
  assert.match(review(), new RegExp(`\\n## HEAD \\(${short(second)}\\) — 둘째 커밋: Provider 선택 추가\\n\\n- 메모만\\n$`));

  step('4. Esc → 파일 그대로');
  const before = review();
  await addMemo(undefined);
  assert.equal(review(), before);

  step('저장 안 된 REVIEW.md 편집 보존');
  const reviewDoc = await vscode.workspace.openTextDocument(reviewPath);
  const edit = new vscode.WorkspaceEdit();
  edit.insert(reviewDoc.uri, new vscode.Position(1, 0), '\n사용자 편집\n');
  assert.ok(await vscode.workspace.applyEdit(edit));
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(aPath));
  select(9, 0, 9, 3);
  await addMemo('마지막 메모');
  assert.ok(review().startsWith(`# ${t('Commit Review Memos')}\n\n사용자 편집\n`));
  assert.match(review(), /- 마지막 메모\n$/);

  step('6. 사이드바: 섹션 → 위치 → 메모');
  const sections = tree();
  assert.deepEqual(sections.map(s => s.heading), [`${short(second)} — 둘째 커밋: Provider 선택 추가`, `${short(first)} — 첫 커밋`, `HEAD (${short(second)}) — 둘째 커밋: Provider 선택 추가`]);
  assert.deepEqual(sections[0].items[0], { kind: 'location', location: 'src/a.ts:2-3', code: 'export const v2 = 200;\nexport const v3 = 300;', memos: [{ kind: 'memo', text: '오른쪽 메모' }] });
  assert.deepEqual(sections[2].items.map(i => i.kind === 'memo' ? i.text : i.location), ['메모만', 'src/a.ts:10']);

  step('7. 직접 편집 후 저장 → 사이드바 갱신, 코드 블록 안 ## 무시');
  await reviewDoc.save();
  const direct = new vscode.WorkspaceEdit();
  direct.insert(reviewDoc.uri, reviewDoc.positionAt(reviewDoc.getText().length), '\n## 직접 쓴 섹션\n\n```md\n## 가짜\n```\n\n- 직접 쓴 메모\n');
  assert.ok(await vscode.workspace.applyEdit(direct));
  await reviewDoc.save();
  await waitFor(() => tree().length === 4, '저장한 편집이 사이드바에 반영되지 않음');
  assert.deepEqual(tree()[3], { heading: '직접 쓴 섹션', items: [{ kind: 'memo', text: '직접 쓴 메모' }] });

  step('8. 리뷰 보관 → ReviewArchive 이동, 클립보드 그대로, 사이드바 비움');
  const archived = review();
  await vscode.env.clipboard.writeText('클립보드 원래 값');
  await vscode.commands.executeCommand('commitReview.archive');
  assertNoErrors();
  assert.ok(!existsSync(reviewPath), 'REVIEW.md가 남아 있음');
  const [archiveName] = readdirSync(path.join(repo, 'ReviewArchive'));
  assert.match(archiveName, /^\d{4}-\d{2}-\d{2}_\d{6}\.md$/);
  assert.equal(readFileSync(path.join(repo, 'ReviewArchive', archiveName), 'utf8'), archived);
  assert.equal(await vscode.env.clipboard.readText(), '클립보드 원래 값');
  assert.deepEqual(tree(), []);

  step('9. REVIEW.md 없을 때 보관 → 아무것도 안 바뀜');
  await vscode.commands.executeCommand('commitReview.archive');
  assertNoErrors();
  assert.deepEqual(readdirSync(path.join(repo, 'ReviewArchive')), [archiveName]);

}

/** 내장 Git 확장이 작업 폴더 저장소를 열 때까지 기다린다. requireHead면 HEAD 커밋까지 읽힐 때까지 기다린다. */
async function waitForRepository(requireHead: boolean): Promise<void> {
  const extension = vscode.extensions.getExtension<GitExtension>('vscode.git')!;
  const api = (extension.isActive ? extension.exports : await extension.activate()).getAPI(1);
  for (let i = 0; i < 100; i++) {
    const repository = api.repositories[0];
    if (repository && (!requireHead || repository.state.HEAD?.commit)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Git 저장소가 열리지 않음');
}

/** 조건이 참이 될 때까지 기다린다(기본 3초). 포커스 이동과 다른 확장의 편집기 열기는 명령이 끝난 뒤 비동기로 반영된다. */
async function waitFor(condition: () => boolean, message: string, timeoutMs = 3000): Promise<void> {
  for (let i = 0; i < timeoutMs / 100; i++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(message);
}

/** 활성 편집기 선택을 바꾼다. */
function select(startLine: number, startChar: number, endLine: number, endChar: number): void {
  vscode.window.activeTextEditor!.selection = new vscode.Selection(startLine, startChar, endLine, endChar);
}

/** 입력창 답을 정해 두고 메모 추가 명령을 실행한다. */
async function addMemo(answer: string | undefined): Promise<void> {
  nextAnswer = answer;
  await vscode.commands.executeCommand('commitReview.addMemo');
  assertNoErrors();
}

/** 확장이 오류 알림을 띄웠으면 실패시킨다. */
function assertNoErrors(): void {
  assert.deepEqual(errors.splice(0), []);
}

/** 사이드바 트리 내용. */
function tree() {
  return memoTree.snapshot();
}

/** 진행 단계를 출력한다. */
function step(name: string): void {
  console.log(`[integration] ${name}`);
}
