import { describe, expect, it } from "vitest";
import {
  analyzeTranscriptLines,
  formatMarkdownReport,
} from "../../scripts/report-sprint-tokens.mjs";

describe("S5-DEVOPS-02: $0 offline sprint token-burn & story-point calibration reporter", () => {
  it("computes total/uncached tokens, cache hit %, coordinator/subagent split, tokens/point, and >2x outlier flags", () => {
    const syntheticLines = [
      JSON.stringify({
        agent_role: "coordinator",
        model: "neon-medium",
        cache_read_tokens: 80000,
        fresh_input_tokens: 15000,
        output_tokens: 5000,
        prompt_text_should_never_appear: "SECRET_RAW_PROMPT_TEXT",
      }),
      JSON.stringify({
        agent_role: "subagent",
        model: "neon-medium",
        cache_read_tokens: 10000,
        fresh_input_tokens: 8000,
        output_tokens: 2000,
      }),
      JSON.stringify({ event: "compaction" }),
    ];

    const summary = analyzeTranscriptLines(syntheticLines, {
      points: 10,
      tasks: 4,
      baselineTokensPerPoint: 10000,
      history: [14000, 11000],
      issues: [
        { issue: "#165", points: 3, actual_tokens: 28000 },
        { issue: "#166", points: 5, actual_tokens: 110000 },
      ],
    });

    expect(summary.turns).toBe(2);
    expect(summary.total_tokens).toBe(120000);
    expect(summary.uncached_tokens).toBe(30000);
    expect(summary.cache_hit_pct).toBe(79.65);
    expect(summary.coordinator).toEqual({ turns: 1, tokens: 100000 });
    expect(summary.subagent).toEqual({ turns: 1, tokens: 20000 });
    expect(summary.compactions).toBe(1);
    expect(summary.tokens_per_story_point).toEqual({ total: 12000, uncached: 3000 });
    expect(summary.rolling_tokens_per_point).toBe(12333);

    expect(summary.predicted_vs_actual[0]).toMatchObject({
      issue: "#165",
      predicted_tokens: 30000,
      actual_tokens: 28000,
      outlier_gt_2x: false,
    });
    expect(summary.predicted_vs_actual[1]).toMatchObject({
      issue: "#166",
      predicted_tokens: 50000,
      actual_tokens: 110000,
      outlier_gt_2x: true,
    });

    const md = formatMarkdownReport(summary);
    expect(md).toContain("Total Tokens / Story Point");
    expect(md).toContain("FLAG");
    expect(md).not.toContain("SECRET_RAW_PROMPT_TEXT");
    expect(md).not.toContain("\u2014");
    expect(md).not.toContain("\u2013");
  });
});
