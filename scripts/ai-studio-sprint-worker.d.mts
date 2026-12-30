export type WorkerLane = "qa" | "observability" | "deploy-verify";

export interface WorkerOptions {
  lane?: WorkerLane;
  targetRef?: string;
  dryRun?: boolean;
  agentsSource?: string;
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
  interaction_id: string;
  status: string;
  poll_attempts: number;
  summary: string;
  agent_output: string;
  started_at: string;
  completed_at: string;
  notice: string;
}

export interface WorkerRunResult {
  report: WorkerReport;
  jsonPath: string;
  mdPath: string;
}

export function buildPublicWorkerPrompt(opts: {
  lane: WorkerLane;
  targetRef: string;
  agentsSource: string;
}): string;

export function runWorker(opts?: WorkerOptions): Promise<WorkerRunResult>;
