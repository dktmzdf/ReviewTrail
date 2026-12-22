/**
 * REVIEW.md 본문 규칙. vscode에 의존하지 않으므로 node:test로 바로 검증한다.
 */

/** 새 REVIEW.md의 첫 내용. */
export const REVIEW_HEADER = '# 커밋 검증 메모\n';

/** REVIEW.md에 넣을 메모 한 건. location과 code는 코드를 선택했을 때만 있다. */
export interface ReviewEntry {
  /** 섹션을 찾는 키. 커밋 diff면 `abc1234`, 일반 파일이면 `HEAD (abc1234)`. */
  sectionKey: string;
  /** 커밋 subject 첫 줄. 새 섹션 제목에만 쓴다. */
  subject: string;
  /** `src/a.ts:42-48` 형식의 위치. */
  location?: string;
  code?: string;
  language?: string;
  memo: string;
}

/** 편집기 위치. line과 character는 0부터 센다. */
export interface Pos {
  line: number;
  character: number;
}

/** 본문 문자열에서 삽입할 오프셋과 삽입할 문자열. */
export interface Insertion {
  offset: number;
  insert: string;
}

/** 선택 범위를 1부터 세는 줄 번호 범위로 바꾼다. 끝이 다음 줄 0열이면 그 줄은 빼는데, 줄 단위로 드래그하면 끝이 다음 줄 첫 칸에 걸리기 때문이다. */
export function lineRange(start: Pos, end: Pos): [number, number] {
  const endLine = end.line > start.line && end.character === 0 ? end.line - 1 : end.line;
  return [start.line + 1, endLine + 1];
}

/** 파일 경로와 줄 범위를 `path:42` 또는 `path:42-48`로 적는다. */
export function formatLocation(filePath: string, [start, end]: [number, number]): string {
  return start === end ? `${filePath}:${start}` : `${filePath}:${start}-${end}`;
}

/** 코드 안의 백틱 펜스보다 길게 펜스를 정해, 선택한 코드에 ``` 가 있어도 블록이 깨지지 않게 한다. */
export function fenceFor(code: string): string {
  const longestRun = Math.max(0, ...(code.match(/`+/g) ?? []).map(run => run.length));
  return '`'.repeat(Math.max(3, longestRun + 1));
}

/** 메모 한 건의 본문을 만든다. 끝 줄바꿈은 붙이지 않는다. */
export function formatEntry(entry: ReviewEntry): string {
  const memoLine = `- ${entry.memo}`;
  if (entry.location === undefined || entry.code === undefined) return memoLine;

  const code = entry.code.replace(/\r?\n$/, '');
  const fence = fenceFor(code);
  return [`### \`${entry.location}\``, '', `${fence}${entry.language ?? ''}`, code, fence, '', memoLine].join('\n');
}

/**
 * 기존 본문에 메모를 넣을 위치와 문자열을 계산한다.
 * 같은 섹션이 있으면 그 섹션 끝에, 없으면 파일 끝에 새 섹션을 만든다.
 * 기존 내용은 바꾸지 않고 삽입만 하므로 사용자가 고친 내용이 그대로 남는다.
 */
export function planInsertion(text: string, entry: ReviewEntry): Insertion {
  const body = formatEntry(entry);
  const section = findSection(text, entry.sectionKey);

  if (section) {
    const offset = trimEndOffset(text, section.end);
    return withFinalNewline(text, offset, `\n\n${body}`);
  }

  const heading = entry.subject ? `## ${entry.sectionKey} — ${entry.subject}` : `## ${entry.sectionKey}`;
  const offset = trimEndOffset(text, text.length);
  const lead = offset === 0 ? '' : '\n\n';
  return withFinalNewline(text, offset, `${lead}${heading}\n\n${body}`);
}

/** 섹션 키에 맞는 `## ` 섹션의 [시작, 끝) 오프셋을 찾는다. 코드 블록 안의 `## ` 줄은 제목으로 보지 않는다. */
export function findSection(text: string, sectionKey: string): { start: number; end: number } | undefined {
  const headings = headingOffsets(text);
  const index = headings.findIndex(h => h.line === `## ${sectionKey}` || h.line.startsWith(`## ${sectionKey} `));
  if (index < 0) return undefined;
  const end = index + 1 < headings.length ? headings[index + 1].offset : text.length;
  return { start: headings[index].offset, end };
}

/** 코드 펜스 밖에 있는 `## ` 제목 줄과 그 시작 오프셋을 순서대로 모은다. */
function headingOffsets(text: string): { line: string; offset: number }[] {
  const result: { line: string; offset: number }[] = [];
  let openFence: string | undefined;
  let offset = 0;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    const fence = line.match(/^(`{3,}|~{3,})/)?.[1];
    if (openFence === undefined) {
      if (fence) openFence = fence;
      else if (line.startsWith('## ')) result.push({ line, offset });
    } else if (fence && fence[0] === openFence[0] && fence.length >= openFence.length && line.trim() === fence) {
      openFence = undefined;
    }
    offset += rawLine.length + 1;
  }
  return result;
}

/** end 앞의 공백·줄바꿈을 건너뛴 오프셋. 섹션 사이 빈 줄 수를 일정하게 유지하려고 쓴다. */
function trimEndOffset(text: string, end: number): number {
  let offset = end;
  while (offset > 0 && /\s/.test(text[offset - 1])) offset--;
  return offset;
}

/** 삽입 뒤에 줄바꿈이 남지 않으면(줄바꿈 없이 끝난 파일) 붙인다. 뒤에 줄바꿈이 남으면 그 줄바꿈이 구분을 맡는다. */
function withFinalNewline(text: string, offset: number, insert: string): Insertion {
  return { offset, insert: text.slice(offset).includes('\n') ? insert : `${insert}\n` };
}
