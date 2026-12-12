# UI theme (D-026)

**Proposal (not yet chosen; Ayush decides): one brand for both products, "School Blue".** It is Option A (Classic Trust) rebuilt on the
school's own colours: the royal blue of the signboard, the sky blue of the emblem's octagon and the gold of
the crayon in the logo. The app keeps the design that was shown to the school (§5 of the brief); the website
uses the same blues and gold, with a serif for headings.

Preview: open `docs/design/website-themes.html` from the repo (`?theme=rec|a|b|c`, `&lang=hi|gu`).
Screenshots: `docs/design/shots/` (`comparison-board.png` has all four side by side).

## Why School Blue

| | School Blue (suggested) | A Classic Trust | B Bright & Friendly | C Modern Minimal |
| --- | --- | --- | --- | --- |
| Matches the logo and signboard | Yes: same blues, gold accent | Partly: darker navy, cream | No: green fights the blue emblem | No: maroon fights the blue emblem |
| Same brand as the parent app | Yes: same primary `#234E9A` | Close | No | No |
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

Type: **Lora** (600/700) for website headings, with **Noto Serif Devanagari / Gujarati** for Hindi and
Gujarati headings. **Poppins** for body and all app text, with Noto Sans Devanagari / Gujarati (as in the app).
Radius: 10 / 14 / 18 px (small / buttons / cards). App radii stay 14 / 16 px.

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
