/**
 * Codex·Claude Code 공용 UserPromptSubmit hook.
 * OpenSpec 작업을 시작하는 프롬프트가 들어오면 저장소 루트의 REVIEW.md를 ReviewArchive로 옮기고,
 * 옮긴 경로를 additionalContext로 에이전트에 알린다. 어떤 경우에도 프롬프트를 막지 않는다(항상 exit 0).
 */
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import * as path from 'node:path';
import { ARCHIVE_DIR, REVIEW_FILE, archiveRelativePath } from './archive.js';

/** 아카이브를 일으키는 프롬프트 문구. 다른 하네스·명령을 추가할 때는 여기에 한 줄을 넣는다. */
export const TRIGGERS = [
  '$openspec-explore', '/openspec-explore', '/opsx:explore',
  '$openspec-propose', '/openspec-propose', '/opsx:propose',
  '$openspec-apply-change', '/openspec-apply-change', '/opsx:apply',
];

/** hook 입력 중 쓰는 필드. */
export interface HookInput {
  prompt?: string;
  cwd?: string;
}

/**
 * 트리거 문구가 독립된 단어로 있는지 본다.
 * 앞뒤가 공백이나 문자열 끝이어야 하므로 `skills/openspec-explore/SKILL.md` 같은 경로 언급에는 반응하지 않는다.
 */
export function hasTrigger(prompt: string): boolean {
  return TRIGGERS.some(trigger => new RegExp(`(^|\\s)${escapeRegExp(trigger)}(?=\\s|$)`).test(prompt));
}

/** 입력을 처리하고 에이전트에 넘길 컨텍스트를 돌려준다. 할 일이 없으면 undefined. */
export function handlePrompt(input: HookInput, now = new Date()): string | undefined {
  if (!input.prompt || !input.cwd || !hasTrigger(input.prompt)) return undefined;
  // Git 저장소 밖이면 확장과 같이 작업 폴더(cwd)의 REVIEW.md를 쓴다.
  const root = repositoryRoot(input.cwd) ?? input.cwd;
  const reviewPath = path.join(root, REVIEW_FILE);
  if (!existsSync(reviewPath)) return undefined;

  try {
    const archivePath = archiveRelativePath(now, relative => existsSync(path.join(root, relative)));
    mkdirSync(path.join(root, ARCHIVE_DIR), { recursive: true });
    // rename은 대상이 있으면 덮어쓰므로, 덮어쓰지 않는 복사(COPYFILE_EXCL) 뒤 원본을 지운다.
    copyFileSync(reviewPath, path.join(root, archivePath), constants.COPYFILE_EXCL);
    unlinkSync(reviewPath);
    return `Review memo \`${REVIEW_FILE}\` was moved to \`${archivePath}\`. Read that file as the review memo for this task.`;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `Could not archive review memo \`${REVIEW_FILE}\` (${reason}). Read \`${REVIEW_FILE}\` in place.`;
  }
}

/** cwd가 속한 Git 저장소 루트. 저장소 밖이면 undefined. */
function repositoryRoot(cwd: string): string | undefined {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined;
  } catch {
    return undefined;
  }
}

/** 정규식 특수 문자를 이스케이프한다. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** stdin JSON을 읽어 처리하고, 컨텍스트가 있으면 두 하네스 공통 형식으로 stdout에 쓴다. */
function main(): void {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => (raw += chunk));
  process.stdin.on('end', () => {
    try {
      const context = handlePrompt(JSON.parse(raw) as HookInput);
      if (context) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context } }));
    } catch {
      // 입력이 깨졌으면 아무것도 하지 않는다. hook 실패로 프롬프트를 막지 않기 위해서다.
    }
    process.exit(0);
  });
}

if (require.main === module) main();
