# BeaconStep Live Production Frontend, Mobile WCAG 2.1 AA/AAA & Payload Audit (`S3-QA-03`)

- **Date (UTC):** `2026-12-21`
- **Production Origin:** `https://beaconstep.org` (`deploy-production.yml` run `50864915767`, `monitor-health.yml` run `50866286718`)
- **Automated Regression Suites:** `tests/a11y/bilingual-wcag.test.ts` (6/6 PASS), `tests/unit/companion-pages.test.ts` (8/8 PASS), `tests/unit/tokens-contrast.test.ts` (11/11 PASS)

---

## 1. Live Edge Transport, Security Headers & Redirects (`https://beaconstep.org`)

| Endpoint | HTTP Status | Verified Live Headers & Behavior |
| --- | --- | --- |
| `GET https://www.beaconstep.org/` | `301` | Redirects permanently to `https://beaconstep.org/` |
| `GET https://beaconstep.org/` | `302` | Redirects to `https://beaconstep.org/steps`; HSTS `max-age=31536000; includeSubDomains`; strict CSP |
| `GET /steps`, `/notes`, `/privacy` | `200` | `Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` |
| `GET /assets/brand/beaconstep-mark-180.png` | `200` | `Cache-Control: public, max-age=31536000, immutable` |
| `GET /ivr/static` | `200` | Bilingual EN/ES TwiML (`Polly.Joanna-Neural` / `Polly.Lupe-Neural`), zero `<Record>` tags |
| `POST /api/notes/summary`, `/api/notes/delete` | `503` / `429` | `Cache-Control: no-store`; Cloudflare Free WAF (`10 req / 10 s` on `/api/*`) verified live returning `HTTP 429` starting at request `11/13` |

---

## 2. Live Mobile Payload & Slow 3G / Lifeline Audit (`https://beaconstep.org`)

Measured live over HTTPS with gzip/brotli compression (`curl --compressed`):

| Asset | Compressed Size | TTFB / Total | Notes |
| --- | --- | --- | --- |
| `/steps` (HTML + embedded EN/ES JSON) | `3,802 B` (`3.8 KB`) | `125 ms` | `32` `data-i18n` nodes, zero external fonts/CDNs |
| `/notes` (HTML + embedded EN/ES JSON) | `4,605 B` (`4.6 KB`) | `130 ms` | `39` `data-i18n` nodes, `#token=` fragment scrub + print button |
| `/privacy` (HTML + embedded EN/ES JSON) | `3,790 B` (`3.8 KB`) | `133 ms` | `29` `data-i18n` nodes, Web Privacy Card carrier-log caveat |
| `/styles/beaconstep-tokens-v1.1.css` | `1,479 B` (`1.5 KB`) | `238 ms` | Coastal California WCAG v1.1 tokens |
| `/styles/base.css` | `3,313 B` (`3.3 KB`) | `111 ms` | 320px reflow, `>= 48px` targets, `@media print` rules |
| `/scripts/companion.js` | `1,741 B` (`1.7 KB`) | `177 ms` | `3,893 B` raw (`< 4096 B` budget), zero cookies/storage |
| `/assets/brand/beaconstep-mark-180.png` | `21,318 B` (`21.3 KB`) | `180 ms` | Immutable cache |
| `/assets/brand/beaconstep-lockup-light.png` | `680,288 B` (`680.3 KB`) | `271 ms` | **Sprint 4 Optimization Target** (see Section 4) |
| `/assets/brand/beaconstep-seal-light.png` | `628,088 B` (`628.1 KB`) | `499 ms` | **Sprint 4 Optimization Target** (see Section 4) |

- **Critical Text & Controls Payload (`/steps` HTML + 2 CSS + JS):** **`10.3 KB` compressed** -> text, navigation, `?lang=es` switcher, and `tel:` Legal Aid buttons render immediately even on Slow 3G Lifeline connections without blocking on images (every `<img>` carries explicit `width`, `height`, and `alt`).

---

## 3. WCAG 2.1 AA/AAA & Bilingual EN/ES Checklist (`320px` / `375px` Mobile)

- [x] **Color Contrast (`v1.1` Tokens):** Deep Slate (`#1F2933`) & Harbor Navy (`#1B365D`) on Linen White (`#F9F7F2`) `>= 7.0:1` (AAA); `#D9822B` strictly paired with `#12243F` (`>= 5.32:1` AA) and blocked from `#1B365D`.
- [x] **320px / 375px Mobile Reflow:** Zero horizontal overflow (`overflow-wrap: anywhere`, zero `width > 320px` declarations, zero `overflow-x: scroll`).
- [x] **Touch Targets & Keyboard Hygiene:** All interactive links, buttons, `#print-checklist-btn`, and `#lang-toggle` enforce `min-height: 48px` and `min-width: 48px`; skip-link (`#main-content`), semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), and `Escape` focus return on `/notes` confirmation modal verified.
- [x] **Bilingual EN/ES Parity:** `100%` key parity across `steps-i18n.json`, `notes-i18n.json`, and `privacy-i18n.json`; `?lang=es` propagates across `/steps`, `/notes`, and `/privacy` and dynamically updates `<html lang>`.
- [x] **Courthouse Print Checklist (`S3-FE-02`):** `@media print` hides nav/hero buttons/modals and renders crisp black-on-white checklist with verified Legal Aid intake numbers (`(707) 542-1290`, `(707) 843-4432`, `(707) 340-5610`).
- [x] **Zero Em-Dashes / En-Dashes:** `node scripts/check-no-dashes.mjs` passed with `0` violations across all pages, JSON dictionaries, CSS, and scripts.

---

## 4. Sprint 4 Non-Blocking Performance Recommendation
- Resize/compress `beaconstep-lockup-light.png` (`680 KB`) and `beaconstep-seal-light.png` (`628 KB`) to match their rendered `<= 320px` display dimensions (target `< 25 KB` each in WebP/PNG) to trim total image transfer by `> 95%` on Slow 3G Lifeline plans, alongside backlogged `#66` (optional low-vision Atkinson Hyperlegible WOFF2 font pack).
