import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const STEPS_HTML_PATH = path.join(ROOT, "web/pages/steps.html");
const NOTES_HTML_PATH = path.join(ROOT, "web/pages/notes.html");
const PRIVACY_HTML_PATH = path.join(ROOT, "web/pages/privacy.html");
const TERMS_HTML_PATH = path.join(ROOT, "web/pages/terms.html");
const SMS_HTML_PATH = path.join(ROOT, "web/pages/sms.html");
const STEPS_I18N_PATH = path.join(ROOT, "web/content/steps-i18n.json");
const NOTES_I18N_PATH = path.join(ROOT, "web/content/notes-i18n.json");
const PRIVACY_I18N_PATH = path.join(ROOT, "web/content/privacy-i18n.json");
const TERMS_I18N_PATH = path.join(ROOT, "web/content/terms-i18n.json");
const SMS_I18N_PATH = path.join(ROOT, "web/content/sms-i18n.json");
const COMPANION_JS_PATH = path.join(ROOT, "web/scripts/companion.js");

const stepsHtml = fs.readFileSync(STEPS_HTML_PATH, "utf8");
const notesHtml = fs.readFileSync(NOTES_HTML_PATH, "utf8");
const privacyHtml = fs.readFileSync(PRIVACY_HTML_PATH, "utf8");
const termsHtml = fs.readFileSync(TERMS_HTML_PATH, "utf8");
const smsHtml = fs.readFileSync(SMS_HTML_PATH, "utf8");
const stepsI18nRaw = fs.readFileSync(STEPS_I18N_PATH, "utf8");
const notesI18nRaw = fs.readFileSync(NOTES_I18N_PATH, "utf8");
const privacyI18nRaw = fs.readFileSync(PRIVACY_I18N_PATH, "utf8");
const termsI18nRaw = fs.readFileSync(TERMS_I18N_PATH, "utf8");
const smsI18nRaw = fs.readFileSync(SMS_I18N_PATH, "utf8");
const companionJs = fs.readFileSync(COMPANION_JS_PATH, "utf8");

interface BilingualBundle {
  en: Record<string, string>;
  es: Record<string, string>;
}

const stepsI18n = JSON.parse(stepsI18nRaw) as BilingualBundle;
const notesI18n = JSON.parse(notesI18nRaw) as BilingualBundle;
const privacyI18n = JSON.parse(privacyI18nRaw) as BilingualBundle;
const termsI18n = JSON.parse(termsI18nRaw) as BilingualBundle;
const smsI18n = JSON.parse(smsI18nRaw) as BilingualBundle;

function extractEmbeddedJson(html: string, scriptId: string): BilingualBundle {
  const regex = new RegExp(
    `<script\\s+id="${scriptId}"\\s+type="application/json">([\\s\\S]*?)</script>`,
    "i",
  );
  const match = html.match(regex);
  if (!match || !match[1]) {
    throw new Error(`Missing embedded JSON script #${scriptId}`);
  }
  return JSON.parse(match[1]) as BilingualBundle;
}

function extractInlineHandlerScript(html: string): string {
  const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)];
  const executable = scripts.filter((m) => !/type="application\/json"/i.test(m[0]));
  return executable.map((m) => m[1] ?? "").join("\n");
}

