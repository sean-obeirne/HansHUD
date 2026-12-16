# HansHUD

An Old School RuneScape HUD for Even Realities G2 glasses. It shows your stats and this week's gains, the skills closest to their next level, your Slayer task, and GE prices with history. OSRS only. The default account is **SudoNymph** (change it in settings).

Built as an **Even Hub Plugin** (Vite + TypeScript, `@evenrealities/even_hub_sdk` 0.0.16, the latest on npm as of Dec 2026). It's based on MyBoard's bridge startup, lifecycle handling, flicker-free display wrapper and pretext layout.

## Pages

Swipe to change pages. Tap runs the page's action. Double tap exits through the system dialog. This is SudoNymph's live Overview, rendered on 2026-12-15:

```
SudoNymph                                         ●○○○
Total          2,331      Combat                   126
Today       +380K xp      Week               +2.59M xp
EHP              791      EHB                      183
Magic          +664K      Kraken                  +335
Strength       +591K      Duke Sucellus            +97
Hitpoints      +568K      Zilyana                  +53
Updated just now
```

| Page (default order) | Shows | Tap | Long press |
|---|---|---|---|
| Overview | RSN, total level, combat, XP today and this week, EHP/EHB, this week's top 3 skills by XP and top 3 bosses by KC (WOM), data age (`(old)` after 6 h, `via WOM` when it comes from Wise Old Man) | refresh | |
| Next level | Up to 8 skills, highest % progress first: XP left and a `●●●●●●●○○○` bar. The header shows the data age: hiscores only change when you **log out**, so the % won't move while you're logged in | refresh | |
| Slayer task | The task, your kill location for it (set on the phone), and kills left | −1 kill | undo |
| GE watchlist | Up to 5 items: price (K/M/B) and ▲/▼ % against the 24h average | cycles list → item 1 history → item 2 → … → list | |
| ↳ item card | Price now, 1 week, 1 month and 6 months ago, each with % change | | |

**Setup:** everything is set on the phone, in the plugin's own page inside the Even app. That includes the RSN (default SudoNymph), account type (Auto uses WOM's account type), virtual levels, proxy URL, which pages are on and their order, watchlist search (which shows price history), the Slayer task, and **your kill location for every task**. Settings are stored in bridge storage.

**Slayer locations:** the settings page lists every task Duradel/Kuradal (43) and Mortimer (29) can assign, most frequent first with each task's chance (OSRS Wiki task weights, in [src/data/slayer.ts](src/data/slayer.ts)). Type your kill location next to each one. When you get a task, pick it under **Slayer task** and enter the amount; the glasses then show your location for it.

## Design

```
src/
  main.ts                  entry: Even bridge → boot(); plain browser → preview mode
  app.ts                   bridge events → controller, lifecycle, demo seed (dev only)
  hud/controller.ts        scheduler, page state, input actions (unit-tested)
  hud/compose.ts           pixel tab stops with firmware font metrics, header + page dots
  hud/display.ts           serialized, flicker-free textContainerUpgrade; skips unchanged text
  pages/*.ts               pure: data → rows of text
  osrs/*.ts                XP table (1–126), combat formula, K/M/B, %, durations, names
  providers/*.ts           hiscores, WOM, prices, Slayer task; cache.ts = TTL + backoff + storage
  settings/*.ts            settings model, shared store, phone UI
  data/slayer.ts           your Slayer locations
server/                    proxy (hiscores + slim prices), systemd unit
```

- **One container:** a full-screen text container holds the header plus up to 8 rows. It's also the required input target. Updates are in place, and text that hasn't changed is never re-sent.
- **Alignment:** the font is proportional, top-left aligned only, at one size. `hud/compose.ts` places cells at pixel tab stops by inserting spaces, using `@evenrealities/pretext` widths. A cell that would run into the next one is truncated, and no line is ever wider than 568 px (it would wrap). Tests check every page's width.
- **Glyphs:** only ● ○ ▲ ▼ and plain text are used. All four render in the simulator.
- **No fake data:** missing pieces are left out (no EHP row without WOM, no % without 24h volume, `--` for a day with no trades). Old data is labelled with its age. Everything is cached in bridge storage, so a cold start renders immediately.
- **Lifecycle:** FOREGROUND_EXIT stops all timers and aborts in-flight requests. FOREGROUND_ENTER and `visibilitychange` redraw first, then fetch whatever is due. While open, there's one tick per minute, aligned to the minute.

### Data and refresh budget

| Data | Source | While open | Errors |
|---|---|---|---|
| Stats | proxy → Jagex hiscores (direct as a fallback), else WOM's latest snapshot. The fresher of the two is shown. | 10 min (a tap can re-check after 2 min) | backoff 5 → 40 min |
| WOM update | `POST /players/NAME`, which makes WOM pull fresh hiscores and starts tracking new players | at most once an hour (persisted) | ignored |
| WOM gains / player | `gained?period=day|week`, `players/NAME` | 10 min, and straight after a WOM update | backoff 5 → 40 min |
| Prices | proxy `/prices` (live mid price + 24h average), else Wiki `/latest?id=` per item (no %) | 5 min, only while the GE page is shown | backoff 2 → 20 min |
| History | proxy `/history`, else Wiki `/timeseries?timestep=24h` | 6 h, only while an item card is open | backoff |
| Item list | proxy `/mapping` (slim), else Wiki `/mapping` | 24 h, loaded only when you search | |

Requests from the WebView send `X-User-Agent: HansHUD/0.1 (Even G2 HUD)`. Browsers don't allow pages to set `User-Agent`, and both WOM and the Wiki allow `X-User-Agent` in CORS preflight. The proxy sends a real `User-Agent`.

### Proxy (`server/`)

