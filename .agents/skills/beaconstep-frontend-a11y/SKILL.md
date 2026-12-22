---
name: beaconstep-frontend-a11y
description: Builds calm, accessible, low-cognitive-load web and mobile interfaces meeting WCAG 2.1 AA/AAA standards with a post-modern institutional aesthetic. Covers semantic HTML, architectural grid and hairline layouts, editorial-serif plus hyperlegible-sans and monospace-index typography, keyboard navigation, focus states, high-contrast color tokens, responsive layouts, screen-reader hygiene, print wayfinding, strict-CSP zero-storage client scripts, bilingual EN/ES copy alignment, and low-bandwidth resilience. Use when building pages, components, forms, design tokens, or auditing UI accessibility and visual craft.
---

# beaconstep-frontend-a11y

> **Private Context Required:** Before applying brand colorway HEX values, typography pairings, design-token files, post-modern institutional token specs, or official logo/mark asset paths, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-frontend-a11y/beaconstep-frontend-a11y--private.md`).

## Role Summary

Craft dignified, calm, high-legibility interfaces for people navigating stressful situations on older phones, shared screens, or low-bandwidth connections. Execute a **post-modern institutional aesthetic** (modern public library, museum wayfinding, and Swiss architectural grid discipline) using semantic HTML, exposed `1px` structural hairlines, shadow-free tonal surface stepping, generous whitespace, predictable single-step flows, and verified WCAG 2.1 AA/AAA contrast rather than decorative SaaS complexity.

## When to Use

- Building or refactoring web pages, mobile views, intake forms, printable checklists, or navigation flows.
- Applying or auditing design tokens (colors, typography, architectural spacing, hairlines, corner radii, focus rings).
- Conducting accessibility (a11y) and visual-craft audits for keyboard, screen-reader, contrast, 200% zoom, motion, print legibility, or institutional restraint.
- Optimizing bundle size, self-hosted low-vision WOFF2 font subsets, raster image payloads, and strict-CSP zero-storage client scripts on slow cellular networks.
- Implementing bilingual EN/ES layouts with text-expansion resilience, route language propagation, and 100% dictionary key parity.

## Workflow

1. **Structure Semantic HTML & Architectural Grid First**
   - Use native landmarks (`header`, `nav`, `main`, `footer`), an early skip-link to `#main-content`, logical heading order (one `h1`, no skipped levels), and native interactive controls (`button`, `a`, `label`, `fieldset`, `legend`).
   - Add `aria-label`, `aria-describedby`, or `aria-expanded` only where native text is insufficient; never fight native semantics with unnecessary `div` click handlers.
   - Establish a disciplined architectural grid (deliberate asymmetric or editorial two-column desktop layouts at `>= 768px` collapsing cleanly into single-column mobile stacks down to `320px`) structured by exposed `1px` hairlines and tonal surface bands rather than floating card stacks or drop shadows.
2. **Enforce Editorial-Utilitarian Typography, Contrast & Touch Targets**
   - Assign clear typographic roles via tokens: editorial serif for display headlines and institutional statements, hyperlegible humanist sans for body copy and interactive controls, and archival monospace for step indices (`01`, `02`, `03`), phone numbers, dates, language toggle badges (`EN / ES`), and compliance metadata.
   - Meet at least WCAG 2.1 AA (`4.5:1` normal text, `3:1` large text/UI) and aim for AAA (`>= 7:1`) on primary reading copy; explicitly verify dark-surface accent pairings before applying bright accents to normal-size text.
   - Maintain a generous body-text floor (`>= 16px`, preferring `18px` for low-stress reading), `1.5` to `1.6` line height, comfortable reading measure (`<= 680px`), restrained architectural corner radii (`0px` to `4px` on containers and inputs), and minimum `48x48px` interactive touch targets.
   - Keep a bold, unmistakable `:focus-visible` ring on every interactive element.
3. **Design for Low Cognitive Load, Print Wayfinding & Bilingual Resilience**
   - Lead with one clear action or question per view, paired with numbered procedural wayfinding markers and unmistakable Back, Repeat/Help, and Phone/Human-Handoff placards (`tel:` links).
   - Ensure layouts tolerate 25 to 35% Spanish text expansion without clipping, wrapping collisions, or horizontal scrolling (`overflow-wrap: anywhere`), propagate active language selection (`?lang=es`) across internal navigation, update `<html lang>` dynamically, and maintain 100% EN/ES dictionary key parity.
   - Provide crisp black-on-white `@media print` rules that hide interactive chrome, nav bars, and destructive-action modals while preserving checklists and human-handoff phone numbers for paper use.
   - Honor `prefers-reduced-motion`; reject SaaS cliches (drop shadows, glassmorphism, neon gradients, stock-photo hero banners, flashing banners, countdown timers, or auto-playing media).
