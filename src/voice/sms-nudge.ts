// BeaconStep Opt-In Single 24h Follow-Up SMS Micro-Nudge (S8-SMS-05, #159).
// Hard 1-nudge cap, zero case facts, <= 160 GSM-7 EN/ES, instant STOP/DELETE cancel,
// and strictly numeric PII-free delivery telemetry.

import type { D1SmsNudgeStore } from "../adapters/store/d1-sms-nudge-store.js";
import type { CallLocale } from "../ports/index.js";
import { normalizeGsm7Sms } from "./scripts.js";

export function microNudgeSms(locale: CallLocale = "en-US"): string {
  if (locale === "es-US") {
    return normalizeGsm7Sms(
      "BeaconStep: Listo para su siguiente paso? Vea pasos en https://beaconstep.org/steps o responda HELP. No es asesoria legal. Responda STOP para salir.",
    );
  }
  return normalizeGsm7Sms(
    "BeaconStep check-in: Ready for your next step? View general steps at https://beaconstep.org/steps or reply HELP. Not legal advice. Reply STOP to opt out.",
  );
}

export async function dispatchDueMicroNudge(params: {
  readonly smsEnabled: boolean;
  readonly anonId: string;
  readonly toE164: string;
  readonly nudgeStore: D1SmsNudgeStore;
  readonly sendSmsWithStatus: (
    to: string,
    body: string,
    idemKey: string,
  ) => Promise<"sent" | "landline_skipped">;
}): Promise<"sent" | "landline_skipped" | "skipped" | "failed"> {
  if (!params.smsEnabled) {
    return "skipped";
  }
  const claimed = await params.nudgeStore.claimDueNudge(params.anonId);
  if (!claimed.claimed || !claimed.locale) {
    return "skipped";
  }
  const body = microNudgeSms(claimed.locale);
  try {
    const outcome = await params.sendSmsWithStatus(
      params.toE164,
      body,
      `nudge:${params.anonId}`,
    );
    if (outcome === "landline_skipped") {
      await params.nudgeStore.recordTelemetry("landline_skipped");
      return "landline_skipped";
    }
    await params.nudgeStore.recordTelemetry("nudge_sent");
    return "sent";
  } catch {
    await params.nudgeStore.markNudgeFailed(params.anonId);
    await params.nudgeStore.recordTelemetry("bounced");
    return "failed";
  }
}
