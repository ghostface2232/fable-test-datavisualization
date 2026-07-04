# The Ledger of a Warming World

An NYT-interactive-style scrollytelling report on climate data: a narrow
serif text column drives a pinned chart that transforms step by step as you
scroll — drawn directly with D3, on a warm-gray newspaper palette with a
single vermilion reserved for data emphasis, and every number set in tabular
monospace.

## Run it

No build step. Serve the folder and open `index.html`:

```sh
npx serve .          # or: python3 -m http.server
```

(It also works opened straight from disk — D3 is vendored locally.)

## What's inside

| File | Purpose |
|---|---|
| `index.html` | Article structure: masthead, three scrolly sections, full-bleed pull quotes, data tables |
| `styles.css` | Newspaper design system: palette, typography, custom easing tokens, scrolly + nav layout |
| `data.js` | Embedded datasets (GISTEMP anomalies, Mauna Loa CO₂, NSIDC September sea ice) |
| `app.js` | Three D3 chart modules with step-driven transitions, scroll driver, crosshair tooltips, nav, parallax |
| `vendor/d3.v7.min.js` | D3 7.9.0, vendored |

## Design notes

- **Scroll steps** are driven by an `IntersectionObserver`; each step calls
  `setStep()` on its chart, and the chart *morphs* — line → annual columns →
  decade staircase; Keeling curve → growth-rate bars → CO₂-vs-temperature
  scatter; extent line → deviation-from-average bars. Only data transitions
  are animated, on a custom cubic-bezier ease (taut in, plush out) with a
  slight `backOut` overshoot on the scatter dots and left-to-right stagger
  on bar sweeps.
- **Interaction:** crosshair + tooltip on every chart state (pointer and
  arrow-key accessible), values-first tooltips, full data tables as the
  no-hover twin.
- **Imagery** (hero and pull-quote bands) is AI-generated illustration
  (Higgsfield Soul), hot-linked from its CDN; if an image can't load, the
  band gracefully reverts to the plain paper pull quote — the page is fully
  functional offline.
- `prefers-reduced-motion` disables all animation, parallax included.

Data sources: NASA GISS (GISTEMP v4), NOAA GML / Scripps (Mauna Loa),
NSIDC Sea Ice Index. Values transcribed for this demonstration.
