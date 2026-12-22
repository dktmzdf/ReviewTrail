/**
 * Claude Code·Codex 사용자 설정에 이 확장의 UserPromptSubmit hook을 등록·갱신한다.
 * vscode에 의존하지 않는다. 기존 항목은 지우지 않고, 이 확장의 hook 명령만 추가하거나 경로를 바꾼다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import * as path from 'node:path';

/** hook을 등록할 설정 파일. */
export interface HookTarget {
  name: 'Claude Code' | 'Codex';
  file: string;
}

/** 설정 파일 하나를 처리한 결과. */
export type HookResult = 'added' | 'updated' | 'unchanged' | 'absent';

/** 두 하네스의 사용자 수준 hook 설정 파일. Codex는 CODEX_HOME이 있으면 그 아래를 쓴다. */
export function hookTargets(env: NodeJS.ProcessEnv = process.env, home = homedir()): HookTarget[] {
  return [
    { name: 'Claude Code', file: path.join(home, '.claude', 'settings.json') },
    { name: 'Codex', file: path.join(env.CODEX_HOME ?? path.join(home, '.codex'), 'hooks.json') },
  ];
}

/** 확장 설치 폴더의 hook 실행 명령. 경로에 공백이 있어도 되도록 따옴표로 감싼다. */
export function hookCommand(extensionPath: string): string {
  return `node "${path.join(extensionPath, 'out', 'hook.js')}"`;
}

/**
 * 이 확장이 등록한 hook 명령인지 본다. 설치 폴더 이름(`<publisher>.commit-review-memo-<버전>`)으로 알아본다.
 * 버전이 바뀌어 폴더 이름이 달라져도 같은 hook으로 인식해 경로만 바꾸기 위해서다.
 */
export function isOwnHookCommand(command: unknown): boolean {
  return typeof command === 'string' && /commit-review-memo[^/\\]*[/\\]out[/\\]hook\.js"?\s*$/.test(command);
}

type HookEntry = { type?: string; command?: unknown; [key: string]: unknown };
type HookGroup = { hooks?: HookEntry[]; [key: string]: unknown };
type HookConfig = { hooks?: Record<string, HookGroup[] | undefined>; [key: string]: unknown };

/**
 * 설정 객체에 hook을 넣거나 경로를 바꾼다. 이 확장의 hook 명령이 있으면 command만 바꾸고, 없으면 새 그룹을 추가한다.
 * addIfMissing이 false면 이미 있는 항목만 갱신한다(업데이트 후 자동 갱신용).
 */
export function upsertHook(config: HookConfig, command: string, addIfMissing: boolean): HookResult {
  const groups = config.hooks?.UserPromptSubmit ?? [];
  const own = groups.flatMap(group => group.hooks ?? []).filter(hook => isOwnHookCommand(hook.command));

  if (own.length > 0) {
    if (own.every(hook => hook.command === command)) return 'unchanged';
    for (const hook of own) hook.command = command;
    return 'updated';
  }
  if (!addIfMissing) return 'absent';

  config.hooks ??= {};
  config.hooks.UserPromptSubmit = [...groups, { hooks: [{ type: 'command', command, timeout: 10 }] }];
  return 'added';
}

/**
 * 설정 파일 하나에 hook을 반영한다. 파일이 없으면 addIfMissing일 때만 새로 만든다.
 * JSON이 깨져 있으면 사용자 파일을 덮어쓰지 않도록 오류를 던진다.
 */
export function applyHookToFile(file: string, command: string, addIfMissing: boolean): HookResult {
  if (!existsSync(file)) {
    if (!addIfMissing) return 'absent';
    mkdirSync(path.dirname(file), { recursive: true });
    writeConfig(file, {}, command);
    return 'added';
  }

  let config: HookConfig;
  try {
    config = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Left ${file} untouched because it is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const result = upsertHook(config, command, addIfMissing);
  if (result === 'added' || result === 'updated') writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return result;
}

/** 빈 설정에 hook을 넣어 새 파일로 쓴다. */
function writeConfig(file: string, config: HookConfig, command: string): void {
  upsertHook(config, command, true);
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}
