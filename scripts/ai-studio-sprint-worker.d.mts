export type WorkerLane = "qa" | "observability" | "deploy-verify";

export interface SkillExcerpt {
  persona: string;
  sourcePath: string;
  excerpt: string;
}

export interface DiffExcerpt {
  stat: string;
  patch: string;
  files: string[];
}

export interface WorkerOptions {
  lane?: WorkerLane;
  targetRef?: string;
  dryRun?: boolean;
  agentsSource?: string;
  publicAgentsDir?: string;
  diffBase?: string;
  diffHead?: string;
  baselineSummary?: string;
  outDir?: string;
  apiKey?: string;
  model?: string;
  maxPollAttempts?: number;
  pollIntervalMs?: number;
}

export interface WorkerReport {
  schema_version: string;
  agent: string;
  model: string;
  mode: string;
  authority: string;
  boundary: string;
  lane: WorkerLane;
  target_ref: string;
  agents_source: string;
  public_personas: string[];
  loaded_public_skills: string[];
  diff_files_count: number;
  interaction_id: string;
  status: string;
  poll_attempts: number;
  summary: string;
  agent_output: string;
  response_keys: string[];
  started_at: string;
  completed_at: string;
  notice: string;
}

export interface WorkerRunResult {
  report: WorkerReport;
  jsonPath: string;
  mdPath: string;
}

export function sanitizeText(raw: string, maxLen?: number): string;
export function loadPublicSkillExcerpts(
  publicAgentsDir: string,
  lane: WorkerLane,
  maxCharsPerSkill?: number,
): SkillExcerpt[];
export function collectPublicDiffExcerpt(
  diffBase: string,
  diffHead: string,
  maxChars?: number,
): DiffExcerpt;
export function extractOutputText(interaction: unknown): string;
export function buildPublicWorkerPrompt(opts: {
  lane: WorkerLane;
  targetRef: string;
  agentsSource: string;
  skillExcerpts?: SkillExcerpt[];
  diffExcerpt?: DiffExcerpt | null;
  baselineSummary?: string;
}): string;

export function runWorker(opts?: WorkerOptions): Promise<WorkerRunResult>;