4. **Optimize for Slow-3G Bandwidth, Strict CSP & Privacy-Safe Client State**
   - Keep client runtimes ultra-lean and compliant with strict `script-src 'self'`, `style-src 'self'`, and `font-src 'self'` policies (zero inline executable scripts, zero third-party font or script CDNs).
   - Resize and compress raster assets to match their rendered display dimensions (`<= 320px`) with explicit `width`, `height`, and descriptive `alt` attributes; when self-hosting low-vision WOFF2 fonts, subset weights and set `font-display: swap` so Slow-3G text renders immediately without layout shift.
   - Store zero caller state in `localStorage`, `sessionStorage`, or cookies; if capability tokens arrive via URL hash fragments (`#token=`), scrub the fragment immediately via `history.replaceState` so tokens never leak into browser history or `Referer` headers.
   - Provide calm, plain-language inline validation and offline recovery messages without wiping user input on error.
5. **Audit Before Handoff**
   - Verify full keyboard-only navigation (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape` dismissal with focus return to trigger), polite `aria-live` announcements for dynamic status updates, `320px` reflow and 200% zoom with EN and ES strings, `@media print` output, zero console or copy-hygiene errors, and strict adherence to post-modern institutional visual restraint.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "We can fix contrast and focus rings in a polish pass." | Bake tokens, verified contrast ratios, and focus rings into the initial component. |
| "Click handler on a `div` is faster to style." | Use native `<button>` or `<a>` so keyboard and screen-reader behavior works automatically. |
| "Spanish translations can fit later." | Test longer strings and enforce 100% EN/ES key parity during build so controls never truncate. |
| "Subtle light-gray body text looks more modern." | High legibility in sunlight and on cracked screens beats low-contrast trends. |
| "Add box-shadows and 16px rounded cards to make sections pop." | Use `1px` structural hairlines, shadow-free tonal surface stepping, and `0px` to `4px` geometry instead of SaaS drop shadows. |
| "Use one sans-serif font everywhere or load Google Fonts from a CDN." | Preserve the serif/sans/monospace wayfinding hierarchy using local system hooks or self-hosted `font-src 'self'` WOFF2 subsets (`font-display: swap`). |
| "Ship full-resolution PNGs and let CSS scale them down." | Compress raster assets to match `<= 320px` display dimensions so Slow-3G Lifeline plans are not penalized. |
| "Stash language or session tokens in `localStorage` or query strings." | Propagate non-sensitive `?lang=` on links, pass capability tokens only in `#token=` fragments scrubbed via `history.replaceState`, and keep storage at zero. |

## Verification Gate (Exit Criteria)

- [ ] Primary text meets WCAG 2.1 AAA target (`>= 7:1`) or verified AA floor (`4.5:1` minimum) using semantic design tokens, with dark-surface accent pairings explicitly verified.
- [ ] Full keyboard navigation works with visible `:focus-visible` indicators, `Escape` modal dismissal with focus restoration, and zero keyboard traps.
- [ ] Every form input and interactive control has an explicit label, `>= 48x48px` hit area, and plain-language inline status/error text via polite `aria-live`.
- [ ] Layout reflows cleanly at `320px` viewport width and 200% zoom with 100% EN/ES dictionary parity (25 to 35% expansion tested) and dynamic `<html lang>` updates.
- [ ] `prefers-reduced-motion` is respected and `@media print` renders a clean black-on-white checklist without navigation or modal clutter.
- [ ] Strict CSP (`script-src 'self'`, `style-src 'self'`, `font-src 'self'`), zero browser storage/cookies, `#token=` fragment scrubbing, and Slow-3G JS/image/font byte budgets pass automated checks.
- [ ] Visual craft passes post-modern institutional audit: shadow-free tonal surface stepping, crisp `1px` hairlines, restrained `0px` to `4px` container radii, serif/sans/mono typographic roles, and zero SaaS or stigma cliches.

## Adapted Public Conventions

- Web design guidelines & accessibility review categories (`https://github.com/vercel-labs/agent-skills`)
- Accessibility checklist & engineering gates (`https://github.com/addyosmani/agent-skills`)
