# UI theme (D-026)

**One theme for the app and the website: "School Blue".** Chosen by Ayush on 2026-12-12, who asked that
the app and website use the same theme and stay that way. It is Option A (Classic Trust) rebuilt on the
school's own colours: the royal blue of the signboard, the sky blue of the emblem's octagon and the gold of
the crayon in the logo.

**Single source:** every colour, font, radius and shadow is defined once, in the `:root` block at the top of
`src/app/globals.css` (`--sb-*`). The app uses them through Tailwind names (`bg-primary`, `text-muted`,
`font-head`, `rounded-[var(--radius-card)]`). The website is a **separate static project** (Ayush, 2026-12-12:
the app is dynamic, the website static; same client and users, separate projects) with its own copy of the
same `--sb-*` values (website built after the app; it will get a test that fails if the two copies differ). Rules that keep them the same:
- No hex colours in components: add a token to `globals.css` if one is missing.
- Headings use `font-head` (Lora; Noto Serif for Hindi/Gujarati), text uses Poppins (Noto Sans).
- Home screens and the website hero use `.sb-header` (deep blue, notebook ruling, gold edge); inner screens and
  the website navigation are white with deep-blue titles.
- Avatars, icon chips and step numbers use `.octagon`, the emblem's shape.
- Main buttons are royal blue on white and gold (with deep-blue text) on deep blue, on both products.

Previews (claude.ai, private to Ayush): "Website theme options" and "App theme options".
The repo copy `docs/design/website-themes.html` and `docs/design/shots/` keep the original comparison.
Options A, B and C were removed from the code on 2026-12-12.

## Why School Blue

| | School Blue (chosen) | A Classic Trust | B Bright & Friendly | C Modern Minimal |
| --- | --- | --- | --- | --- |
| Matches the logo and signboard | Yes: same blues, gold accent | Partly: darker navy, cream | No: green fights the blue emblem | No: maroon fights the blue emblem |
| Same brand as the parent app | Yes: one set of tokens for both | Close | No | No |
| Hindi and Gujarati | Serif headings via Noto Serif, Poppins/Noto Sans body | Same | Poppins only | Same |
| Tone for a trust-run SSC school | Established, calm | Established | Playful, suits pre-primary only | Corporate; "Small school" undersells it |

A parent sees the same blue on the gate, on the website and in the app, so the official site is
recognisably the school's own. That matters here because the site has to replace the JustDial listing in
people's minds.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| Brand blue | `#234E9A` | Links, buttons, headings on white (the app's primary) |
| Deep blue | `#16306A` | Website hero, top bar, footer (the signboard) |
| Sky blue | `#5AA2D6` | Octagon frames, focus rings, thin accents (the emblem outline) |
| Gold | `#F3C744` | Main call to action on blue, with deep-blue text |
| Gold line | `#C9A227` | Gold marks on white (ticker dots, small rules) |
| Paper / tint | `#FFFFFF` / `#F2F6FC` | Page / alternate sections |
| Ink / muted | `#1E2433` / `#5F6880` | Text |

Type: **Lora** (600/700) for headings in the app and the website, with **Noto Serif Devanagari / Gujarati** for
Hindi and Gujarati headings. **Poppins** for text, with Noto Sans Devanagari / Gujarati.
Radius: 10 / 14 / 18 px (small / buttons and cards / large panels), the same in both products.

## The one distinctive element

The **octagon from the emblem** frames the school photo in the hero, and appears small on icon chips and the
admissions step numbers. Behind the hero, faint ruled lines echo the notebook in the logo. Everything else stays
quiet: no gradients, no decorative blobs, one gold button per screen.

## Contrast (WCAG 2.1)

- White on deep blue `#16306A`: 12.6:1. White on brand blue `#234E9A`: 8.0:1.
- Deep blue text on gold `#F3C744`, and the gold motto on deep blue: 7.8:1.
- Muted `#5F6880` on white: 5.6:1.
- Gold line `#C9A227` (2.4:1) and sky blue `#5AA2D6` (2.8:1) on white are for decoration only (dots, frames,
  rules), never for text.

## Still needed from the school

- Real photos of the building, classrooms and events (the illustration is a placeholder).
- The exact class split per section (the preview shows Std 1–4 primary and Std 5–10 secondary as a guess).
- Native-speaker review of the Hindi and Gujarati text (I18N-07).

## Switching later

The website reads its colours and fonts from CSS variables (`[data-site-theme]` in `src/app/globals.css`).
If the school prefers A, B or C, changing the attribute switches the whole site; nothing else changes.
