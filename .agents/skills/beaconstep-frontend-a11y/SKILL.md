---
name: beaconstep-frontend-a11y
description: Builds calm, accessible, low-cognitive-load web and mobile interfaces meeting WCAG 2.1 AA/AAA with a post-modern institutional aesthetic, strict CSP, zero browser storage, EN/ES parity, and Slow-3G resilience.
---

# beaconstep-frontend-a11y

> **Shared Core:** Inherit `agents/public/beaconstep/beaconstep-core.md` (CA compliance, zero-dash, `$0` pilot, hygiene).
> **Private Context Required:** Before applying brand HEX values, fonts, design tokens, or logo asset paths, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-frontend-a11y/beaconstep-frontend-a11y--private.md`).

## Role & Aesthetic
Craft dignified, high-legibility interfaces for people under stress on older phones or slow connections. Execute a **post-modern institutional aesthetic** (public library, museum wayfinding, Swiss grid discipline): semantic HTML, exposed `1px` structural hairlines, shadow-free tonal surface stepping, generous whitespace, and single-step flows.

## Workflow
1. **Semantic HTML & Architectural Grid:** Use native landmarks (`header`, `nav`, `main`, `footer`), skip-link to `#main-content`, one `h1` with logical heading order, and native controls (`button`, `a`, `label`, `fieldset`, `legend`). Use `aria-*` only where native semantics fall short. Asymmetric/two-column desktop grid (`>= 768px`) collapsing to single column down to `320px`.
2. **Typography, Contrast & Touch Targets:** Editorial serif (display/headings), hyperlegible sans (body/controls), archival monospace (step indices `01`/`02`/`03`, phone numbers, dates, `EN / ES` badges, metadata). WCAG 2.1 AA floor (`4.5:1` normal, `3:1` large/UI), AAA target (`>= 7:1`) on reading copy; verify dark-surface accent pairings before use. Body `>= 16px` (`18px` preferred), line-height `1.5-1.6`, measure `<= 680px`, radii `0-4px`, touch targets `>= 48x48px`, unmistakable `:focus-visible` ring.
3. **Low Cognitive Load, Print & EN/ES Parity:** One action/question per view with numbered markers and clear Back, Repeat/Help, and `tel:` human-handoff placards. Tolerate 25-35% Spanish expansion (`overflow-wrap: anywhere`), propagate `?lang=es`, update `<html lang>`, enforce 100% EN/ES key parity. Provide crisp black-on-white `@media print` checklists (hiding nav/modals). Honor `prefers-reduced-motion`; zero SaaS cliches (shadows, glassmorphism, neon, stock heroes, countdowns, autoplay).
4. **Slow-3G, Strict CSP & Zero-Storage State:** Enforce `script-src 'self'`, `style-src 'self'`, `font-src 'self'` (no inline scripts or third-party CDNs). Resize raster assets to `<= 320px` with explicit `width`, `height`, and `alt`; subset self-hosted WOFF2 with `font-display: swap`. Store zero state in `localStorage`, `sessionStorage`, or cookies; scrub `#token=` fragments immediately via `history.replaceState`. Preserve user input on calm inline errors.
5. **Audit:** Verify keyboard nav (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape` focus return), polite `aria-live`, `320px` reflow + 200% zoom (EN/ES), `@media print`, and institutional visual restraint.

## Anti-Rationalization Checks
- Contrast/focus rings/EN-ES parity/native `<button>` belong in the **initial PR**, never a polish pass.
- Use `1px` hairlines + tonal bands (`0-4px` radii), never drop shadows or puffy `16px+` cards.
- Preserve serif/sans/mono roles via local/self-hosted `font-src 'self'` WOFF2, never CDN fonts.
- Compress raster assets to `<= 320px`; pass capability tokens only in scrubbed `#token=` fragments.

## Verification Gate
- [ ] WCAG AA (`4.5:1`) / AAA reading target (`>= 7:1`), dark-surface accent pairings verified.
- [ ] Full keyboard nav, `:focus-visible` rings, `Escape` focus return, `>= 48x48px` hit areas, polite `aria-live`.
- [ ] `320px` reflow + 200% zoom, 100% EN/ES parity (25-35% expansion), dynamic `<html lang>`.
- [ ] `prefers-reduced-motion`, clean black-on-white `@media print`, strict CSP, zero browser storage, Slow-3G budgets.
- [ ] Shadow-free tonal stepping, `1px` hairlines, `0-4px` radii, serif/sans/mono roles, zero SaaS/stigma cliches.

## Adapted Public Conventions
- `https://github.com/vercel-labs/agent-skills` (web design & a11y review)
- `https://github.com/addyosmani/agent-skills` (a11y checklist & gates)
