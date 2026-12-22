/**
 * 내장 Git 확장(`vscode.git`) API 중 이 확장이 쓰는 부분만 적은 타입.
 * 원본: microsoft/vscode extensions/git/src/api/git.d.ts (VS Code 1.138.0 기준).
 */
import type { Event, Uri } from 'vscode';

/** 커밋 한 건. */
export interface Commit {
  readonly hash: string;
  readonly message: string;
}

/** 저장소의 현재 상태. */
export interface RepositoryState {
  readonly HEAD: { readonly commit?: string } | undefined;
}

/** Git 저장소 하나. */
export interface Repository {
  readonly rootUri: Uri;
  readonly state: RepositoryState;
  getCommit(ref: string): Promise<Commit>;
}

/** getAPI(1)이 돌려주는 API. */
export interface API {
  readonly state: 'uninitialized' | 'initialized'; // 첫 저장소 스캔이 끝나기 전
  readonly onDidChangeState: Event<'uninitialized' | 'initialized'>;
  readonly repositories: Repository[];
  getRepository(uri: Uri): Repository | null;
}

/** `vscode.git` 확장의 exports. */
export interface GitExtension {
  getAPI(version: 1): API;
}
