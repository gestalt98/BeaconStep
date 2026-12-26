export interface IssueCalibrationInput {
  issue: string;
  points: number;
  actual_tokens?: number;
}

export interface AnalyzeOptions {
  points?: number;
  tasks?: number;
  baselineTokensPerPoint?: number;
  history?: number[];
  issues?: IssueCalibrationInput[];
}

export interface IssueCalibrationRow {
  issue: string;
  points: number;
  predicted_tokens: number;
  actual_tokens: number;
  attribution: "direct" | "prorated";
  ratio: number | null;
  outlier_gt_2x: boolean;
}

export interface SprintTokenSummary {
  turns: number;
  total_tokens: number;
  cache_read_tokens: number;
  fresh_input_tokens: number;
  output_tokens: number;
  uncached_tokens: number;
  cache_hit_pct: number;
  coordinator: { turns: number; tokens: number };
  subagent: { turns: number; tokens: number };
  peak_context: number;
  avg_context_per_turn: number;
  compactions: number;
  model_mix: Record<string, number>;
  tasks_completed: number;
  points_completed: number;
  tokens_per_task: number | null;
  uncached_per_task: number | null;
  tokens_per_story_point: { total: number | null; uncached: number | null };
  rolling_tokens_per_point: number | null;
  predicted_vs_actual: IssueCalibrationRow[];
}

export function analyzeTranscriptLines(
  lines: readonly string[],
  options?: AnalyzeOptions,
): SprintTokenSummary;
export function formatMarkdownReport(summary: SprintTokenSummary): string;
