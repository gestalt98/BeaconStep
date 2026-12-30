import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateSmsDeployGuard,
  isValidPilotDid,
  parseWranglerSmsConfig,
} from "../../scripts/check-sms-deploy-guard.mjs";

const WRANGLER_TOML = fs.readFileSync(path.resolve(process.cwd(), "wrangler.toml"), "utf8");

describe("SMS Deploy Guard & Ruling S8-1 (S8-SMS-02, #246)", () => {
  it("keeps repository wrangler.toml free of plaintext PILOT_INBOUND_DID and passes dry-run", () => {
    for (const env of ["production", "staging"] as const) {
      const parsed = parseWranglerSmsConfig(WRANGLER_TOML, env);
      expect(parsed.plaintextPilotDidInVars).toBe(false);
      const res = evaluateSmsDeployGuard({
        tomlText: WRANGLER_TOML,
        targetEnv: env,
        requireProvisionedSecrets: false,
      });
      expect(res.ok).toBe(true);
      expect(res.errors).toEqual([]);
    }
  });

  it("fails closed if plaintext PILOT_INBOUND_DID is re-added to wrangler.toml [vars]", () => {
    const badToml = `[vars]\nPILOT_INBOUND_DID = "TBD_PILOT_DID"\nSMS_ENABLED = "false"\n`;
    const res = evaluateSmsDeployGuard({
      tomlText: badToml,
      targetEnv: "production",
      requireProvisionedSecrets: false,
    });
    expect(res.ok).toBe(false);
    expect(res.errors[0]).toContain("Ruling S8-1");
  });

  it("fails closed when SMS_ENABLED=true without provisioned PILOT_INBOUND_DID and TWILIO_FROM_NUMBER", () => {
    const enabledToml = `[vars]\nSMS_ENABLED = "true"\n`;
    const missingBoth = evaluateSmsDeployGuard({
      tomlText: enabledToml,
      targetEnv: "production",
      provisionedSecretNames: ["TWILIO_AUTH_TOKEN"],
    });
    expect(missingBoth.ok).toBe(false);
    expect(missingBoth.errors).toHaveLength(2);

    const provisionedBoth = evaluateSmsDeployGuard({
      tomlText: enabledToml,
      targetEnv: "production",
      provisionedSecretNames: ["PILOT_INBOUND_DID", "TWILIO_FROM_NUMBER"],
      envValues: {
        PILOT_INBOUND_DID: "+17075550199",
        TWILIO_FROM_NUMBER: "+17075550199",
      },
    });
    expect(provisionedBoth.ok).toBe(true);
  });

  it("blocks Legal Aid intake numbers and malformed placeholders in isValidPilotDid", () => {
    expect(isValidPilotDid("+17075550199")).toBe(true);
    expect(isValidPilotDid("TBD_PILOT_DID")).toBe(false);
    expect(isValidPilotDid("+17075421290")).toBe(false);
    expect(isValidPilotDid("+17078434432")).toBe(false);
    expect(isValidPilotDid("+17073405610")).toBe(false);
  });
});
