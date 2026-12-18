// BeaconStep In-Memory Local-DID Mock Telephony Adapter ($0 Offline CI, S1-VOICE-03)
// Zero vendor SDK imports and zero external network calls.

import type { TelephonyAdapter } from "../../ports/index.js";

export interface MockSmsRecord {
  readonly to: string;
  readonly body: string;
  readonly idemKey: string;
}

export interface MockWarmTransferRecord {
  readonly callSid: string;
  readonly target: string;
  readonly brief: string;
}

export interface MockPrewarmRecord {
  readonly healthzUrl: string;
  readonly hasAuthToken: boolean;
}

export interface LocalDidMockAdapterOptions {
  readonly validSignatureValue?: string;
  readonly rejectAllWebhooks?: boolean;
}

export class LocalDidMockAdapter implements TelephonyAdapter {
  public readonly recordingEnabled = false as const;
  public readonly sentSms: MockSmsRecord[] = [];
  public readonly warmTransfers: MockWarmTransferRecord[] = [];
  public readonly prewarmPings: MockPrewarmRecord[] = [];

  private readonly validSignatureValue?: string;
  private readonly rejectAllWebhooks: boolean;
  private readonly sentIdemKeys = new Set<string>();

  constructor(options: LocalDidMockAdapterOptions = {}) {
    this.validSignatureValue = options.validSignatureValue;
    this.rejectAllWebhooks = options.rejectAllWebhooks ?? false;
  }

  async verifyWebhook(req: Request): Promise<boolean> {
    if (this.rejectAllWebhooks) {
      return false;
    }
    const header = req.headers.get("x-twilio-signature");
    if (!header) {
      return false;
    }
    if (this.validSignatureValue !== undefined) {
      return header === this.validSignatureValue;
    }
    return header.trim().length > 0;
  }

  async sendSms(to: string, body: string, idemKey: string): Promise<void> {
    if (this.sentIdemKeys.has(idemKey)) {
      return;
    }
    this.sentIdemKeys.add(idemKey);
    this.sentSms.push({ to, body, idemKey });
  }

  async transferWarm(callSid: string, target: string, brief: string): Promise<void> {
    this.warmTransfers.push({ callSid, target, brief });
  }

  async prewarmRedactor(options: { healthzUrl: string; authToken: string }): Promise<boolean> {
    this.prewarmPings.push({
      healthzUrl: options.healthzUrl,
      hasAuthToken: options.authToken.trim().length > 0,
    });
    return true;
  }
}
