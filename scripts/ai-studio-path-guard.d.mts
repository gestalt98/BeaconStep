export interface PathGuardResult {
  ok: boolean;
  checkedCount: number;
  violations: string[];
}

export interface PublicAgentsGuardResult {
  ok: boolean;
  publicFiles: number;
  violations: string[];
}

export function evaluateDiffPaths(changedPaths: string[]): PathGuardResult;
export function verifyPublicAgentsDir(rootDir: string): PublicAgentsGuardResult;
