import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { REVIEW_FILE } from './archive.js';
import { parseReview, type ParsedLocation, type ParsedMemo, type ParsedSection } from './reviewFile.js';

/** 트리의 한 노드: 섹션, 위치, 메모. */
export type MemoNode = { kind: 'section'; section: ParsedSection } | ParsedLocation | ParsedMemo;

/**
 * 사이드바 메모 트리. REVIEW.md를 디스크에서 읽어 파싱만 하고, 파일을 바꾸지 않는다.
 * REVIEW.md가 유일한 원본이라 직접 편집과 사이드바가 어긋나지 않는다.
 */
export class MemoTreeProvider implements vscode.TreeDataProvider<MemoNode> {
  private sections: ParsedSection[] = [];
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  /** findRoot는 REVIEW.md가 놓일 폴더를 돌려준다. 폴더가 없으면 undefined. */
  constructor(private readonly findRoot: () => Promise<vscode.Uri | undefined>) {}

  /** REVIEW.md를 다시 읽고 트리와 보관 버튼 표시 여부(`commitReview.hasReview`)를 갱신한다. */
  async refresh(): Promise<void> {
    const root = await this.findRoot();
    const reviewPath = root && path.join(root.fsPath, REVIEW_FILE);
    const exists = reviewPath !== undefined && existsSync(reviewPath);
    this.sections = exists ? parseReview(readFileSync(reviewPath, 'utf8')) : [];
    await vscode.commands.executeCommand('setContext', 'commitReview.hasReview', exists);
    this.changed.fire();
  }

  /** 현재 트리 내용. 통합 검증이 화면 대신 읽는다. */
  snapshot(): readonly ParsedSection[] {
    return this.sections;
  }

  /** 노드의 자식. 최상위는 섹션, 섹션 아래는 위치와 위치 없는 메모, 위치 아래는 메모. */
  getChildren(node?: MemoNode): MemoNode[] {
    if (!node) return this.sections.map(section => ({ kind: 'section', section }));
    if (node.kind === 'section') return node.section.items;
    if (node.kind === 'location') return node.memos;
    return [];
  }

  /** 노드를 화면 항목으로 바꾼다. 보기 전용이라 클릭 명령은 없다. */
  getTreeItem(node: MemoNode): vscode.TreeItem {
    const expanded = vscode.TreeItemCollapsibleState.Expanded;
    if (node.kind === 'section') {
      const item = new vscode.TreeItem(node.section.heading, node.section.items.length ? expanded : vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon('git-commit');
      return item;
    }
    if (node.kind === 'location') {
      const item = new vscode.TreeItem(node.location, node.memos.length ? expanded : vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon('file-code');
      if (node.code) item.tooltip = new vscode.MarkdownString().appendCodeblock(node.code);
      return item;
    }
    const [label] = node.text.split('\n');
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    item.iconPath = new vscode.ThemeIcon('note');
    item.tooltip = node.text;
    return item;
  }
}
