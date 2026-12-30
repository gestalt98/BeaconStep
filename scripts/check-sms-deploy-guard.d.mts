export declare const BLOCKED_LEGAL_AID_DIDS: ReadonlySet<string>;
export declare function isValidPilotDid(raw: string | undefined): boolean;
export declare function parseWranglerSmsConfig(
  tomlText: string,
  targetEnv: "production" | "staging",
): {
  readonly smsEnabled: boolean;
  readonly plaintextPilotDidInVars: boolean;
};
export declare function evaluateSmsDeployGuard(options: {
  readonly tomlText: string;
  readonly targetEnv: "production" | "staging";
  readonly provisionedSecretNames?: readonly string[];
  readonly requireProvisionedSecrets?: boolean;
  readonly envValues?: {
    readonly PILOT_INBOUND_DID?: string;
    readonly TWILIO_FROM_NUMBER?: string;
  };
}): { readonly ok: boolean; readonly errors: readonly string[] };