function extractDataI18nKeys(html: string): string[] {
  return [...html.matchAll(/data-i18n="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((k): k is string => Boolean(k));
}

function extractHeadingLevels(html: string): number[] {
  return [...html.matchAll(/<h([1-6])\b/gi)]
    .map((m) => Number.parseInt(m[1] ?? "0", 10))
    .filter((n) => n >= 1 && n <= 6);
}

describe("Bilingual i18n Parity & Authoritative Section 3 Microcopy", () => {
  it("maintains 100% EN/ES key parity in steps-i18n.json and notes-i18n.json and 1:1 HTML sync", () => {
    for (const [label, bundle, html, scriptId] of [
      ["steps", stepsI18n, stepsHtml, "steps-i18n-data"],
      ["notes", notesI18n, notesHtml, "notes-i18n-data"],
      ["privacy", privacyI18n, privacyHtml, "privacy-i18n-data"],
      ["terms", termsI18n, termsHtml, "terms-i18n-data"],
      ["sms", smsI18n, smsHtml, "sms-i18n-data"],
    ] as const) {
      const enKeys = Object.keys(bundle.en).sort();
      const esKeys = Object.keys(bundle.es).sort();
      expect(esKeys, `${label} EN/ES key parity`).toEqual(enKeys);

      for (const key of enKeys) {
        expect(bundle.en[key]?.trim().length, `${label} en.${key} non-empty`).toBeGreaterThan(0);
        expect(bundle.es[key]?.trim().length, `${label} es.${key} non-empty`).toBeGreaterThan(0);
      }

      const embedded = extractEmbeddedJson(html, scriptId);
      expect(embedded, `${label} embedded JSON matches file 1:1`).toEqual(bundle);

      const htmlKeys = extractDataI18nKeys(html);
      expect(htmlKeys.length).toBeGreaterThan(0);
      for (const key of htmlKeys) {
        expect(bundle.en[key], `${label} HTML key "${key}" exists in en`).toBeDefined();
        expect(bundle.es[key], `${label} HTML key "${key}" exists in es`).toBeDefined();
      }
    }
  });

  it("matches authoritative December 22 Shark-redlined EN/ES microcopy", () => {
    const sharkPrivacyEn =
      "Your privacy comes first. We automatically remove names and personal details before our AI helper reads them, though no system is perfect. Please do not share Social Security numbers or private case secrets. You can skip any question or erase your saved BeaconStep notes anytime. Your phone company still keeps normal call logs.";
    const sharkPrivacyEs =
      "Su privacidad es primero. Quitamos automáticamente nombres y datos personales antes de que nuestra guía de IA los lea, aunque ningún sistema es perfecto. Por favor, no comparta su Seguro Social ni secretos privados de su caso. Puede omitir preguntas o borrar sus notas guardadas en BeaconStep cuando quiera. Su compañía telefónica guarda registros normales de llamadas.";

    expect(stepsI18n.en.privacyCard).toBe(sharkPrivacyEn);
    expect(stepsI18n.es.privacyCard).toBe(sharkPrivacyEs);
    expect(stepsI18n.en.primaryButton).toBe("Call Belen");
    expect(stepsI18n.es.primaryButton).toBe("Llamar a Belén");
    expect(stepsI18n.en.secondaryButton).toBe("Start my checklist");
    expect(stepsI18n.es.secondaryButton).toBe("Empezar mi lista");
    expect(stepsI18n.en.errorState).toBe(
      "That did not go through. Nothing was lost. Please try once more, or call a local helper.",
    );
    expect(stepsI18n.es.errorState).toBe(
      "Eso no funcionó. No se perdió nada. Intente una vez más o llame a una persona local.",
    );
    expect(stepsI18n.en.completedChip).toBe("Step done");
    expect(stepsI18n.es.completedChip).toBe("Paso listo");
    expect(stepsI18n.en.handoffBanner).toBe(
      "Talk to a real person. See free local offices in Sonoma County.",
    );
    expect(stepsI18n.es.handoffBanner).toBe(
      "Hable con una persona real. Vea oficinas gratuitas en el condado de Sonoma.",
    );
  });
});

describe("Semantic Landmarks, Accessibility, & Option 5 Brand Assets", () => {
  it("enforces semantic landmarks, skip-link, single h1, logical headings, and zero div click handlers", () => {
    for (const [name, html] of [
      ["steps.html", stepsHtml],
      ["notes.html", notesHtml],
    ] as const) {
      expect(html, `${name} <header>`).toMatch(/<header\b/i);
      expect(html, `${name} <nav>`).toMatch(/<nav\b/i);
      expect(html, `${name} <main>`).toMatch(/<main\b[^>]*id="main-content"/i);
      expect(html, `${name} <footer>`).toMatch(/<footer\b/i);
      expect(html, `${name} skip-link`).toMatch(/class="skip-link"[^>]*href="#main-content"/i);

      const h1Matches = html.match(/<h1\b/gi) ?? [];
      expect(h1Matches.length, `${name} exactly one <h1>`).toBe(1);

      // Verify no skipped heading levels (e.g. h1 -> h3 without h2)
      const levels = extractHeadingLevels(html);
      for (let i = 1; i < levels.length; i += 1) {
        const prev = levels[i - 1] ?? 1;
        const curr = levels[i] ?? 1;
        expect(curr - prev, `${name} heading order h${prev} -> h${curr}`).toBeLessThanOrEqual(1);
      }

      // Zero div click handlers
      expect(html, `${name} no div onclick`).not.toMatch(/<div[^>]*onclick/i);
      expect(html, `${name} no div role=button`).not.toMatch(/<div[^>]*role="button"/i);
    }
  });

  it("verifies Option 5 /assets/brand/ assets exist on disk and every <img> has explicit width, height, and alt", () => {
    for (const [name, html] of [
      ["steps.html", stepsHtml],
      ["notes.html", notesHtml],
    ] as const) {
      const imgTags = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
      expect(imgTags.length, `${name} has brand <img> tags`).toBeGreaterThanOrEqual(2);

      for (const tag of imgTags) {
        expect(tag, `${name} <img> width`).toMatch(/\bwidth="\d+"/i);
        expect(tag, `${name} <img> height`).toMatch(/\bheight="\d+"/i);
        expect(tag, `${name} <img> alt`).toMatch(/\balt="[^"]+"/i);
        const srcMatch = tag.match(/\bsrc="(\/assets\/brand\/[^"]+)"/i);
        expect(srcMatch?.[1], `${name} uses /assets/brand/ path`).toBeDefined();
        if (srcMatch?.[1]) {
          const diskPath = path.join(ROOT, "web", srcMatch[1]);
          expect(fs.existsSync(diskPath), `${name} asset exists: ${diskPath}`).toBe(true);
        }
      }

      // Check favicon links resolve on disk
      const iconPaths = [...html.matchAll(/href="(\/assets\/brand\/[^"]+)"/gi)]
        .map((m) => m[1])
        .filter((p): p is string => Boolean(p));
      expect(iconPaths.length).toBeGreaterThanOrEqual(3);
      for (const rel of iconPaths) {
        expect(fs.existsSync(path.join(ROOT, "web", rel)), `${name} icon exists: ${rel}`).toBe(
          true,
        );
      }
    }
  });

  it("includes dynamic <html lang> toggle via companion.js, Back/Help/Legal Aid tel: exits, non-advisory disclaimer, and /privacy link", () => {
    for (const [name, html] of [
      ["steps.html", stepsHtml],
      ["notes.html", notesHtml],
      ["privacy.html", privacyHtml],
    ] as const) {
      expect(html, `${name} html lang="en"`).toMatch(/<html\s+lang="en"(?:\s+data-theme="dark")?>/i);
      expect(html, `${name} external CSP-safe script`).toContain(
        '<script src="/scripts/companion.js" defer></script>',
      );
      expect(extractInlineHandlerScript(html).trim(), `${name} zero inline JS`).toBe("");
      expect(html, `${name} root-absolute tokens CSS`).toContain(
        'href="/styles/beaconstep-tokens-v1.1.css"',
      );
      expect(html, `${name} root-absolute base CSS`).toContain('href="/styles/base.css"');
      expect(html, `${name} Back exit`).toContain('data-i18n="navBack"');
      expect(html, `${name} Help exit`).toContain('data-i18n="navHelp"');
      expect(html, `${name} zero bracketed placeholder`).not.toContain(
        "[insert verified intake number]",
      );
      expect(html, `${name} Legal Aid main tel:`).toContain('href="tel:+17075421290"');
      expect(html, `${name} Legal Aid housing tel:`).toContain('href="tel:+17078434432"');
      expect(html, `${name} Legal Aid elder tel:`).toContain('href="tel:+17073405610"');
      expect(html, `${name} non-advisory disclaimer`).toMatch(/not a law firm/i);
      expect(html, `${name} attorney-client disclaimer`).toMatch(/attorney-client relationship/i);
      expect(html, `${name} /privacy link`).toContain('href="/privacy"');
    }
  });
});

describe("Notes Privacy Guardrails, Delete Capability Flow, Payload & Dash Hygiene", () => {
  it("submits notes deletion to /api/notes/delete with opaque token only and zero anonId/storage exposure", () => {
    expect(notesHtml).toContain("/api/notes/delete");
    expect(notesHtml).toContain('name="token"');
    expect(companionJs).toContain("code: val");
    expect(companionJs).toContain("token: val");
    expect(notesHtml).toMatch(/role="status"[^>]*aria-live="polite"/i);

    // Minimized milestone checklist items present
    expect(notesHtml).toContain("Court date");
    expect(notesHtml).toContain("Doc step");
    expect(notesHtml).toContain("Referral status");

    // Ruling 8: never expose raw anonId anywhere in notes page, i18n, or runtime JS
    expect(notesHtml).not.toMatch(/anonId/i);
    expect(notesI18nRaw).not.toMatch(/anonId/i);
    expect(companionJs).not.toMatch(/anonId/i);

    // Zero browser storage for caller data
    for (const [name, html] of [
      ["steps.html", stepsHtml],
      ["notes.html", notesHtml],
      ["privacy.html", privacyHtml],
      ["terms.html", termsHtml],
      ["sms.html", smsHtml],
      ["companion.js", companionJs],
    ] as const) {
      expect(html, `${name} zero localStorage`).not.toMatch(/localStorage/i);
      expect(html, `${name} zero sessionStorage`).not.toMatch(/sessionStorage/i);
    }

    // Tiny vanilla JS handler (<= 6 KB raw / < 2.5 KB gzip per Ruling S4-2)
    expect(Buffer.byteLength(companionJs, "utf8")).toBeLessThanOrEqual(6144);
    expect(zlib.gzipSync(Buffer.from(companionJs, "utf8")).byteLength).toBeLessThan(2560);

    // Slow-3G brand PNG byte cap (< 25 KB each per Ruling S4-4 / S4-A11Y-01b)
    const brandDir = path.join(ROOT, "web/assets/brand");
    for (const file of fs.readdirSync(brandDir).filter((f) => f.endsWith(".png"))) {
      expect(
        fs.statSync(path.join(brandDir, file)).size,
        `Brand asset ${file} must stay < 25 KB`,
      ).toBeLessThan(25 * 1024);
    }
  });

  it("keeps gzipped HTML payloads under 25 KB and enforces zero em/en-dashes", () => {
    const stepsGzip = zlib.gzipSync(Buffer.from(stepsHtml, "utf8")).byteLength;
    const notesGzip = zlib.gzipSync(Buffer.from(notesHtml, "utf8")).byteLength;

    expect(stepsGzip).toBeLessThan(25 * 1024);
    expect(notesGzip).toBeLessThan(25 * 1024);

    for (const [name, content] of [
      ["steps.html", stepsHtml],
      ["notes.html", notesHtml],
      ["steps-i18n.json", stepsI18nRaw],
      ["notes-i18n.json", notesI18nRaw],
    ] as const) {
      expect(content, `${name} zero em-dash`).not.toContain("\u2014");
      expect(content, `${name} zero en-dash`).not.toContain("\u2013");
    }
  });

  it("ships standalone /privacy page and CSP-safe externalized web/scripts/companion.js (S2-FE-01A)", () => {
    expect(privacyHtml).toContain('href="/styles/beaconstep-tokens-v1.1.css"');
    expect(privacyHtml).toContain('href="/styles/base.css"');
    expect(privacyHtml).toContain('<script src="/scripts/companion.js" defer></script>');
    expect(extractInlineHandlerScript(privacyHtml).trim()).toBe("");
    expect(privacyHtml).not.toContain("[insert verified intake number]");
    expect(privacyHtml).toContain('href="tel:+17075421290"');
    expect(privacyHtml).toContain('href="tel:+17078434432"');
    expect(privacyHtml).toContain('href="tel:+17073405610"');
    expect(privacyHtml).not.toMatch(/fonts\.googleapis\.com/i);

    expect(companionJs).toContain("document.documentElement.lang = lang");
    expect(companionJs).toContain("/api/notes/delete");
    expect(companionJs).toContain("/api/notes/summary");
    expect(companionJs).toContain("history.replaceState");
    expect(companionJs).toContain("Escape");
    expect(companionJs).toContain("lang=es");
    expect(companionJs).toContain("theme=light");
    expect(notesI18n.en.deleteSubmitting).not.toBe(stepsI18n.en.loadingState);
    expect(notesI18n.es.deleteSubmitting).not.toBe(stepsI18n.es.loadingState);
    expect(companionJs).not.toMatch(/localStorage|sessionStorage|anonId/i);
    expect(Buffer.byteLength(companionJs, "utf8")).toBeLessThanOrEqual(6144);
    expect(zlib.gzipSync(Buffer.from(privacyHtml, "utf8")).byteLength).toBeLessThan(25 * 1024);
    expect(zlib.gzipSync(Buffer.from(termsHtml, "utf8")).byteLength).toBeLessThan(25 * 1024);
    expect(extractInlineHandlerScript(termsHtml).trim()).toBe("");
    expect(termsHtml).not.toContain("\u2014");
    expect(termsHtml).not.toContain("\u2013");
    expect(termsI18nRaw).not.toContain("\u2014");
    expect(termsI18nRaw).not.toContain("\u2013");
    expect(privacyHtml).not.toContain("\u2014");
    expect(privacyHtml).not.toContain("\u2013");
    expect(privacyI18nRaw).not.toContain("\u2014");
    expect(privacyI18nRaw).not.toContain("\u2013");

    // S3-FE-02: Courthouse @media print, print buttons, zero hardcoded visible completed chips, clean hero CTA
    const baseCss = fs.readFileSync(path.join(ROOT, "web/styles/base.css"), "utf8");
    expect(baseCss).toContain("@media print");
    expect(stepsHtml).toContain('id="print-checklist-btn"');
    expect(notesHtml).toContain('id="print-checklist-btn"');
    expect(stepsHtml).not.toContain('data-i18n="completedChip"');
    expect(stepsHtml).not.toMatch(/href="#help-handoff"[^>]*data-i18n="primaryButton"/);
    expect(notesHtml).not.toMatch(/class="status-chip status-confirmed"[^>]*data-i18n="completedChip">/);

    // S7-WEB-01: Shark Closed Pilot Access on /terms (with all 7 FCC opt-out keywords) & 15-min cookie disclosure on /privacy
    expect(termsI18n.en.term6Title).toContain("Closed Pilot Access");
    expect(termsI18n.es.term6Title).toContain("piloto cerrado");
    for (const kw of ["STOP", "QUIT", "END", "REVOKE", "OPT OUT", "CANCEL", "UNSUBSCRIBE"]) {
      expect(termsI18n.en.term3Body).toContain(kw);
      expect(termsI18n.es.term3Body).toContain(kw);
    }
    expect(privacyI18n.en.rule6Title).toContain("Cookies and Browser Storage");
    expect(privacyI18n.en.rule6Body).toContain("15 minutes");
    expect(privacyI18n.en.rule6Body).toContain("/api/notes/*");
    expect(privacyI18n.es.rule6Title).toContain("Cookies");
    expect(privacyI18n.es.rule6Body).toContain("15 minutos");
    expect(privacyI18n.es.rule6Body).toContain("/api/notes/*");

    // #221: Static login-free bilingual /sms disclosure page (7 FCC keywords + ES + DELETE/BORRAR + shared-phone safety + TCR non-sharing)
    expect(zlib.gzipSync(Buffer.from(smsHtml, "utf8")).byteLength).toBeLessThan(25 * 1024);
    expect(extractInlineHandlerScript(smsHtml).trim()).toBe("");
    expect(smsHtml).not.toContain("\u2014");
    expect(smsHtml).not.toContain("\u2013");
    for (const kw of ["STOP", "QUIT", "END", "REVOKE", "OPT OUT", "CANCEL", "UNSUBSCRIBE", "DELETE", "BORRAR"]) {
      expect(smsI18n.en.sms3Body).toContain(kw);
      expect(smsI18n.es.sms3Body).toContain(kw);
    }
    expect(smsI18n.en.sms4Body).toMatch(/share a phone/i);
    expect(smsI18n.es.sms4Body).toMatch(/comparte un tel[eé]fono/i);
    expect(smsI18n.en.sms5Body).toMatch(/never sold, rented, leased, or shared/i);
    expect(smsI18n.es.sms5Body).toMatch(/nunca se venden, alquilan, arriendan ni comparten/i);
  });
});
