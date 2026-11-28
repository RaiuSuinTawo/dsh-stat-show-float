# dsh-stat-show-float

Floating token-usage card for the DeepSeek Harness (DSH) Web UI. It replaces the per-turn usage row and the composer statistics line with one draggable card that shows exact token counts and CNY cost **at each request's settlement instant**, plus a `ctx.statShowFloat` service other client plugins can read.

English | [中文](README.md)

## What you get

**brief** (always visible, four readings)

| Reading | Meaning |
| --- | --- |
| Context usage | current session `projectedTokens ?? pressureTokens` ÷ `contextWindow` |
| Output speed | this turn's decode speed, including overlapping subagent child sessions; estimated every 800 ms while streaming |
| Total tokens | main session + all subagent child sessions |
| Cost | main session + all subagent child sessions, in CNY |

**detail** (collapsed by default)

- This turn: cost, elapsed time, speed, cache hit rate, per-model token breakdown (input / cache read / cache write / output / reasoning).
- Session totals: turns, steps, average tokens per turn, total time (model + tools), cache hit rate, token total including subagents, per-model cost and tokens, context composition (system / tools / conversation).

The card is draggable, resizable from all four corners, collapses into a pill, and remembers position and size in `localStorage`. The context ring is green below 35 %, yellow from 35 % to 70 %, red above 70 %.

## Install

From npm (recommended):

```powershell
dsh plugin --profile web add npm:dsh-stat-show-float
```

From GitHub:

```powershell
dsh plugin --profile web add github:RaiuSuinTawo/dsh-stat-show-float
```

Local development:

```powershell
dsh plugin --profile web add link:<absolute-path-to-repo>
```

Reload the page afterwards; press `Ctrl+Shift+R` if the browser still serves the old client bundle. The host half registers a session projection (wire version 2) — if the card's **Settings → Diagnostics** reports an outdated host projection, restart Harness once.

## Pricing

Built-in DeepSeek 2026-10 CNY **peak** prices per million tokens:

| Model | Cache hit | Cache miss | Output |
| --- | --- | --- | --- |
| `deepseek-flash` | 0.04 | 2 | 8 |
| `deepseek-v4-pro` | 0.30 | 9 | 27 |

Off-peak = peak × `offPeakFactor` (default 0.5). Peak hours are Monday–Friday 09:00–12:00 and 14:00–18:00 Beijing time, excluding the built-in 2026 public holidays; from 2027 the table only distinguishes weekends, so extend the holiday table in `lib/fold.js`.

### Custom unit prices

`$DSH_HOME/stat-show-float/prices.json` (default `~/.dsh/stat-show-float/prices.json`):

```json
{
  "version": 1,
  "offPeakFactor": 0.5,
  "models": {
    "my-model": { "cacheHit": 1, "cacheMiss": 2, "output": 3 }
  }
}
```

Prices are peak prices without a `provider/` prefix. The card's **Settings → Unit prices** can edit and save the table, and **Reset** clears it.

## Effects

Built in: orbit light (default), subtle flow, breathing glow, scanline, aurora, prism, neon, sweep, no animation. The selected effect only runs while a turn is in progress. Users can add their own under `$DSH_HOME/stat-show-float/effects/` with a `manifest.json` plus `css`/`js` pairs; a script registers `window.__DSH_USAGE_FLOAT_EFFECTS__[id] = { mount(layer, api) { ... } }`.

## `ctx.statShowFloat` service

Client plugins that `inject: ['statShowFloat']` get `session()`, `latest()`, `turn(n)`, `prices()`, `subscribe(fn)` and `setEffect(id)`. Snapshots contain `{ version, inProgress, displayTurn, turns, session, prices, effects, effect, warnings }`; each turn carries `startTime`, `endTime`, `durationMs`, `decodeMs`, `decodeTokens`, `speed`, `buckets[]`, `models[]`, token fields, `cost`, `costKnown` and `cacheHit`.

## What gets hidden

- `[data-composer-dock]` (the composer statistics row and context ring)
- the `aria-haspopup="dialog"` usage button inside `[data-turn-tail]`
- the `dsh-claude-style` theme's `.dsh-claude-inline-stats`, `.dsh-claude-footer-line`, `.dsh-claude-context-meter` and `[data-dsh-claude-context-meter]`

After mounting, the plugin probes whether those targets are still visible and reports the remaining selectors under **Settings → Diagnostics** instead of changing global settings. CSS depends on host/theme DOM markers, so a host or theme upgrade may require new selectors.

## Known limits

- The holiday table only covers 2026.
- A failed attempt with neither `request/header` nor `assistant/message` cannot be attributed to a model; its tokens still count but cost shows `—`.
- Output speed is measured from first token to settlement; settlements without a first token show `—`.
- Subagent aggregation only covers child sessions present in `subagentCatalog` and found locally; external subagents without a local session cannot be counted.
- Streaming estimates only count visible reasoning/text characters, not tool arguments, hidden blocks or input cost; numbers are corrected once at settlement.
- Card position, size, collapsed state and the selected effect live in browser `localStorage`; custom prices and effect files live on the host.

## Development checks

```powershell
node test/fold.test.mjs   # folding, peak clock, per-turn decode duration
node test/host.test.mjs   # projection wire, price route, effects route
```

`node --test` may fail in a confined sandbox because of spawn EPERM; running the files directly executes them in-process.

## License

[MIT](LICENSE)
