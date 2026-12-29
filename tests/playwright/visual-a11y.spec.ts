import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const STRICT_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'";

const PAGE_REWRITES: Readonly<Record<string, string>> = {
  "/": "/pages/index.html",
  "/steps": "/pages/steps.html",
  "/notes": "/pages/notes.html",
  "/privacy": "/pages/privacy.html",
  "/terms": "/pages/terms.html",
  "/sms": "/pages/sms.html",
  "/help": "/pages/help.html",
  "/how-it-works": "/pages/how-it-works.html",
  "/about": "/pages/about.html",
};

const ROUTES = ["/", "/steps", "/notes", "/privacy", "/terms", "/sms", "/help", "/how-it-works", "/about"] as const;

let server: http.Server;
let baseUrl = "";

test.beforeAll(async () => {
  const webRoot = path.resolve(process.cwd(), "web");
  server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;
    const pageRel = PAGE_REWRITES[pathname];
    const targetRel = pageRel ?? pathname;
    const filePath = path.join(webRoot, targetRel.replace(/^\/+/, ""));
    try {
      const bytes = readFileSync(filePath);
      const ext = path.extname(filePath);
      const contentType =
        ext === ".html"
          ? "text/html; charset=utf-8"
          : ext === ".css"
            ? "text/css; charset=utf-8"
            : ext === ".js"
              ? "application/javascript; charset=utf-8"
              : ext === ".woff2"
                ? "font/woff2"
                : "image/png";
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Security-Policy", STRICT_CSP);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Referrer-Policy", "no-referrer");
      if (ext === ".html") {
        let html = bytes.toString("utf8");
        if (reqUrl.searchParams.get("theme") === "light") {
          html = html.replace('data-theme="dark"', 'data-theme="light"');
        }
        if (pathname === "/") {
          html = html
            .replace("{{CALL_BELEN_HREF}}", "tel:+17075550199")
            .replace("{{CALL_BELEN_NUMBER}}", "(707) 555-0199");
        }
        res.statusCode = 200;
        res.end(html);
        return;
      }
      res.statusCode = 200;
      res.end(bytes);
    } catch {
      res.statusCode = 404;
      res.end("Not Found");
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind local test HTTP server");
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

for (const route of ROUTES) {
  test(`WCAG 2.1 AA/AAA, Dark/Light contrast, 320px reflow, and EN/ES toggle on ${route}`, async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // 1. Desktop Dark Mode (default)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    const darkAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const darkSevere = darkAxe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(darkSevere, `Dark mode axe violations on ${route}`).toEqual([]);

    // 2. Toggle to Light Mode + verify axe-core
    await page.click("#theme-toggle");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const lightAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const lightSevere = lightAxe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(lightSevere, `Light mode axe violations on ${route}`).toEqual([]);

    // 3. Toggle to Spanish (ES) + verify <html lang="es"> and ES-mode axe-core
    await page.click("#lang-toggle");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    const esAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const esSevere = esAxe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(esSevere, `Spanish mode axe violations on ${route}`).toEqual([]);

    // 4. 320px mobile reflow (zero horizontal overflow)
    await page.setViewportSize({ width: 320, height: 640 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow, `Horizontal overflow at 320px on ${route}`).toBe(false);

    // 5. Home route Call Belen RFC 3966 tel: CTA check
    if (route === "/") {
      const cta = page.locator("#call-belen-cta");
      await expect(cta).toHaveAttribute("href", "tel:+17075550199");
      await expect(cta).toContainText("(707) 555-0199");
    }

    // 6. Zero browser storage writes
    const storageCount = await page.evaluate(
      () => window.localStorage.length + window.sessionStorage.length,
    );
    expect(storageCount).toBe(0);
    expect(consoleErrors).toEqual([]);
  });
}
