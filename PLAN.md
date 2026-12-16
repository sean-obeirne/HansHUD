# HansHUD: plan

OSRS HUD Even Hub Plugin for G2. Vite + TypeScript, `@evenrealities/even_hub_sdk` **0.0.16** (latest on npm as of 2026-12-15, same as MyBoard), `@evenrealities/pretext` 0.1.4, evenhub-cli 0.3.1, simulator 0.9.5.

## Findings (checked before planning)

| Topic | Finding | Consequence |
|---|---|---|
| Scroll/swipe | SDK has `SCROLL_TOP_EVENT` (1), `SCROLL_BOTTOM_EVENT` (2), `LONG_PRESS_EVENT` (9) / `LONG_PRESS_RELEASE_EVENT` (10). | Swipe changes pages, tap refreshes or interacts. The page text never overflows the container, so a swipe should fire a boundary event right away. **Verify in the simulator.** |
| Settings UI | No settings or config API in the SDK. The plugin's WebView *is* the phone-side page (MyBoard's `index.html` shows a status line there). | Build the settings UI as HTML in `index.html`. It's usable only while the plugin is open in the Even app. |
| Launch source | `bridge.onLaunchSource` gives `appMenu` or `glassesMenu`. | Not needed, because the settings page always renders on the phone anyway. |
| Hiscores CORS | `secure.runescape.com` sends **no** `Access-Control-Allow-Origin`. A player that isn't found returns a 404 HTML page. | Proxied through obelisk on the tailnet (decided, see the Proxy section). |
| WOM CORS | `access-control-allow-origin: *`. Rate limit 20 req/min without a key. | Call it directly. |
| WOM `/players/NAME` | Returns `type` (regular/ironman/hardcore/ultimate), `combatLevel`, `ehp`, `ehb`, `updatedAt`, and `latestSnapshot` with **all skills (xp, level, rank) and boss KC**. | Fallback for skills and KC when the proxy is unreachable. Also auto-detects the account type. |
| Wiki prices CORS | `*`. `/latest` is **344 KB**, `/24h` **386 KB**, `/mapping` **873 KB**. | The proxy slims these to the watchlist ids (or `{id,name}` for the mapping). Direct per-item `/latest?id=X` is the fallback. |
| Glyph widths (pretext) | space 5, digits 12, `·` 5, `●` `○` `▲` `▼` `★` `█` 20 px. `◦` and `░` measure 4 px, the same as a missing glyph. | `○` is very likely in the font. Fallback bar: `●` for filled and `·` for empty. **Verify `○` in the simulator first.** |
| Canvas | 576×288, padding 4, so **568 px usable** and about 28 px per line, giving **9 lines max**. | Each page uses a header plus at most 5 content lines. |

## Pages (mockups)

The font is proportional. `hud/compose.ts` places columns at pixel tab stops (pretext metrics, spaces as padding), so the columns below line up on the glasses even though the plain-text widths here are idealised. Every row was measured with pretext at about 566–571 px. Rounding can overshoot by a few px, so the composer tightens gaps until the row is ≤ 568, the same as MyBoard. Header right = page dots (`●` for the current page, `○` for the others), or `2/5` if `○` doesn't render.

Column stops (px): **A** name at 0, **B** value right-aligned at 230 (GE: 400), **C** at 250 or 300, **D** right-aligned at 568.

**1. Overview**
```
YourRSN                                        ●○○○○
Total          2,031      Combat                 118
Today      +1.24M xp      Week              +8.7M xp
EHP            1,204      EHB                    312
Updated 12m ago
```
- `Today` is WOM `gained?period=day`, overall. `Week` comes from the weekly call, which is already fetched for page 5.
- Data age is "Updated Xm/h/d ago", based on the newest successful skills fetch. If it's older than 6 h it reads `Updated 7h ago (old)`.
- No RSN: `Set your RSN on the phone`. Player not found: `YourRSN not on hiscores` (also tried for the configured account type).
- The EHP/EHB row is hidden if WOM fails.

