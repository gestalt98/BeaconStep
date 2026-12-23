import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const TOKENS_PATH = path.join(ROOT, "web/styles/beaconstep-tokens-v1.1.css");
const BASE_CSS_PATH = path.join(ROOT, "web/styles/base.css");

const tokensCss = fs.readFileSync(TOKENS_PATH, "utf8");
const baseCss = fs.readFileSync(BASE_CSS_PATH, "utf8");

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseCustomProperties(css: string): Map<string, string> {
  const clean = stripCssComments(css);
  const props = new Map<string, string>();
  const regex = /(--bs-[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  for (const match of clean.matchAll(regex)) {
    const name = match[1];
    const value = match[2];
    if (name && value) {
      props.set(name.trim(), value.trim());
    }
  }
  return props;
}

interface CssRuleBlock {
  selector: string;
  declarations: Map<string, string>;
}

function parseRuleBlocks(css: string): CssRuleBlock[] {
  const clean = stripCssComments(css);
  const blocks: CssRuleBlock[] = [];

  // Parse simple and single-level nested blocks (e.g. @media)
  const blockRegex = /([^{}@]+)\{([^{}]+)\}/g;
  for (const match of clean.matchAll(blockRegex)) {
    const rawSelector = match[1];
    const rawBody = match[2];
    if (!rawSelector || !rawBody) {
      continue;
    }
    const selector = rawSelector.replace(/\s+/g, " ").trim();
    const declarations = new Map<string, string>();
    for (const decl of rawBody.split(";")) {
      const colonIdx = decl.indexOf(":");
      if (colonIdx === -1) {
        continue;
      }
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      const val = decl.slice(colonIdx + 1).trim();
      if (prop && val) {
        declarations.set(prop, val);
      }
    }
    blocks.push({ selector, declarations });
  }
  return blocks;
}

function resolveColorHex(value: string, tokens: Map<string, string>, depth = 0): string | null {
  if (depth > 5) {
    return null;
  }
  const directHex = value.match(/#([0-9a-f]{6})\b/i);
  const varMatch = value.match(/var\(\s*(--bs-[a-z0-9-]+)(?:\s*,\s*([^)]+))?\)/i);
  if (varMatch && varMatch[1]) {
    const tokenVal = tokens.get(varMatch[1]);
    if (tokenVal) {
      const resolved = resolveColorHex(tokenVal, tokens, depth + 1);
      if (resolved) {
        return resolved;
      }
    }
    if (varMatch[2]) {
      return resolveColorHex(varMatch[2], tokens, depth + 1);
    }
  }
  if (directHex && directHex[1]) {
    return `#${directHex[1].toUpperCase()}`;
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid 6-digit hex color: ${hex}`);
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const tokens = parseCustomProperties(tokensCss);
const baseBlocks = parseRuleBlocks(baseCss);

describe("BeaconStep Brand Identity v1.1 Coastal California Tokens", () => {
  const REQUIRED_HEX_TOKENS: Record<string, string> = {
    "--bs-harbor-navy": "#1B365D",
    "--bs-harbor-navy-dark": "#12243F",
    "--bs-lighthouse-amber": "#A0510A",
    "--bs-lighthouse-amber-bright": "#D9822B",
    "--bs-deep-slate": "#1E293B",
    "--bs-coastal-fog": "#4E5968",
    "--bs-linen-white": "#FAF8F5",
    "--bs-soft-stone": "#EFEAE1",
    "--bs-warm-pebble": "#D8D0C3",
    "--bs-driftwood-border": "#766D60",
    "--bs-eucalyptus-sage": "#255C4C",
    "--bs-sage-tint": "#EBF3F0",
    "--bs-muted-terracotta": "#9E3B26",
    "--bs-terracotta-tint": "#FBF0ED",
    "--bs-pure-white": "#FFFFFF",
    "--bs-amber-tint": "#FDF4E7",
  };

  it("defines all 14 Coastal California v1.1 hex tokens plus white and amber tint", () => {
    for (const [tokenName, expectedHex] of Object.entries(REQUIRED_HEX_TOKENS)) {
      const actual = tokens.get(tokenName);
      expect(actual?.toUpperCase(), `Expected ${tokenName} to be ${expectedHex}`).toBe(expectedHex);
    }
  });

  it("defines Option 5 /assets/brand/ asset paths and typography/layout tokens", () => {
    expect(tokens.get("--bs-asset-seal-dark")).toContain("/assets/brand/beaconstep-seal-dark.png");
    expect(tokens.get("--bs-asset-seal-light")).toContain("/assets/brand/beaconstep-seal-light.png");
    expect(tokens.get("--bs-asset-mark-transparent")).toContain(
      "/assets/brand/beaconstep-mark-transparent.png",
    );
    expect(tokens.get("--bs-asset-lockup-dark")).toContain("/assets/brand/beaconstep-lockup-dark.png");
    expect(tokens.get("--bs-asset-lockup-light")).toContain("/assets/brand/beaconstep-lockup-light.png");
    expect(tokens.get("--bs-asset-mark-180")).toContain("/assets/brand/beaconstep-mark-180.png");
    expect(tokens.get("--bs-asset-favicon-32")).toContain("/assets/brand/favicon-32x32.png");
    expect(tokens.get("--bs-asset-favicon-16")).toContain("/assets/brand/favicon-16x16.png");

    expect(tokens.get("--bs-font-sans")).toContain("Atkinson Hyperlegible Next");
    expect(tokens.get("--bs-font-serif")).toContain("Newsreader");
    expect(tokens.get("--bs-font-mono")).toContain("JetBrains Mono");
    expect(tokens.get("--bs-text-floor")).toBe("1rem");
    expect(tokens.get("--bs-text-base")).toBe("1.125rem");
    expect(tokens.get("--bs-line-height-body")).toBe("1.6");
    expect(tokens.get("--bs-reading-max")).toBe("680px");
    expect(tokens.get("--bs-tap-target-min")).toBe("48px");
    expect(tokens.get("--bs-radius-sm")).toBe("2px");
    expect(tokens.get("--bs-radius-md")).toBe("4px");
    expect(tokens.get("--bs-radius-lg")).toBe("4px");
    expect(tokens.get("--bs-focus-ring-dark")?.toUpperCase()).toBe("3PX SOLID #D9822B");
    expect(tokens.get("--bs-focus-ring-light")?.toUpperCase()).toBe("3PX SOLID #A0510A");
  });

  it("self-hosts Latin/Spanish WOFF2 fonts under /assets/fonts/ within the < 120 KB budget (S4-A11Y-01a, #66)", () => {
    const fontsDir = path.join(ROOT, "web/assets/fonts");
    const fontFiles = fs.readdirSync(fontsDir).filter((f) => f.endsWith(".woff2"));
    expect(fontFiles.length).toBeGreaterThanOrEqual(5);
    const totalBytes = fontFiles.reduce(
      (sum, f) => sum + fs.statSync(path.join(fontsDir, f)).size,
      0,
    );
    expect(totalBytes).toBeGreaterThan(0);
    expect(totalBytes).toBeLessThan(120 * 1024);
    expect(baseCss).toContain("/assets/fonts/atkinson-hyperlegible-next-latin-400.woff2");
    expect(baseCss).toContain("/assets/fonts/newsreader-latin-400.woff2");
    expect(baseCss).toContain("/assets/fonts/jetbrains-mono-latin-400.woff2");
    expect(baseCss).not.toMatch(/fonts\.googleapis\.com/i);
  });

  it("documents the #D9822B contrast invariant explicitly in CSS comments and contains zero em/en-dashes", () => {
    expect(tokensCss).toContain("#D9822B");
    expect(tokensCss).toContain("4.14:1");
    expect(tokensCss).toContain("#12243F");
    expect(tokensCss).toContain("5.32:1");

    expect(tokensCss).not.toContain("\u2014");
    expect(tokensCss).not.toContain("\u2013");
    expect(baseCss).not.toContain("\u2014");
    expect(baseCss).not.toContain("\u2013");
  });
});

describe("WCAG 2.1 Computed Contrast Ratios & Dark Surface Guardrails", () => {
  it("meets WCAG 2.1 AAA (>= 7:1) for dark-mode default and light-mode primary reading copy", () => {
    const deepSlate = tokens.get("--bs-deep-slate")!;
    const harborNavy = tokens.get("--bs-harbor-navy")!;
    const harborNavyDark = tokens.get("--bs-harbor-navy-dark")!;
    const linenWhite = tokens.get("--bs-linen-white")!;
    const warmPebble = tokens.get("--bs-warm-pebble")!;
    const amberBright = tokens.get("--bs-lighthouse-amber-bright")!;

    // Light mode AAA
    expect(contrastRatio(deepSlate, linenWhite)).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(harborNavy, linenWhite)).toBeGreaterThanOrEqual(7.0);

    // Dark mode default AAA + SC 1.4.11 focus ring (>= 3.0:1)
    expect(contrastRatio(linenWhite, harborNavyDark)).toBeGreaterThanOrEqual(14.0);
    expect(contrastRatio(linenWhite, harborNavy)).toBeGreaterThanOrEqual(11.0);
    expect(contrastRatio(warmPebble, harborNavy)).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(amberBright, harborNavyDark)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(amberBright, harborNavy)).toBeGreaterThanOrEqual(3.0);
  });

  it("meets WCAG 2.1 AA (>= 4.5:1) for accessible amber, metadata copy, and semantic status chips", () => {
    const lighthouseAmber = tokens.get("--bs-lighthouse-amber")!;
    const linenWhite = tokens.get("--bs-linen-white")!;
    const coastalFog = tokens.get("--bs-coastal-fog")!;
    const eucalyptusSage = tokens.get("--bs-eucalyptus-sage")!;
    const sageTint = tokens.get("--bs-sage-tint")!;
    const mutedTerracotta = tokens.get("--bs-muted-terracotta")!;
    const terracottaTint = tokens.get("--bs-terracotta-tint")!;

    expect(contrastRatio(lighthouseAmber, linenWhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(coastalFog, linenWhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(eucalyptusSage, sageTint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(mutedTerracotta, terracottaTint)).toBeGreaterThanOrEqual(4.5);
  });

  it("verifies #D9822B passes AA on #12243F (>= 4.5:1) and fails AA on #1B365D (< 4.5:1)", () => {
    const amberBright = tokens.get("--bs-lighthouse-amber-bright")!;
    const harborNavyDark = tokens.get("--bs-harbor-navy-dark")!;
    const harborNavy = tokens.get("--bs-harbor-navy")!;

    const onDarkNavy = contrastRatio(amberBright, harborNavyDark);
    const onHarborNavy = contrastRatio(amberBright, harborNavy);

    expect(onDarkNavy).toBeGreaterThanOrEqual(4.5);
    expect(onDarkNavy).toBeCloseTo(5.32, 1);

    expect(onHarborNavy).toBeLessThan(4.5);
    expect(onHarborNavy).toBeCloseTo(4.14, 1);
  });

  it("asserts base.css never pairs #D9822B normal text with #1B365D and pairs .banner-dark-accent with #12243F", () => {
    for (const block of baseBlocks) {
      const fg = block.declarations.get("color");
      const bg = block.declarations.get("background-color") ?? block.declarations.get("background");
      if (!fg || !bg) {
        continue;
      }
      const fgHex = resolveColorHex(fg, tokens);
      const bgHex = resolveColorHex(bg, tokens);
      if (fgHex === "#D9822B" && bgHex === "#1B365D") {
        throw new Error(
          `Forbidden contrast pairing in base.css selector "${block.selector}": #D9822B text on #1B365D background (4.14:1 < 4.5:1 AA)`,
        );
      }
    }

    const darkAccentBlock = baseBlocks.find((b) => b.selector === ".banner-dark-accent");
    expect(darkAccentBlock).toBeDefined();
    expect(resolveColorHex(darkAccentBlock!.declarations.get("color")!, tokens)).toBe("#D9822B");
    expect(resolveColorHex(darkAccentBlock!.declarations.get("background-color")!, tokens)).toBe(
      "#12243F",
    );

    const confirmedBlock = baseBlocks.find((b) => b.selector === ".status-confirmed");
    expect(confirmedBlock).toBeDefined();
    expect(resolveColorHex(confirmedBlock!.declarations.get("color")!, tokens)).toBe("#255C4C");
    expect(resolveColorHex(confirmedBlock!.declarations.get("background-color")!, tokens)).toBe(
      "#EBF3F0",
    );

    const warningBlock = baseBlocks.find((b) => b.selector === ".status-warning");
    expect(warningBlock).toBeDefined();
    expect(resolveColorHex(warningBlock!.declarations.get("color")!, tokens)).toBe("#9E3B26");
    expect(resolveColorHex(warningBlock!.declarations.get("background-color")!, tokens)).toBe(
      "#FBF0ED",
    );
  });
});

