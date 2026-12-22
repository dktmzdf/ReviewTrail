/**
 * 실제 VS Code에서 확장을 검증하는 실행기.
 * 임시 작업 폴더 세 종류(커밋 두 개인 저장소, Git이 아닌 폴더, 커밋 없는 저장소)를 만들고,
 * 각각 격리된 사용자·확장 폴더로 VS Code를 띄워 suite.js를 실행한다.
 * 사용: `VSCODE_BIN=<Electron 실행 파일> npm run test:vscode`.
 * `code` 같은 CLI 래퍼는 창을 띄우고 바로 끝나므로 쓸 수 없다. 공식 빌드는 `<설치 폴더>/code`,
 * code-oss는 `/usr/lib/electronNN/electron /usr/lib/code/code.mjs`처럼 앱 경로까지 공백으로 이어 준다.
 * VSCODE_TEST_EXTENSIONS에 확장 폴더 경로를 `:`로 이어 주면 격리된 확장 폴더에 복사해 함께 띄운다(예: GitLens).
 * VSCODE_LOCALE을 주면 그 표시 언어로 띄운다(한국어는 언어 팩을 VSCODE_TEST_EXTENSIONS로 함께 넣어야 한다).
 * VSCODE_EXTENSION_PATH를 주면 이 저장소 대신 그 폴더(예: 설치된 vsix 내용)를 검증 대상 확장으로 띄운다.
 * 그 폴더에는 out/integration/suite.js가 있어야 한다.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

const lines = () => Array.from({ length: 10 }, (_, i) => `export const v${i + 1} = ${i + 1};`);

/** src/a.ts 하나가 든 폴더를 만든다. */
function createPlainFolder(folder: string): void {
  mkdirSync(path.join(folder, 'src'), { recursive: true });
  writeFileSync(path.join(folder, 'src/a.ts'), `${lines().join('\n')}\n`);
}

/** 커밋이 하나도 없는 Git 저장소를 만든다. */
function createEmptyRepo(repo: string): void {
  createPlainFolder(repo);
  execFileSync('git', ['init', '-q'], { cwd: repo, stdio: 'ignore' });
}

/** 커밋 두 개(파일 추가 → 일부 수정)가 있는 저장소를 만든다. */
function createFixtureRepo(repo: string): void {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
  createEmptyRepo(repo);
  git('config', 'user.name', 'fixture');
  git('config', 'user.email', 'fixture@example.invalid');

  const content = lines();
  git('add', '.');
  git('commit', '-q', '-m', '첫 커밋');

  content[1] = 'export const v2 = 200;';
  content[2] = 'export const v3 = 300;';
  writeFileSync(path.join(repo, 'src/a.ts'), `${content.join('\n')}\n`);
  git('commit', '-q', '-am', '둘째 커밋: Provider 선택 추가');
}

/** 실행할 VS Code Electron 명령. 없으면 이유를 알리고 끝낸다. */
function vscodeCommand(): string {
  const command = process.env.VSCODE_BIN;
  if (!command) {
    console.error('VSCODE_BIN에 VS Code Electron 실행 파일 경로를 줘. 예: VSCODE_BIN=$HOME/.local/opt/VSCode-linux-x64/code');
    process.exit(2);
  }
  return command;
}

/** VSCODE_TEST_EXTENSIONS에 적힌 확장 폴더를 격리된 확장 폴더로 복사한다. 원본은 건드리지 않는다. */
function copyTestExtensions(extensionsDir: string): void {
  mkdirSync(extensionsDir, { recursive: true });
  for (const source of (process.env.VSCODE_TEST_EXTENSIONS ?? '').split(':').filter(Boolean)) {
    cpSync(source, path.join(extensionsDir, path.basename(source)), { recursive: true });
  }
}

const FIXTURES: [string, (dir: string) => void][] = [
  ['commits', createFixtureRepo],
  ['plain', createPlainFolder],
  ['empty-git', createEmptyRepo],
];

/** 작업 폴더 하나로 VS Code를 띄워 suite.js를 실행하고 종료 코드를 돌려준다. */
function runVSCode(work: string, name: string, folder: string): number {
  const extensionPath = process.env.VSCODE_EXTENSION_PATH ?? path.resolve(__dirname, '..', '..');
  // shortcut: 공백으로 나누므로 공백이 든 경로는 못 쓴다. 필요해지면 별도 환경 변수로 나눈다.
  const [bin, ...appArgs] = vscodeCommand().split(' ');
  console.log(`[integration] ===== 작업 폴더: ${name} =====`);
  const result = spawnSync(bin, [
    ...appArgs,
    folder,
    `--extensionDevelopmentPath=${extensionPath}`,
    `--extensionTestsPath=${path.join(extensionPath, 'out', 'integration', 'suite.js')}`,
    `--user-data-dir=${path.join(work, `user-${name}`)}`,
    `--extensions-dir=${path.join(work, 'extensions')}`,
    '--disable-workspace-trust',
    '--skip-welcome',
    '--skip-release-notes',
    '--new-window',
    ...(process.env.VSCODE_LOCALE ? [`--locale=${process.env.VSCODE_LOCALE}`] : []),
  ], { stdio: 'inherit' });
  return result.status ?? 1;
}

/** 작업 폴더를 차례로 만들고 검증한다. 하나라도 실패하면 그 종료 코드를 돌려준다. */
function main(): number {
  const work = mkdtempSync(path.join(tmpdir(), 'review-vscode-'));
  try {
    copyTestExtensions(path.join(work, 'extensions'));
    for (const [name, create] of FIXTURES) {
      const folder = path.join(work, name);
      create(folder);
      const status = runVSCode(work, name, folder);
      if (status !== 0) return status;
    }
    return 0;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

process.exit(main());
