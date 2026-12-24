/**
 * REVIEW.md 아카이브 규칙. vscode에 의존하지 않아 node:test로 바로 검증한다.
 */

export const REVIEW_FILE = 'REVIEW.md';
export const ARCHIVE_DIR = 'ReviewArchive';

/**
 * 저장소 루트 기준 아카이브 경로 `ReviewArchive/YYYY-MM-DD_HHmmss.md`를 정한다.
 * 같은 이름이 이미 있으면 `_2`, `_3`…을 붙여 기존 아카이브를 덮어쓰지 않는다.
 */
export function archiveRelativePath(now: Date, exists: (relativePath: string) => boolean): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  let candidate = `${ARCHIVE_DIR}/${stamp}.md`;
  for (let n = 2; exists(candidate); n++) candidate = `${ARCHIVE_DIR}/${stamp}_${n}.md`;
  return candidate;
}
