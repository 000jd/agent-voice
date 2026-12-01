# agent-voice Studio — Pressroom

Status: **implemented visual system** for the Studio. The supplied reading-app
references informed the palette and material language only; no layout, artwork,
icons or copy from them is reused.

## Identity

A warm paper pressroom: cream stock, black keylines, one yellow highlight for
finding things, one signal orange for committing an action, and an ink-black
transport. It should feel like a working print/audio desk, not a landing page.

## Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--canvas` | `#EEE8DB` | `#171410` | page |
| `--panel` | `#FAF4E7` | `#1E1A13` | rail, top bar, inspector |
| `--surface` | `#FFFCF4` | `#252016` | cards, inputs, rows |
| `--surface-hover` | `#F1E6D2` | `#2E281C` | hover/selected |
| `--rule` | `#D8CCB7` | `#3D3528` | quiet internal rule |
| `--rule-strong` | `#1D1A15` | `#8D7A5B` | frames and control outlines |
| `--text` | `#1A1814` | `#F5EDDC` | body/headings |
| `--text-secondary` | `#594F42` | `#C5B79F` | descriptions |
| `--text-muted` | `#6B6051` | `#A3957F` | labels |
| `--signal` | `#EF6538` | `#FF7A4D` | primary action |
| `--signal-strong` | `#D44D20` | `#EF6334` | primary hover |
| `--on-signal` | `#1A120C` | `#1A120C` | text on orange |
| `--highlight` | `#F4D54B` | `#E8C94A` | search, active nav, covers |
| `--highlight-soft` | `#F8E9A6` | `#372E19` | selection/hover |
| `--on-highlight` | `#1A1814` | `#1A1814` | text on yellow |
| `--player` | `#181510` | `#0F0D0A` | transport |
| `--player-ink` | `#F7EEDB` | `#F5EDDC` | transport text |
| `--player-muted` | `#B9AB93` | `#AA9D87` | transport metadata |
| `--success` | `#2F6B46` | `#8CB89A` | ok |
| `--danger` | `#B3261E` | `#E58B77` | error/stop |
| `--warning` | `#8A5A00` | `#E0A94A` | warnings |

Light is the default. Dark is a full night-press token swap with the same geometry;
the player stays ink-dark in both.

## Type

- Inter Variable, self-hosted through `@fontsource-variable/inter`.
- System monospace for metrics, timestamps, durations, seeds and counts.
- Body text is 14/20. The top bar title is 22px, page headings are 23–33px and
  section headings are 15–17px.
- Weights 400/550/600. Numbers use `font-variant-numeric: tabular-nums`.
- Labels are sentence case; no decorative all-caps eyebrows.

## Geometry

- Use the 4/8px spacing grid, a 4px control radius, a 6px panel radius and 1px keylines.
- 224px expanded / 64px collapsed rail; 64px top bar; dark transport inside the
  content column.
- Cards use quiet borders. The editors use strong keylines. The command bar and
  active navigation have a single 2px hard offset shadow.
- Yellow is the find/select signal; orange is action. They are not decorative
  gradients. No glass, glow, neon or stock imagery.

## Components

- Primary button: orange, black keyline, black label, orange-strong hover.
- Secondary: paper surface + black keyline; ghost: transparent with a yellow-tint
  hover. Pressing a shadowed control moves it one pixel into its shadow.
- Search: the command button is a yellow, black-framed bar with a hard offset shadow.
- Inputs, selects and textareas use a paper surface, a strong keyline and a 4px radius.
  Focus uses the orange ring.
- Segmented filters use a framed paper tray with yellow and black on the active segment.
- Voice cards form a grid with one preset card per speaker and engine.
- Monograms: deterministic yellow/orange/sage/peach cover tiles with black initials,
  never gradient blobs or stock faces.
- Player: ink-black surface, orange transport control, cream title, muted mono
  metadata and a real waveform.
- Empty states: one sentence, one action, no illustration; they teach the next step.
- Dialogs: focus trap, Esc, restore focus, sticky footer, full-height on mobile.

## Interaction

- Hover, focus-visible, active, disabled and loading on every control.
- Minimum 24px hit target; 44px on touch. Trim handles keep numeric alternatives.
- Toasts are `role="status"`; errors stay inline next to the failing control.
- `prefers-reduced-motion` removes non-essential motion.
- Speak and Transcribe use three columns on wide screens and a pane switcher at
  narrower widths. The script and transcript stay in the center workspace, with
  upload and recording available from the transcript pane.
- No marketing copy inside the tool.

## Anti-slop checklist

No purple/pink/cyan gradients, neon shadows, blurred glass, pulsing orbs, emoji
labels, fake KPIs, fake sparklines, invented metadata or fabricated waveform bars.
No external images, stock avatars, book covers or CDN requests.

## Accessibility

WCAG AA: 4.5:1 text, 3:1 UI/focus, visible 2px focus ring, 24px targets, reflow at
320px. Axe must report zero serious/critical violations on every screen/state. The
active yellow/orange states use `--on-highlight` / `--on-signal` black text by
design, not low-contrast ink.