Jagex hiscores send no CORS headers, and the Wiki's full price files are about 350 KB each. The proxy fixes both:

- `GET /hiscores?player=&type=main|ironman|hardcore|ultimate`: passes Jagex's JSON through, cached 2 min.
- `GET /prices?ids=1,2`: `{id: {price, avg24h}}`. `/latest` is cached 60 s and `/24h` for 60 min on the server.
- `GET /history?id=`: `{now, d7, d30, d182}`, cached 6 h.
- `GET /mapping`: `[{id, name}]`, cached 24 h.
- `GET /health`.

It runs on localhost:8788 and has no dependencies. It reuses the app's parsers and is tested in `test/proxy.test.ts`. Inputs are validated (RSN pattern, at most 5 ids).

```bash
systemctl --user status hanshud-proxy        # installed + enabled, lingering is on
journalctl --user -u hanshud-proxy -f
systemctl --user restart hanshud-proxy       # after changing server/ or src/providers
tailscale serve --https=14443 off              # to unpublish
```

It's exposed to the tailnet only: `tailscale serve --bg --https=14443 http://127.0.0.1:8788` → `https://obelisk.tail94e4d1.ts.net:14443` (the default proxy URL in settings). **Off the tailnet**, the HUD still works: stats come from WOM (labelled `via WOM`, up to an hour behind), prices are fetched directly with no 24h %, and search downloads the full Wiki item list.

## Run

```bash
npm install
npm run dev          # Vite on :5173 (LAN-exposed). Use `npx vite --port 5174` if MyBoard is running.
npm run simulate     # official simulator (Fedora: needs webkit2gtk4.1)
npm run typecheck
npm test             # node:test, 34 tests with real API fixtures
npm run proxy        # proxy in the foreground (the systemd service already runs it)
npm run pack         # → hanshud.ehpk
```

- **Demo data:** open `http://localhost:5173/?demo=1` (dev only) to reseed demo data on every launch: RSN SudoNymph, 5 GE items and a Slayer task. For the simulator: `npx evenhub-simulator 'http://localhost:5173/?demo=1'`.
- **Plain browser preview:** in a plain browser (no Even bridge), the page shows a text preview of the glasses screen above the settings. Arrows = swipe, space = tap, L = long press.
- **Simulator automation:** `--automation-port 9898`, then `POST /api/input {"action":"down"|"up"|"click"|"long_press"}` and `GET /api/screenshot/glasses`.
- **Simulator input:** the mouse wheel and clicks over the simulator window are real swipes and taps, and a double click opens the exit dialog.

## Put it on your glasses

**Dev sideload (hot reload):**
1. Run `npm run dev` with your phone and computer on the same network.
2. Run `npm run qr`.
3. In the Even app, open Even Hub → profile → Developer hub, scan the code and launch.

Over Tailscale: `npm run dev:ts`, then `npx evenhub qr --url https://obelisk.tail94e4d1.ts.net:13443/`. That URL is the existing `tailscale serve` on 13443 → :5173, shared with MyBoard, so stop MyBoard's dev server first.

**Installed build (launches from the glasses menu without the dev server):**
1. Run `npx evenhub login` once.
2. Optionally, change `package_id` in `app.json` (`com.hanshud.osrshud`).
3. Run `npm run pack`, then `npx evenhub create hanshud.ehpk --name HansHUD --tagline "OSRS HUD"`.
4. Install it as a Private build. To launch it from the glasses menu, run `npx evenhub promote 0.1.0 --to beta` and add yourself as a tester.
5. For later builds, bump `version` in `app.json` and `package.json`, then run `npx evenhub upload hanshud.ehpk -m "..."`.

## Verified vs. needs hardware testing

| Item | Status |
|---|---|
| XP table, virtual levels, 200M cap, combat formula, K/M/B, %, durations | ✅ unit tests |
| Parsing real Jagex, WOM and Wiki responses (fixtures from 2026-12-15) | ✅ unit tests |
| Every page fits 568 px and ≤ 9 lines (pretext metrics) | ✅ unit tests |
| Cache TTL, backoff, scope change on a new RSN, persistence | ✅ unit tests |
| Paging, Slayer −1/undo, saved page, no network without an RSN | ✅ controller test |
| Proxy routes, validation, caching, 404 passthrough | ✅ unit tests and live curl through `tailscale serve` |
| Multi-line text container, ● ○ ▲ ▼ glyphs, column alignment | ✅ simulator screenshots |
| Swipe down/up → SCROLL_BOTTOM/SCROLL_TOP, one event per swipe, on a text container whose content doesn't overflow | ✅ simulator (`/api/input`) |
| Overview with live data via the proxy, GE prices, settings page rendering | ✅ simulator |
| Swipes on the **real touchpad and ring** fire SCROLL events (not just internal scrolling) | ❓ hardware. If not, change `app.ts` so tap = next page and long press = refresh. |
| A double tap doesn't also deliver a single tap first (on the Slayer page it would count a kill before the exit dialog; long press undoes it) | ❓ hardware |
| Long press arrives as `LONG_PRESS_EVENT` on the text container | ❓ hardware (simulator: sent, not visibly verified) |
| Does the Even app WebView enforce CORS? (if not, hiscores work directly even off the tailnet) | ❓ hardware |
| Phone reaches `obelisk…:14443` with Tailscale on (iOS needs HTTPS: done via `tailscale serve`) | ❓ phone |
| Bridge storage handles the ~140 KB slim item list | ❓ phone (search still works without the cache) |
| Phone locked or app in background: does it freeze, and does it recover on unlock? | ❓ hardware. It redraws and refetches on `visibilitychange` and FOREGROUND_ENTER. |
| Settings page usability on a phone-sized screen | ❓ phone |