**2. Next level** (the 3 skills with the highest % progress toward their next level, excluding 99s unless virtual levels are on; ties go to fewer XP left)
```
Next level                                     ○●○○○
Slayer 88          41.2K  ●●●●●●●○○○             71%
Agility 71         3,410  ●●●●●●●●●○             93%
Runecraft 77        102K  ●●○○○○○○○○             18%
```
- The label is the *target* level. Progress is (xp − xpAt(L)) / (xpAt(L+1) − xpAt(L)). The bar is 10 glyphs (200 px) and is floored, so it never shows full before the level-up.
- All 99s with virtual levels off: `All skills 99`. With virtual levels on, it goes up to 126, and 200M XP counts as done.

**3. GE watchlist** (up to 5)
```
GE watchlist                                   ○○●○○
Twisted bow                     1.42B          ▲2.1%
Abyssal whip                    1.61M          ▼0.4%
Ranarr weed                     6,812         ▲11.0%
Nature rune                       212          ▼1.8%
Zulrah's scales                   164          ▲0.6%
```
- Price = mid of `high` and `low` from `/latest`, or whichever side exists. Format: < 10,000 exact with a comma, < 1M `123.4K` / `999K`, < 1B `1.61M`, otherwise `1.42B`.
- Change = (price − 24h avg mid) / 24h avg mid. It shows `▲` or `▼`, `0.0%` with no arrow, and is hidden when there's no 24h volume. Names are truncated with pretext (`…` is not used; it's replaced by `...`).
- **Tap cycles detail cards:** list → item 1 → item 2 → … → list. Each card shows the item's price history:
```
Twisted bow                                    ○○●○○
Now                    1.42B
1 week ago             1.39B                   ▲2.1%
1 month ago            1.51B                   ▼6.0%
6 months ago           1.20B                  ▲18.3%
```
  - Source: `/timeseries?timestep=24h&id=X`, which returns 365 daily points (verified, fixture saved). Each past row is the day's average mid price, with the nearest earlier day within 3 days used if that day had no trades. Otherwise it shows `--`.
  - % = how much the current price has moved since that day. The proxy slims this to `{d7, d30, d182}` and the history refreshes every 6 h.
  - The same history shows in the phone search results.
- If prices are older than 30 min, the header shows `GE watchlist  40m old`. Empty list: `Add items on the phone`.

**4. Timers** (soonest first, up to 5)
```
Timers                                         ○○○●○
Herbs                                          READY
Birdhouses                                       23m
Magic tree                                    4h 12m
Palm tree                                    11h 05m
```
- Each timer is stored as `{label, endsAt}`. Remaining time shows as `59m`, `4h 12m`, `2d 3h`, or `READY` once it's ≤ 0.
- On this page the tick aligns to minute boundaries (as in MyBoard). Other pages don't tick.
- Empty: `No timers. Add them on the phone`.

**4b. Reset row:** the Timers page always ends with `Daily reset    5h 12m`, counting down to 00:00 UTC. It shows even when there are no timers, so the empty state is just that row.

**5. Weekly gains** (top 3 skills by XP, top 3 bosses by KC)
```
This week  +8.7M xp                            ○○○○●
Slayer          +1.20M      Zulrah               +84
Agility          +450K      Vorkath              +31
Herblore         +310K      CoX                   +6
```
- Data from WOM `gained?period=week`. Boss names use a short-name table (CoX, ToB, ToA, Nightmare, and others) so they fit about 160 px.
- If there are no boss gains, the right column is left empty. If there are no gains at all, the page shows `No gains this week`.

