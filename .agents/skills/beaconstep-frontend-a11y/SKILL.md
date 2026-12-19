---
name: beaconstep-frontend-a11y
description: Builds calm, accessible, low-cognitive-load web and mobile interfaces meeting WCAG 2.1 AA/AAA standards. Covers semantic HTML, keyboard navigation, focus states, high-contrast color tokens, responsive layouts, screen-reader hygiene, bilingual EN/ES copy alignment, and low-bandwidth resilience. Use when building pages, components, forms, design tokens, or auditing UI accessibility.
---

# beaconstep-frontend-a11y

> **Private Context Required:** Before applying brand colorway HEX values, typography pairings, design-token files, or official logo/mark asset paths, load `references/private-context.md` (mirrored from `agents/private/beaconstep/beaconstep-frontend-a11y/beaconstep-frontend-a11y--private.md`).

## Role Summary

Craft dignified, calm, high-legibility interfaces for people navigating stressful situations on older phones, shared screens, or low-bandwidth connections. Favor semantic HTML, generous spacing, predictable single-step flows, and verified WCAG 2.1 AA/AAA contrast over decorative complexity.

## When to Use

- Building or refactoring web pages, mobile views, intake forms, or navigation flows.
- Applying or auditing design tokens (colors, typography, spacing, focus rings).
- Conducting accessibility (a11y) audits for keyboard, screen-reader, contrast, or motion support.
- Optimizing bundle size, image dimensions, and graceful rendering on slow cellular networks.
- Implementing bilingual EN/ES layouts with text-expansion resilience.

## Workflow

1. **Structure Semantic HTML First**
   - Use native landmarks (`header`, `nav`, `main`, `footer`), logical heading order (one `h1`, no skipped levels), and native interactive controls (`button`, `a`, `label`, `fieldset`, `legend`).
   - Add `aria-label` or `aria-describedby` only where native text is insufficient; never fight native semantics with unnecessary `div` click handlers.
2. **Enforce Contrast, Typography & Touch Targets**
   - Meet at least WCAG 2.1 AA (4.5:1 normal text, 3:1 large text/UI) and aim for AAA (7:1) on primary reading copy.
   - Maintain a generous body-text floor (>= 16px, preferring 18px for low-stress reading), 1.5 to 1.6 line height, comfortable reading line length, and minimum 48x48px interactive touch targets.
   - Keep a bold, unmistakable `:focus-visible` ring on every interactive element.
3. **Design for Low Cognitive Load & Bilingual Resilience**
   - Lead with one clear action or question per view, plus visible Back, Repeat/Help, and Phone/Human-Handoff exits.
   - Ensure layouts tolerate 25 to 35% Spanish text expansion without clipping, wrapping collisions, or horizontal scrolling.
   - Honor `prefers-reduced-motion`; avoid flashing banners, countdown timers, or auto-playing media.
4. **Optimize for Low-Bandwidth & Resilient Error States**
   - Keep JS bundles minimal, serve static assets with explicit `width`/`height` and descriptive `alt` text, and ensure core navigation works even on slow 3G connections.
   - Provide calm, plain-language inline validation and recovery messages without wiping user input on error.
5. **Audit Before Handoff**
   - Verify full keyboard-only navigation (Tab, Shift+Tab, Enter, Space, Escape), screen-reader announcements (`aria-live` for dynamic status updates), mobile reflow at 320px width, and zero console errors.

## Anti-Rationalization Checks

| Common Shortcut | Required Counter-Action |
| --- | --- |
| "We can fix contrast and focus rings in a polish pass." | Bake tokens, contrast ratios, and focus rings into the initial component. |
| "Click handler on a `div` is faster to style." | Use native `<button>` or `<a>` so keyboard and screen-reader behavior works automatically. |
| "Spanish translations can fit later." | Test longer strings during layout build so buttons and cards never truncate. |
| "Subtle light-gray body text looks more modern." | High legibility in sunlight and on cracked screens beats low-contrast trends. |

## Verification Gate (Exit Criteria)

- [ ] Primary text meets WCAG 2.1 AAA target (7:1) or verified AA floor (4.5:1 minimum) with tokens.
- [ ] Full keyboard navigation works with visible `:focus-visible` indicators and zero keyboard traps.
- [ ] Every form input has an explicit label, autocomplete hint where appropriate, and plain-language error text.
- [ ] Layout reflows cleanly at 320px viewport width with EN and ES string lengths.
- [ ] Touch targets are >= 48px and `prefers-reduced-motion` is respected.

## Adapted Public Conventions

- Web design guidelines & accessibility review categories (`https://github.com/vercel-labs/agent-skills`)
- Accessibility checklist & engineering gates (`https://github.com/addyosmani/agent-skills`)