describe("Accessible Base CSS Invariants (Typography, Tap Targets, Focus, Reflow, Motion)", () => {
  it("enforces 48px minimum tap target on interactive controls", () => {
    const interactiveBlock = baseBlocks.find(
      (b) =>
        b.selector.includes("button") &&
        b.selector.includes("a.btn") &&
        b.selector.includes("input") &&
        b.selector.includes("select") &&
        b.selector.includes('[role="button"]'),
    );
    expect(interactiveBlock).toBeDefined();
    expect(interactiveBlock!.declarations.get("min-height")).toContain("48px");
    expect(interactiveBlock!.declarations.get("min-width")).toContain("48px");
  });

  it("enforces theme-aware 3px :focus-visible ring and shadow-free cards", () => {
    const focusBlock = baseBlocks.find((b) => b.selector.includes(":focus-visible"));
    expect(focusBlock).toBeDefined();
    expect(focusBlock!.declarations.get("outline")).toContain("--bs-focus-ring");
    expect(baseCss).toContain("box-shadow: none;");
  });

  it("enforces 18px (1.125rem) default body, 16px (1rem) strict floor, 1.6 line-height, and 680px max measure", () => {
    const bodyBlock = baseBlocks.find((b) => b.selector === "body");
    expect(bodyBlock).toBeDefined();
    expect(bodyBlock!.declarations.get("font-size")).toContain("1.125rem");
    expect(bodyBlock!.declarations.get("line-height")).toContain("1.6");
    expect(bodyBlock!.declarations.get("overflow-wrap")).toBe("anywhere");
    expect(bodyBlock!.declarations.get("word-break")).toBe("normal");

    const mainBlock = baseBlocks.find((b) => b.selector === "main");
    expect(mainBlock).toBeDefined();
    expect(mainBlock!.declarations.get("max-width")).toContain("680px");

    // Verify no font-size rule drops below 1rem / 16px
    for (const block of baseBlocks) {
      const fontSize = block.declarations.get("font-size");
      if (!fontSize) {
        continue;
      }
      const remMatch = fontSize.match(/^([0-9.]+)rem$/i);
      if (remMatch && remMatch[1]) {
        expect(Number.parseFloat(remMatch[1])).toBeGreaterThanOrEqual(1);
      }
      const pxMatch = fontSize.match(/^([0-9.]+)px$/i);
      if (pxMatch && pxMatch[1]) {
        expect(Number.parseFloat(pxMatch[1])).toBeGreaterThanOrEqual(16);
      }
    }
  });

  it("includes font-display: swap and @media (prefers-reduced-motion: reduce)", () => {
    expect(baseCss).toMatch(/font-display\s*:\s*swap\s*;/i);
    expect(baseCss).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/i);
  });
});
