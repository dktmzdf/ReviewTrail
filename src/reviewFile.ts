/**
 * REVIEW.md 본문 규칙. vscode에 의존하지 않으므로 node:test로 바로 검증한다.
 */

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
function headingOffsets(text: string): { line: string; offset: number }[] { // return value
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

/** 사이드바에 보일 메모 한 건. text는 첫 줄이 라벨이고, 바로 아래 이어 쓴 줄이 있으면 줄바꿈으로 붙는다. */
export interface ParsedMemo {
  kind: 'memo';
  text: string;
}

/** `### \`path:lines\`` 위치 하나와 그 코드, 그 위치에 달린 메모. */
export interface ParsedLocation {
  kind: 'location';
  location: string;
  code: string;
  memos: ParsedMemo[];
}

/** `## ` 섹션 하나. items는 파일에 나온 순서대로 위치와 위치 없는 메모를 담는다. */
export interface ParsedSection {
  heading: string;
  items: (ParsedLocation | ParsedMemo)[];
}

/**
 * REVIEW.md 본문을 사이드바용 섹션 → 위치 → 메모 구조로 읽는다.
 *
 * - 코드 펜스 안은 구조로 읽지 않는다. 위치 바로 뒤 첫 펜스만 그 위치의 코드로 잡는다.
 * - 위치 아래 첫 메모 묶음(빈 줄 없이 이어진 `- ` 줄)만 그 위치의 메모다.
 *   formatEntry는 위치마다 메모 한 줄을 쓰고, 선택 없이 추가한 메모는 빈 줄 뒤에 붙는다.
 *   그래서 빈 줄 뒤에 나온 메모는 위치가 아니라 섹션에 단 메모로 본다.
 * - 메모 바로 아래 이어 쓴 일반 줄은 그 메모에 붙인다. 그 밖의 줄(제목, 문단)은 무시한다.
 *   사용자가 형식 밖으로 고쳐도 트리가 깨지지 않게 하려는 것이다.
 */
export function parseReview(text: string): ParsedSection[] {
  const sections: ParsedSection[] = [];
  let section: ParsedSection | undefined;
  let location: ParsedLocation | undefined;
  let locationOpen = false;
  let memo: ParsedMemo | undefined;
  let fence: string | undefined;
  let code: string[] | undefined;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    const fenceMark = line.match(/^(`{3,}|~{3,})/)?.[1];

    if (fence !== undefined) {
      if (fenceMark && fenceMark[0] === fence[0] && fenceMark.length >= fence.length && line.trim() === fenceMark) {
        if (code && location) location.code = code.join('\n');
        fence = undefined;
        code = undefined;
      } else {
        code?.push(line);
      }
      continue;
    }

    if (fenceMark) {
      fence = fenceMark;
      // 위치 바로 뒤(메모가 아직 없을 때)의 첫 펜스만 그 위치의 코드다.
      code = locationOpen && location && location.memos.length === 0 && location.code === '' ? [] : undefined;
      memo = undefined;
      continue;
    }

    if (line.startsWith('## ')) {
      section = { heading: line.slice(3).trim(), items: [] };
      sections.push(section);
      location = undefined;
      locationOpen = false;
      memo = undefined;
    } else if (line.startsWith('### ')) {
      if (!section) continue;
      const heading = line.slice(4).trim();
      location = { kind: 'location', location: heading.match(/^`(.+)`$/)?.[1] ?? heading, code: '', memos: [] };
      section.items.push(location);
      locationOpen = true;
      memo = undefined;
    } else if (/^[-*] /.test(line)) {
      if (!section) continue;
      memo = { kind: 'memo', text: line.slice(2).trim() };
      if (locationOpen && location) location.memos.push(memo);
      else section.items.push(memo);
    } else if (line.trim() === '') {
      if (location && location.memos.length > 0) locationOpen = false;
      memo = undefined;
    } else if (memo) {
      memo.text += `\n${line.trim()}`;
    }
  }
  return sections;
}
