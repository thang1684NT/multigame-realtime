# Skin effects

The client's cosmetics feature owns presentation. Game rules and socket payloads never contain effect code. Each viewer uses their own inventory; the same local player frame decorates both cards, while opponents keep their own appearance.

## Modules

- `features/cosmetics/runtime/registry.ts`: resolves equipped item settings with classic fallbacks.
- `runtime/useChessEffects.ts`: tracks new moves and decisive endings, expires transient events, skips historical events on initial mount, and cleans up timers.
- `runtime/ChessEffects.tsx`: shared rendering entry points and persistent check announcements.
- `themes/sakura/`: Sakura particles, seals, finisher, CSS, and sound synthesis.
- `packages/contracts/skin-effects.js`: supported choices shared with admin. Backend schemas accept only bundled effect identifiers.

Sakura uses Motion for entrances, exits and the captured piece dissolve, plus CSS for finite particle bursts. No Canvas is needed for the current bounded particle counts. Reduced motion disables particle flights and large transforms. All effect layers ignore pointer input.

## Configuration

Admin → Skin & cửa hàng → edit a **Hiệu ứng ăn quân** item:

| Setting | Values |
| --- | --- |
| captureEffect | classic, sakura-blossom |
| finisherEffect | classic, sakura-moonfall |
| announcementStyle | classic, sakura-scroll |
| announcementMs | 2000–3000; default 2800 |
| effectIntensity | 0.5–1.5; default 1 |

Existing Sakura preset items inherit the new effects without overwriting admin edits. Explicit `classic` selections override these defaults. The capture item includes the finisher; no extra purchase category is required. Board items can also choose an announcement style/duration; capture item settings take priority.

Check remains displayed above the board until check is resolved or the match ends. Capture messages use the configured 2–3 second duration. Sakura finishers last 3 seconds; the result panel appears afterward. Checkmate, resignation, time expiry and other endings have distinct wording; draws do not trigger a kill effect. En passant effects originate at the captured pawn's actual square. New matches reset event state.

The store and admin use the same SkinPreview and effects as real games. Preview buttons cover captures, finishers, persistent check, moves and sound. Preview is deliberately allowed before purchase. Live games resolve only the viewer's equipped loadout.

Media remains on Cloudinary with relative asset paths stored in the database. The admin can upload images and select supported effects; arbitrary JavaScript, HTML, external effect modules and scripts are not accepted.

## Extending

Add a theme module, register a stable identifier, add the shared admin choice and server enum, and implement preview/behavior tests. Keep new effects scoped to the theme and use game events strictly as input.

Motion references: https://motion.dev/docs/react and https://motion.dev/docs/react-use-reduced-motion.
