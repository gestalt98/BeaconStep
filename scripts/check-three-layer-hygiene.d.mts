export function scanSkillMarkdown(content: string, filePath: string): string[];
export function validateCountyResourcesMigration(sqlText: string): string[];
export function runThreeLayerCheck(repoRoot?: string): {
  filesScanned: number;
  violations: string[];
};
