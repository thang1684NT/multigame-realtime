# UNO (MỘT!)

Server-authoritative engine for 2-6 players, displayed as **MỘT!** in the UI
(internal game key `UNO`). Rules: standard 108-card deck, match color/value,
no +2/+4 stacking, the drawn card may be played immediately, UNO call window
5s with a two-card penalty, 30s turn timer. Full rules, ranks and skins are
documented in `docs/UNO.md`.

Bot play (`uno.bot.ts`) is adapted from `BasicStrategy` in
`imjasonh/uno` @ `0111223d109ea80f829b92b6f10126552f01f86b` (Apache-2.0);
see the header of that file.