**6. Tally** (one page per tally, so swiping moves between them. Created on the phone, for example "Zulrah kills" or "Pets")
```
Tally: Zulrah kills                            ○○○○○●
Count                                             37
Today                                             12
Session                              12 in 1h 15m
Last                                          4m ago
```
- Tap = **+1**, with no rate limit. The header flashes `+1` so the tap is confirmed. Long press = **undo the last tap** (−1, down to the previous value).
- A session ends after 30 min with no taps. `Session` shows the count and the time since the session's first tap. The Session and Last rows are hidden until there is a tap.
- Stored as `{id, name, count, taps: epoch ms[] (last 500)}` in `rb.tallies.v1`. It's written on every tap through a serialized queue, so a suspend can't lose more than the tap in flight.
- Phone: create, rename, set the count, reset, delete, and choose whether each tally shows as a page.
- With more than 8 pages, the header switches from dots to `6/9`.
- **Hardware risk:** if the firmware sends a tap before it recognises a double tap, a fast double tap could count +1 *and* open the exit dialog. Check in the simulator and on the glasses. The mitigation is to delay a tally +1 by the double-tap window.

**7. Goal pace** (up to 4 goals set on the phone: skill + target level or XP, or total level)
```
Goal pace (7d)                                 ○○○○○●
Slayer 99            2.10M      91K/d          ~23d
Agility 80            612K      40K/d          ~15d
Total 2100              69       2/d           ~5w
Herblore 90           1.40M        --            --
```
- Pace = the gain over the window ÷ the window length in days. The window is the actual WOM `startsAt` to `endsAt`, not a nominal 7 days.
- ETA = left ÷ pace. It shows as `~9h`, `~23d` under 14 days, `~5w`, or `>1y`. No gain in the window shows `--`, never an invented rate. A goal that's already reached shows `DONE`.
- Window setting: 7d (the default, reusing the weekly call) or 30d (adds a `period=month` call, same TTL).
- Total level goals use levels per day, from WOM's overall `level.gained`.

