import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SCRIPTS } from "../../src/voice/scripts.js";

const ROOT = resolve(process.cwd());

function readUtf8(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

function parseHexColor(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  const matches = css.matchAll(/(--bs-[a-z0-9-]+)\s*:\s*([^;]+);/gi);
  for (const m of matches) {
    tokens[m[1]!] = m[2]!.trim();
  }
  return tokens;
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("Bilingual EN/ES key parity and mandatory microcopy", () => {
  it("enforces complete EN/ES parity across SCRIPTS including SMS copy", () => {
    const keys = Object.keys(SCRIPTS) as Array<keyof typeof SCRIPTS>;
    expect(keys.length).toBeGreaterThanOrEqual(9);
    for (const key of keys) {
      const entry = SCRIPTS[key];
      expect(Object.keys(entry).sort()).toEqual(["en-US", "es-US"]);
      expect(entry["en-US"].trim().length).toBeGreaterThan(0);
      expect(entry["es-US"].trim().length).toBeGreaterThan(0);
    }

    for (const smsKey of ["welcomeSms", "summarySms", "reminderSms"] as const) {
      expect(SCRIPTS[smsKey]["en-US"]).toContain("https://beaconstep.org");
      expect(SCRIPTS[smsKey]["en-US"]).toContain("STOP");
      expect(SCRIPTS[smsKey]["es-US"]).toContain("https://beaconstep.org");
      expect(SCRIPTS[smsKey]["es-US"]).toContain("STOP");
    }
    expect(SCRIPTS.welcomeSms["es-US"]).toContain("Solo informacion general, no asesoria legal");
    expect(SCRIPTS.summarySms["es-US"]).toContain("Solo informacion general, no asesoria legal");
    expect(SCRIPTS.reminderSms["es-US"]).toContain("apoyo humano");
  });

  it("enforces EN/ES key parity and Web Privacy Card carrier-log caveat in steps, notes, and privacy JSON", () => {
    const pairs = [
      ["web/content/index-i18n.json", "web/pages/index.html", "index-i18n-data"],
      ["web/content/steps-i18n.json", "web/pages/steps.html", "steps-i18n-data"],
      ["web/content/notes-i18n.json", "web/pages/notes.html", "notes-i18n-data"],
      ["web/content/privacy-i18n.json", "web/pages/privacy.html", "privacy-i18n-data"],
      ["web/content/terms-i18n.json", "web/pages/terms.html", "terms-i18n-data"],
      ["web/content/help-i18n.json", "web/pages/help.html", "help-i18n-data"],
      ["web/content/how-it-works-i18n.json", "web/pages/how-it-works.html", "how-it-works-i18n-data"],
      ["web/content/about-i18n.json", "web/pages/about.html", "about-i18n-data"],
    ] as const;

    for (const [jsonPath, htmlPath, scriptId] of pairs) {
      const dict = JSON.parse(readUtf8(jsonPath)) as Record<"en" | "es", Record<string, string>>;
      const enKeys = Object.keys(dict.en).sort();
      const esKeys = Object.keys(dict.es).sort();
      expect(enKeys).toEqual(esKeys);
      for (const k of enKeys) {
        expect(dict.en[k]!.trim().length).toBeGreaterThan(0);
        expect(dict.es[k]!.trim().length).toBeGreaterThan(0);
      }

      expect(dict.en.privacyCard).toMatch(/carrier call logs are separate|phone company still keeps normal call logs/i);
      expect(dict.es.privacyCard).toMatch(/los registros de su operador telefónico son aparte|compañía telefónica guarda registros normales de llamadas/i);

      const html = readUtf8(htmlPath);
      const embedRegex = new RegExp(`<script id="${scriptId}" type="application/json">([\\s\\S]*?)</script>`);
      const match = html.match(embedRegex);
      expect(match, `Missing embedded JSON ${scriptId} in ${htmlPath}`).not.toBeNull();
      expect(JSON.parse(match![1]!)).toEqual(dict);

      for (const attr of html.matchAll(/data-i18n="([^"]+)"/g)) {
        const i18nKey = attr[1]!;
        expect(dict.en[i18nKey], `Missing EN key ${i18nKey} for ${htmlPath}`).toBeDefined();
        expect(dict.es[i18nKey], `Missing ES key ${i18nKey} for ${htmlPath}`).toBeDefined();
      }
    }
  });
});

describe("Zero em-dashes and zero en-dashes across Sprint 1 deliverables", () => {
  it("passes scripts/check-no-dashes.mjs with exit code 0 and verifies web/script assets", () => {
    const res = spawnSync(process.execPath, [resolve(ROOT, "scripts/check-no-dashes.mjs")], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(res.status, `check-no-dashes failed: ${res.stdout}\n${res.stderr}`).toBe(0);

    const files = [
      "src/voice/scripts.ts",
      "web/pages/index.html",
      "web/pages/steps.html",
      "web/pages/notes.html",
      "web/pages/privacy.html",
      "web/pages/terms.html",
      "web/pages/help.html",
      "web/pages/how-it-works.html",
      "web/pages/about.html",
      "web/content/index-i18n.json",
      "web/content/steps-i18n.json",
      "web/content/notes-i18n.json",
      "web/content/privacy-i18n.json",
      "web/content/terms-i18n.json",
      "web/content/help-i18n.json",
      "web/content/how-it-works-i18n.json",
      "web/content/about-i18n.json",
      "web/scripts/companion.js",
      "web/styles/beaconstep-tokens-v1.1.css",
      "web/styles/base.css",
    ];
    for (const file of files) {
      const content = readUtf8(file);
      expect(content.includes("\u2014"), `Em-dash found in ${file}`).toBe(false);
      expect(content.includes("\u2013"), `En-dash found in ${file}`).toBe(false);
      expect(content.includes("TBD_VERIFY"), `Unverified placeholder leaked in ${file}`).toBe(false);
      expect(content.includes("UNVERIFIED"), `UNVERIFIED marker leaked in ${file}`).toBe(false);
    }
  });
});

describe("v1.1 Coastal California WCAG 2.1 contrast regression checks", () => {
  const tokensCss = readUtf8("web/styles/beaconstep-tokens-v1.1.css");
  const baseCss = stripCssComments(readUtf8("web/styles/base.css"));
  const tokens = extractCssTokens(tokensCss);

  it("verifies all required v1.1 token contrast ratios and #D9822B pairing guard", () => {
    const navy = tokens["--bs-harbor-navy"]!;
    const navyDark = tokens["--bs-harbor-navy-dark"]!;
    const amber = tokens["--bs-lighthouse-amber"]!;
    const amberBright = tokens["--bs-lighthouse-amber-bright"]!;
    const slate = tokens["--bs-deep-slate"]!;
    const linen = tokens["--bs-linen-white"]!;
    const sage = tokens["--bs-eucalyptus-sage"]!;
    const sageTint = tokens["--bs-sage-tint"]!;
    const terracotta = tokens["--bs-muted-terracotta"]!;
    const terracottaTint = tokens["--bs-terracotta-tint"]!;

    expect(navy.toUpperCase()).toBe("#1B365D");
    expect(navyDark.toUpperCase()).toBe("#12243F");
    expect(amberBright.toUpperCase()).toBe("#D9822B");

    // #D9822B on #1B365D is ~4.14:1 (fails AA normal text) vs #12243F ~5.32:1 (passes AA)
    expect(contrastRatio(amberBright, navy)).toBeLessThan(4.5);
    expect(contrastRatio(amberBright, navyDark)).toBeGreaterThanOrEqual(5.3);

    expect(contrastRatio(slate, linen)).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(navy, linen)).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(amber, linen)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(sage, sageTint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(terracotta, terracottaTint)).toBeGreaterThanOrEqual(4.5);

    // Ensure no CSS rule pairs #D9822B normal text color with #1B365D background-color
    const ruleBlocks = baseCss.match(/\{[^}]*\}/g) ?? [];
    for (const block of ruleBlocks) {
      const hasAmberBrightText = /(?:^|[;\s])color\s*:[^;]*(?:--bs-lighthouse-amber-bright|#d9822b)/i.test(block);
      const hasHarborNavyBg = /background(?:-color)?\s*:[^;]*(?:--bs-harbor-navy(?![a-z-])|#1b365d)/i.test(block);
      expect(hasAmberBrightText && hasHarborNavyBg).toBe(false);
    }

    expect(baseCss).toMatch(
      /\.banner-dark-accent\s*\{[^}]*--bs-harbor-navy-dark[^}]*--bs-lighthouse-amber-bright/i,
    );
  });
});

describe("Option 5 brand assets, landmarks, 48px targets, lang switcher, and 320px reflow", () => {
  it("verifies required /assets/brand/ files exist on disk and every <img> has width, height, and alt", () => {
    const requiredAssets = [
      "beaconstep-seal-light.png",
      "beaconstep-lockup-light.png",
      "beaconstep-mark-180.png",
      "favicon-32x32.png",
      "favicon-16x16.png",
    ];
    for (const file of requiredAssets) {
      const abs = resolve(ROOT, "web/assets/brand", file);
      expect(existsSync(abs), `Missing brand asset ${abs}`).toBe(true);
      expect(statSync(abs).size).toBeGreaterThan(0);
    }

    for (const page of [
      "web/pages/index.html",
      "web/pages/steps.html",
      "web/pages/notes.html",
      "web/pages/privacy.html",
      "web/pages/terms.html",
      "web/pages/help.html",
      "web/pages/how-it-works.html",
      "web/pages/about.html",
    ]) {
      const html = readUtf8(page);
      const imgTags = [...html.matchAll(/<img\b[\s\S]*?>/gi)].map((m) => m[0]);
      expect(imgTags.length).toBeGreaterThanOrEqual(2);
      for (const tag of imgTags) {
        const src = tag.match(/\bsrc="([^"]+)"/i)?.[1] ?? "";
        const width = tag.match(/\bwidth="(\d+)"/i)?.[1];
        const height = tag.match(/\bheight="(\d+)"/i)?.[1];
        const alt = tag.match(/\balt="([^"]+)"/i)?.[1];
        expect(src.startsWith("/assets/brand/")).toBe(true);
        expect(existsSync(resolve(ROOT, "web", src.slice(1)))).toBe(true);
        expect(Number(width)).toBeGreaterThan(0);
        expect(Number(width)).toBeLessThanOrEqual(320);
        expect(Number(height)).toBeGreaterThan(0);
        expect((alt ?? "").trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("verifies semantic landmarks, skip-link, dynamic <html lang> switcher, 48px targets, and 320px reflow guards", () => {
    for (const page of [
      "web/pages/index.html",
      "web/pages/steps.html",
      "web/pages/notes.html",
      "web/pages/privacy.html",
      "web/pages/terms.html",
      "web/pages/help.html",
      "web/pages/how-it-works.html",
      "web/pages/about.html",
    ]) {
      const html = readUtf8(page);
      expect(html).toContain('<html lang="en" data-theme="dark">');
      expect(html).toContain('id="theme-toggle"');
      expect(html).toContain("data-brand-lockup");
      expect(html).toContain("data-brand-seal");
      expect(html).toContain("<header>");
      expect(html).toContain("<nav ");
      expect(html).toContain('<main id="main-content"');
      expect(html).toContain("<footer>");
      expect(html).toContain('class="skip-link" href="#main-content"');
      expect(html).toContain('id="lang-toggle"');
      expect(html).toContain('<script src="/scripts/companion.js" defer></script>');
      expect(html).not.toContain("[insert verified intake number]");
      expect(html).not.toMatch(/fonts\.googleapis\.com/i);
    }
    for (const pageWithLegalAid of [
      "web/pages/index.html",
      "web/pages/steps.html",
      "web/pages/notes.html",
      "web/pages/privacy.html",
      "web/pages/help.html",
    ]) {
      const html = readUtf8(pageWithLegalAid);
      expect(html).toContain('href="tel:+17075421290"');
      expect(html).toContain('href="tel:+17078434432"');
      expect(html).toContain('href="tel:+17073405610"');
    }
    expect(readUtf8("web/scripts/companion.js")).toContain("document.documentElement.lang =");
    const resources = JSON.parse(readUtf8("data/sonoma_county/resources.json")) as {
      beaconstep_entity?: { name: string; legal_affiliation_disclaimer: string };
      resources: Array<{
        name: string;
        phone: string;
        housing_phone?: string;
        elder_phone?: string;
        verification_status?: string;
        verified_at_iso?: string | null;
      }>;
    };
    expect(resources.beaconstep_entity?.name).toBe("BeaconStep");
    expect(resources.beaconstep_entity?.legal_affiliation_disclaimer).toContain("not a law firm");
    const legalAid = resources.resources.find((r) => r.name === "Legal Aid of Sonoma County");
    expect(legalAid?.phone).toBe("(707) 542-1290");
    expect(legalAid?.housing_phone).toBe("(707) 843-4432");
    expect(legalAid?.elder_phone).toBe("(707) 340-5610");
    expect(legalAid?.verification_status).toBe("VERIFIED");
    expect(legalAid?.verified_at_iso).toBeTruthy();

    const tokensCss = readUtf8("web/styles/beaconstep-tokens-v1.1.css");
    const baseCss = stripCssComments(readUtf8("web/styles/base.css"));
    expect(tokensCss).toContain("--bs-tap-target-min: 48px;");
    expect(baseCss).toContain("min-height: 48px;");
    expect(baseCss).toContain("min-width: 48px;");
    expect(baseCss).toContain("overflow-wrap: anywhere;");
    expect(baseCss).not.toMatch(/overflow-x\s*:\s*scroll/i);

    for (const match of baseCss.matchAll(/(?:^|[;{\s])width\s*:\s*(\d+)px/gi)) {
      expect(Number(match[1])).toBeLessThanOrEqual(320);
    }
  });

  it("verifies A2P 10DLC SMS compliance disclosures on /terms, /privacy, and /help", () => {
    const termsHtml = readUtf8("web/pages/terms.html");
    const privacyHtml = readUtf8("web/pages/privacy.html");
    const helpHtml = readUtf8("web/pages/help.html");
    const stepsHtml = readUtf8("web/pages/steps.html");

    expect(termsHtml).toContain("help@beaconstep.org");
    expect(termsHtml).toContain("Message and data rates may apply");
    expect(termsHtml).toContain("STOPALL");
    expect(termsHtml).toContain("UNSUBSCRIBE");
    expect(termsHtml).toContain("Carriers are not liable for delayed or undelivered messages");
    expect(termsHtml).toContain("pressing 7");
    expect(termsHtml).toContain("Pressing 9 or hanging up exits");
    expect(termsHtml).toContain("never sold, rented, leased, or shared with third parties or affiliates");

    expect(privacyHtml).toContain("help@beaconstep.org");
    expect(privacyHtml).toContain("never sold, rented, leased, or shared with third parties or affiliates");
    expect(privacyHtml).toContain('href="/terms"');

    expect(helpHtml).toContain('href="tel:911"');
    expect(helpHtml).toContain('href="tel:988"');
    expect(stepsHtml).toContain('href="/help"');
  });
});