**8. Slayer task** (you set the task on the phone by picking the monster and entering the amount; the APIs can't see your task)
```
Slayer: Gargoyles                              ○○○○○○●
Slayer Tower roof, Morytania
Canifis tele, or fairy ring CKS
143 left                                    of 180
```
- Location text comes from the hardcoded `src/data/slayer.ts`: `{ [task]: { where: string; travel?: string; notes?: string } }`. I'll pre-fill the task names and leave `where` empty for you to fill in. Long text is truncated with pretext so it never wraps. An entry with nothing filled in shows only the count.
- Tap = **−1 kill** (no rate limit, header flashes `-1`). Long press = undo. At 0 the page reads `Task complete`.
- Stored as `{task, total, left, taps[]}` in `rb.slayer.v1` and written on every tap, the same as tallies. The same double-tap risk applies.

## Data and refresh policy

| Provider | Source | TTL while open | Backoff on error | Cache key |
|---|---|---|---|---|
| hiscores | proxy → WOM `latestSnapshot` | 10 min | 5 → 10 → 20 → 40 min (max) | `rb.hiscores.v1` |
| wom-update | `POST /v2/players/NAME` | ≤ 1 per hour (timestamp persisted) | silent | `rb.wom.lastUpdate` |
| wom-gained | `GET …/gained?period=day` and `week` | 10 min, right after a WOM update | same | `rb.wom.gained.v1` |
| wom-player | `GET /v2/players/NAME` (EHP/EHB, type, snapshot) | 10 min | same | `rb.wom.player.v1` |
| prices-latest | proxy `/prices?ids=`, fallback direct `/latest?id=…` per item | 5 min, only while the GE page is visible (or on first view) | same | `rb.prices.v1` |
| prices-history | proxy `/history?id=` (slim), fallback direct `/timeseries` | 6 h | same | `rb.history.v1` |
| prices-24h | included in proxy `/prices` (the server caches `/24h` for 60 min); with no proxy, the % change is hidden | 60 min | same | `rb.prices24h.v1` |
| mapping | proxy `/mapping` (slim `{id,name}`), fallback direct `/mapping` | 24 h, loaded only by the settings search | | `rb.mapping.v1` |

- All requests send `User-Agent: HansHUD/0.1 (Even G2 HUD)`, plus `X-User-Agent`, because a browser WebView may refuse to override `User-Agent`. All requests have a 10 s abort deadline.
- On a cold start, every page renders from cache right away. FOREGROUND_ENTER and `visibilitychange` trigger a redraw first, then refresh whatever is past its TTL. FOREGROUND_EXIT clears all timers and aborts in-flight requests.
- Tap refreshes are limited to one per 60 s. Providers ignore requests made inside their TTL, except that a tap bypasses the TTL (but never WOM's hourly POST or the hiscores 10 min floor).
- No fake data. A segment with no data is left out. Cached data gets an age label once it passes its stale threshold.

## Input

| Gesture | Action |
|---|---|
| Swipe (SCROLL_BOTTOM / SCROLL_TOP) | Next / previous enabled page (wraps around) |
| Tap | Page action. **Timers:** if the top timer is READY, restart it with its original duration. **Tally:** +1. **Slayer:** −1 kill. **All other pages:** refresh that page's data (rate-limited; the header briefly shows `refreshing`) |
| Long press | **Tally and Slayer pages:** undo the last tap. Elsewhere: unused |
| Double tap | `shutDownPageContainer(1)`, the system exit dialog |

The current page index is saved, so reopening the plugin returns to the same page.

## Settings (HTML in `index.html`, phone side)

- RSN (text). Account type: Main / Ironman / HCIM / UIM, with an **Auto** option that uses WOM's `type`.
- Virtual levels on/off.
- GE watchlist: a search box over the cached mapping (substring match, top 8 results), add/remove, at most 5 items.
- Timers: a list with label, time remaining, a **Restart** button and a **Delete** button. "Add" uses presets plus a custom h:m entry.
  - Presets: Herb 80m · Birdhouse 50m · Seaweed 40m · Allotment 40m · Hops 40m–1h20 · Bush 2h40–3h20 · Oak 3h20 · Willow 4h40 · Maple 5h20 · Yew 6h40 · Magic 8h · Fruit tree 16h · Calquat 21h20 · Celastrus 13h20 · Teak 74h40? · Mahogany 85h20? · Redwood 106h40 · Hespori 32h · Spirit tree 58h40 · Daily (custom).
  - **The numbers marked `?` and the per-type values will be checked against the OSRS Wiki in stage 4.**
- Pages: checkbox for each page plus up/down buttons to reorder.
- Everything is saved as one JSON object, `rb.settings.v1`, in bridge storage. Changes go straight to the HUD: a new RSN clears the player caches and triggers a refresh.

## Architecture

```
src/
  main.ts                   waitForEvenAppBridge → boot (MyBoard pattern)
  app.ts                    scheduler, lifecycle, input routing, settings wiring
  net.ts                    fetchJson with UA, deadline, AbortSignal, HTTP error type
  osrs/xp.ts                XP table 1–126, levelForXp, xpForLevel, progress (pure)
  osrs/combat.ts            combat level formula (pure)
  osrs/format.ts            K/M/B, commas, % change, durations, ages (pure)
  osrs/names.ts             skill order, boss short names
  providers/cache.ts        KeyValueStore + Cached<T> {data, fetchedAt}, TTL + backoff helper
  providers/hiscores.ts     URL per account type, parse JSON → Stats
  providers/wom.ts          update (hourly), gained(day|week), player
  providers/prices.ts       latest(ids), day averages, mapping
  providers/timers.ts       timer model, presets, remaining() (pure + storage)
  providers/tallies.ts      tally model: increment, undo, today/session stats (pure + storage)
  pages/tally.ts            one page per tally
  pages/pace.ts             goal pace and ETA
  pages/slayer.ts           current task, location, countdown
  data/slayer.ts            hardcoded {task → where/travel/notes} (you edit this)
  pages/*.ts                overview, nextLevel, ge, timers, weekly: (data, now) → Row[]
  hud/layout.ts             one 576×288 container (copied)
  hud/compose.ts            tab-stop row composer + header (pretext)
  hud/display.ts            serialized, deduped textContainerUpgrade (copied, setLines)
  settings/model.ts         Settings type, defaults, validation, migrate
  settings/ui.ts            DOM settings page
server/main.ts              HTTP server, localhost:8788, no dependencies (MyBoard pattern)
server/proxy.ts             routes and server-side caches, reusing src/providers parsing
test/*.test.ts              node:test, fixtures in test/fixtures/ (real responses, trimmed)
```

Tests: hiscore parsing (main, not-found, unranked −1 values), WOM gained/player parsing, the XP table (spot values: L2 = 83, L92 = 6,517,253, L99 = 13,034,431, L126 = 188,884,740), level/progress including virtual levels and 200M, the combat formula (3, 126, pure range/mage cases), price formatting at the edges (9,999 / 10,000 / 999,999 / 1M / 1B), % change, timer remaining and READY, tally increment/undo/today/session boundaries, history day lookup (with gaps), pace/ETA (zero gain, done, total level), daily reset countdown, page composition widths ≤ 568 px, and the TTL/backoff scheduling.

Fixtures already captured (2026-12-15): hiscores main (Lynx Titan), ironman 404, WOM player and week gains, prices latest, 24h, and mapping. The large ones will be trimmed to the ids the tests need.

## Stages

1. Scaffold (copy MyBoard config) → `osrs/*` and providers, with tests → typecheck and test.
2. Pages, with tests (width assertions via pretext).
3. HUD and app (lifecycle, input, scheduler) → `npm run simulate`: check the `○` glyph, swipe events, and screenshots of each page.
4. Settings UI and timer presets (wiki-checked) → simulator.
4b. Proxy (`server/`) with tests, systemd unit, `tailscale serve`.
5. README (MyBoard style, with a verified vs. needs-hardware table) and `npm run pack` → `hanshud.ehpk`.

## Proxy (`server/`, on the tailnet)

- `GET /hiscores?player=&type=main|ironman|hardcore|ultimate` → Jagex `index_lite.json`, parsed to a slim `Stats`. Cached per player and type for 2 min. A player that isn't found returns 404 JSON.
- `GET /prices?ids=1,2,3` → `{id: {price, avg24h, fetchedAt}}`. The server caches `/latest` for 60 s and `/24h` for 60 min, so the phone gets a few hundred bytes.
- `GET /mapping` → `[{id,name}]`, cached 24 h on the server.
- `GET /history?id=X` → `{now, d7, d30, d182}` (daily mids), cached 6 h on the server.
- `GET /health`.
- All routes send `Access-Control-Allow-Origin: *`, plus the HansHUD User-Agent upstream. The server accepts only these routes, with a validated RSN (1–12 chars `[A-Za-z0-9 _-]`) and at most 5 integer ids.
- Runs as systemd user service `hanshud-proxy.service` on localhost:8788, exposed with `tailscale serve --bg --https=14443 http://127.0.0.1:8788`.
- The proxy base URL is a setting, defaulting to `https://obelisk.tail94e4d1.ts.net:14443`.
- Off the tailnet: skills and KC come from WOM (the page shows the older update time), prices are fetched direct with no % change, and settings search uses direct `/mapping`.

## Decisions I need from you

- ~~D1~~ Decided: proxy on the tailnet, WOM as the fallback.
- ~~D2~~ Decided: % vs. the `/24h` average, computed server-side.
- ~~D3~~ Decided: swipe changes pages, tap refreshes or acts on the page. If swipes don't arrive on hardware, the fallback is tap = next page and long press = refresh.
- ~~D4~~ Decided: rank by highest % progress.
- Package id: `com.hanshud.osrshud`.
