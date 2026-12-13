# Changelog

All notable changes to TopStack are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
App and server share one version. Until the release night the versions are `0.9.x`
(beta); the release night gets `1.0.0`.

Every pull request adds a line under **Unreleased**. `scripts/release.sh` turns that
section into a release; a short German "Was ist neu" for the app lives in
`app/src/whatsNew.ts`.

## [Unreleased]

## [1.4.1] - 2026-12-13

### Changed

- The MQTT broker is no longer part of the TopStack stack; the home server's
  platform stack (repo `heimserver`) runs one broker for all projects.
  TopStack did not use it yet, so nothing changes in the app (#277)

## [1.4.0] - 2026-12-09

### Added

- Tournament format in the data model and API: Sealed as a second format next
  to Draft, Cube as a Draft variant, a deck-building status between sign-up and
  round 1 with its own state rules, and an optional format for game nights;
  all existing tournaments stay Draft (#261)
- Sealed on the server: start a Sealed with set, boosters (4-8, default 6) and
  deck-building time (default 45 min), "start deck building" for the starter
  with a live update, one push to all players when the timer runs out, and
  round 1 straight from deck building with the usual colour warning; Cube runs
  as a Draft with the cube name (#262)
- Filter by format: leaderboard, player stats and duels take `format`
  (all, draft, sealed; Cube counts as Draft), the app shows "Alle · Draft ·
  Sealed" chips once the group has a Sealed; player stats show Elo per format
  with its match count, while the overall Elo stays unchanged (#263)
- Game nights with a format: pick Draft or Sealed when fixing the date or
  editing the night, dates show "Sealed-Abend", and "Turnier vorbereiten"
  takes the night's format over (changeable there, also to Cube, with boosters
  for Sealed); the legacy import template gets an optional "turnierart" column
  (empty = Draft, Sealed, Cube) (#264)
- Sealed and Cube in the app: pick Draft, Cube or Sealed when starting a
  tournament (boosters 4-8 and 30/45/60 min deck building for Sealed, cube
  name instead of set), Sealed without seating and table graphic, a gold
  "Deckbau starten" for the starter, a large countdown for everyone that
  vibrates at 0, also in the table mode; titles like "DSK-Sealed" and
  "Cube: Name" on the tournament, start page card, share image and spectator
  view; the start page tile is now "Turnier starten" (#265)

## [1.4.0-rc.1] - 2026-12-09

Release candidate on beta; its changes are listed under 1.4.0.

## [1.3.3] - 2026-12-09

### Fixed

- Overlapping text with long names or descenders: the winner's name in the
  ceremony no longer runs into "gewinnt das Turnier" (e.g. "Peggy"), the
  greeting on the start page keeps its two lines apart, and the initials in
  the stack of attendees on Termine stay readable (#258)

## [1.3.2] - 2026-12-08

### Changed

- New start page (design draft 3 "Mischung"): a greeting, a season card with
  rank, points, Elo and the Elo trend (tap to open the leaderboard), the next
  game night or, if none is planned, the last result and a "Umfrage" button,
  and the actions at the bottom: draw draft seats, start a draft tournament and
  "Freies Match" in gold. Profile moved to the tab bar only (#255)

## [1.3.1] - 2026-12-04

### Added

- Duplicate guest votes in a poll: the creator and admins can delete a guest's
  vote in the grid; a guest who signs in on the same device has the guest vote
  moved into their account; the guest page asks members to sign in at the top
  and asks "Bist du …?" when the name looks like a member's (#252)

### Fixed

- The W20 label no longer sticks out of the die at the start roll: the die is
  a bit larger and the number a bit smaller, centred in the inner triangle (#253)

## [1.3.0] - 2026-12-04

### Changed

- New look "Spielbrett" (design variant A, ADR-0024), part 1: warm brown tokens
  with a lamp glow at the top, Big Shoulders for page titles and big numbers,
  rounder cards and buttons, a gold mark on the active tab; the start page shows
  the group and the next game night (#245)
- New look "Spielbrett", part 2: life tracker with huge life totals in Big
  Shoulders, drawn icons for undo and menu, and a real W20 die shape for the
  start roll; the losing die dims, the winning one glows gold (#246)
- New look "Spielbrett", part 3: the tournament page shows your own match as a
  card with a big game score and the live life totals, other matches compact,
  and the table with mana pips and your own row highlighted; draft seats sit
  around a round table with initials and a booster switch below; the award
  ceremony puts the winner in large type with places 2 and 3 as cards and the
  awards of the night as a list (#247)
- New look "Spielbrett", part 4: the leaderboard opens with a card for the
  leader and lists everyone with a bar relative to the top score; player
  statistics show tiles for tournaments, wins and average place, places as
  tiles and win/loss bars per opponent; the profile starts with your picture,
  three tiles, your win rate per color and a list that jumps to each setting
  (#248)
- New look "Spielbrett", part 5: the next game night on the Termine tab shows
  a large day number, weekday and month, and who is coming as small faces;
  an open poll that waits for you shows the deadline, progress as segments
  and a "Jetzt abstimmen" button (#249)

## [1.2.1] - 2026-12-03

### Added

- Tour through the app (design A): a spotlight walks through Freies Match and the
  five tabs in seven steps, three without an account; it starts once after the
  first sign-in on a device, is offered once instead of "Was ist neu" on the
  update to v1.2.1, can be skipped at any step and restarted from the profile (#243)
- Expenses in the app (Phase 6, AP-9, design A): a card on the game night shows
  your balance and opens the expenses with who pays whom, the items and what is
  done; entering an item takes a kind, an amount, a payer and one of four splits
  with the missing rest shown right away, guests by name included. The profile
  takes an optional PayPal.me name, which yields a link with the amount (#240)
- Expenses of a game night on the server (Phase 6, AP-8): members enter items and
  split them equally, by exact amounts, shares or percent among members and
  guests, to the cent; balances and a proposal with as few transfers as possible,
  which payer or receiver tick off (undoable), with an optional PayPal.me link;
  one reminder on the day after the night and a push when a transfer is ticked
  off. The screens follow with AP-9 (#239)

## [1.2.0] - 2026-11-30

### Added

- Tournament from a game night (Phase 6, AP-6): "Turnier vorbereiten" takes over
  the set, everyone who said yes (guests as guests) and invites members who said
  maybe, from the day before until the night ends; tournaments and game nights
  link to each other, and a tournament started without a poll joins today's night
  or creates its own (#234)
- Calendar and reminders (Phase 6, AP-5): each game night as an .ics file (also
  for guests via the poll link and in the WhatsApp text), a personal calendar
  subscription with a secret, renewable link in the profile, a push at 18:00 the
  day before to everyone who said yes or maybe, and a push every 24 hours to
  members who have not voted yet (moved out of 22:00 to 08:00); both reminders
  can be switched off (#233)
- Share date polls (Phase 6, AP-4): one short link per poll (`/u/<code>`) for
  the WhatsApp group; members land in their poll, everyone else votes as a guest
  with a name and can change the vote on the same device. "In WhatsApp teilen"
  opens WhatsApp with a ready text (poll, reminder with who is missing, fixed
  date), plus "Andere App" and "Text kopieren"; the link shows a preview with
  title, dates and deadline but no voter names (#232)
- Date polls in the app (Phase 6, AP-3, design A): the "Termine" tab shows the
  next game night and open polls; members start a poll with dates, deadline and
  set question, vote in a grid like common scheduling tools, and the creator
  fixes the date with the app's suggestion and a warning below four yes votes.
  Game nights show who comes and can be answered, moved or cancelled; a dot on
  the tab marks a poll waiting for your vote (#231)
- Bottom tab bar (Phase 6, AP-1, design A): Start, Termine, Turnier,
  Rangliste and Profil one tap away when signed in; hidden in the life tracker,
  table mode and on the spectator link; "Termine" shows a short notice until the
  date poll arrives (#229)
- Game night polls on the server (Phase 6, AP-2): members create polls with up to
  ten dates, vote yes/maybe/no, suggest sets; the app suggests the best date
  (maybe counts half, earlier wins ties) and warns below four yes votes. Fixing a
  date creates a game night with attendance, moving and cancelling, plus four new
  push events (#230)

### Changed

- "Termine" shows the game nights and polls of all your groups together, sorted
  by date; with two or more groups each entry names its group and a filter
  narrows the list. Starting a poll asks for the group, and the group name shows
  in the detail screens, push messages and shared texts; the dot on the tab
  checks all groups (#237)

### Fixed

- Date poll grid: your own boxes now sit centred under their dates, also on wide
  screens (#235)
- Game nights without an end time no longer count as over from their first
  minute; they last four hours, as in the calendar (#234)
- Profile: with several groups the award shelf looked doubled; each shelf now
  shows its group name, and a group without awards shows one short line (#226)

## [1.2.0-rc.1] - 2026-11-30

Release candidate on beta; its changes are listed under 1.2.0.

## [1.1.1] - 2026-11-29

### Added

- Table mode with arena stats (Phase 5, AP-11): members open "Tisch-Modus"
  for a TV or tablet, the same arena as the spectator link; it shows the round
  clock, the time left per match, a curve of the running game, the head-to-head
  record and Elo of each pairing and an award ticker, the seating before round 1
  and stays on, with a fullscreen button (#224)
- Share image and life curve (Phase 5, AP-10): "Bild teilen" under the award
  ceremony draws a 1080 x 1350 picture in the phone (set, date, podium with
  profile pictures, up to four awards) and hands it to the share menu, or
  downloads it; between games and at the end of a match a step chart shows how
  the life points went, tap for time and score (#223)
- Award shelf (Phase 5, AP-9): the profile and a player's stats in the
  leaderboard count every award and show the title "Bester der letzten 3 Drafts"
  (best average place in the group's last three drafts, at least two played);
  `admin.sh awards` recomputes the awards of a finished tournament (#222)
- "Spieler des Abends" (Phase 5, AP-9): after a tournament every participant with
  an account votes once, not for themselves, until 6 am the next morning or until
  everyone voted; the vote can be changed while it runs, there is no interim
  count, and the winner gets the award in the ceremony (#221)
- Awards (Phase 5, AP-9): when a tournament ends, TopStack hands out Phoenix,
  Unbeaten, Close call, Blitz, Marathon, Sledgehammer, Lucky, Unlucky, Rainbow
  and Purist from the tracker events, results and deck colours; the award
  ceremony shows them as medals in the winner's mana colour, and admins switch
  single awards off for their group (#220)

## [1.1.0] - 2026-11-29

### Added

- Tools for legacy data (Phase 5, AP-4): an Excel template with sheets for
  tournaments, matches, name and set mapping and open questions, a script to
  create, fill and export it as CSV, a CSV check with similar-name hints, and the
  Claude Code command /altdaten; tried on made-up messy demo data (#215)
- Quiet during a match (Phase 5, AP-13): while your own match runs, TopStack
  holds its push messages and sends them as one summary afterwards (round start
  and cancel requests still come at once); a hint at the start of a tournament
  match explains "Nicht stören" on Android and iPhone; the screen stays on in
  the tournament view while you play; the life tracker keeps a 64 px strip at
  the top free of buttons for banners of other apps (#214)
- Spectator link (Phase 5, AP-7): members share a read-only live view of a
  running tournament by QR code, share menu or link, valid until 6 am the next
  morning; creators and admins can revoke it. Without an account the view shows
  matches with life points and the standings, on TV or a phone held sideways as
  "Arena" with a QR code to join; Chrome can cast it to Chromecast (#213)
- Profile pictures (Phase 5, AP-15): pick one of 16 fantasy creatures or upload
  your own PNG or JPEG, cropped to a 256 px circle; admins give players without
  an account a creature. Pictures show on the podium, in standings, match list,
  leaderboard, Elo ladder and duels; without a picture the initials appear in
  the favourite colours (#210)
- Head-to-head (design B): the leaderboard gets a third view "Duelle" with your
  record against every opponent, a bar of wins, draws and losses and your
  nemesis marked; a duel shows the score like a scoreboard, both Elo ratings
  and all meetings, legacy ones marked; also reachable from a player's stats (#197)
- Elo in the app (design B, ADR-0020): the leaderboard switches between points
  and an Elo ladder with a mini trend per player; a player's stats compare their
  Elo with yours, show what a win or loss against them would change and list
  the last matches with their Elo change; display font Big Shoulders Display (#196)
- Elo rating (ADR-0019): computed from all matches since v1.0 without guests and
  legacy data, per group and globally per account; the leaderboard and player
  stats return it with its history; table elo_rating is dropped (#195)
- Several groups (ADR-0018): create up to five groups, rename them, set a group
  image, give members the roles admin, member or viewer, archive a group (read
  only) or delete it (30 days in the trash, then gone); the app remembers the
  active group on each device and has a switcher in tournaments and the
  leaderboard (#188)
- Group rules can be changed in the app; once a group has tournaments, changes
  wait for the next season, which the next tournament start now begins by
  itself (#188)
- Every member can create group invitation links; open links are listed in the
  group screen and can be revoked; admins get a "personal link" button next to
  players without an account (#190)
- Guests get a personal link right after joining a tournament to create a
  profile and keep their results (UC-05, UC-18) (#190)
- Admins merge duplicate players in the app (preview first) or with
  `admin.sh merge-player`; all results move to the remaining player (#190)
- Tournament starters can set match format (best-of-1, -3 or -5), starting life,
  time limit and match points for one tournament; the tournament screen shows
  what differs from the group, and the tracker, results, table and
  leaderboard use these rules (#191)
- Legacy data import for group admins (ADR-0019): CSV with preview and error
  list, a form for single paper tournaments, and undo per import run; imported
  tournaments are marked and count in the leaderboard (#192)

### Changed

- One access check for all group endpoints; viewers see the live view,
  leaderboard and stats but no player lists, and cannot start tournaments
  (#188)
- Invitations into archived or deleted groups are refused; members who left a
  group rejoin with their old player and results (#188)
- CI has a summary check "alles-gruen" that fails when any CI job failed or
  was cancelled; it is meant as the single required check on main (#212)
- Feedback from beta.topstack.win becomes a GitHub issue too, labelled "beta"
  and titled "[Beta] …", once the staging .env has the token (#201)

### Fixed

- Beta: signing in again at Cloudflare did nothing, because the service worker
  answered Cloudflare's return address /cdn-cgi/access/authorized with the
  cached app, so the sign-in cookie was never set; it now goes to the network (#218)
- "Auf Fernseher zeigen" says what happened (no TV found, cancelled, or this
  browser or the installed app cannot cast) instead of silently showing the
  guide; the guide names the exact menus for PC Chrome and Android (#216)
- CI runs the README screenshot test in the required "app" job, so a broken
  screenshot test blocks the merge; the test mocks the service worker events the
  update check needs; the Screenshots workflow no longer commits to PR branches,
  which would leave the bot commit without required checks (#211)
- Award ceremony: names on the podium had the size of the life tracker buttons
  because both used the class "step"; they now show in text size and wrap at
  word boundaries on narrow phones (#208, feedback #203)
- Staging passes the feedback token to the API; without it beta feedback stayed
  in the database (#202)
- The app no longer hangs unnoticed on an old version (ADR-0021): it compares
  its update number with the server on start, on return and every 30 minutes,
  asks the service worker for updates and shows "Neue Version da" with a button,
  not during a match; "App zurücksetzen" in the profile clears the app cache
  and keeps game state and sign-in; the Cloudflare notice now leads straight to
  the sign-in (#200)
- Stats "Gegen Farben" count the opponent's whole colour combination (e.g. BR)
  instead of each colour separately, like your own colours (#198)
- Tournament rules form: more space between fields, left aligned, match points
  side by side; labels and values are no longer cut off (#198)

## [1.1.0-rc.1] - 2026-11-28

Release candidate on beta; its changes are listed under 1.1.0.

## [1.0.1] - 2026-11-25

### Added

- Admin script: `seasons` and `season-start` move the start of a season and
  take in tournaments without a season, so the draft evening on 27.12. counts
  for season 2027; `finish-tournament` closes a hanging tournament by dropping
  its open matches; `deploy-lock on|off|status` for the draft evening (#162)

### Changed

- Award ceremony with a podium (2nd, 1st, 3rd) that rises step by step, a
  crown for the winner and confetti in the winner's deck colours; ranking
  points next to each name; no motion with "reduce motion" (#162)

### Fixed

- Staging stays on a pull request when GitHub cannot tell whether it is
  closed, and the deploy log now says so; the CI check for the switch back to
  main no longer depends on the GitHub API (#163)

## [1.0.0] - 2026-11-25

First stable release for the draft group. The same code as
1.0.0-rc.1; everything since 0.9.0:

### Known limitations

- Not yet tested on a real iPhone, only in iPhone emulation; the test follows
  in v1.0.1 (#156)

### Added

- Admin script for the home server (`infra/ops/admin.sh`): list players and
  tournaments, delete test tournaments and players without an account (refused
  while they are in a tournament), create personal invitation links; every
  `--apply` takes a backup first (#155)
- Start screen card for a running tournament you play in: set, round, your
  place, points and record, and the next step (start your match, live life
  totals, next round, bye with the next opponent, final place); it updates
  live. Gold marks that next step, otherwise "Freies Match" (#153)
- Pull your next match forward or start the next round right from the start
  screen card, with a short confirmation; during a bye the card lists the
  running matches with life totals (#154)
- Portfolio README in German and English with screenshots generated by
  Playwright, an architecture diagram, the list of ADRs and how testing,
  deployment and backups work (#152)
- Feedback button: friends report bugs and wishes from the app without a GitHub
  account; the server turns them into issues with an anonymous ID per account,
  keeps an optional screenshot on the home server and retries when GitHub is
  unreachable (#146)
- Staging at `beta.topstack.win`: a second stack on the home server with its own
  database that follows `main`; pull requests get images `pr-<number>` and can be
  shown there before the merge with `scripts/stage.sh`; the app shows a beta band
  and installs as "TopStack Beta"; no push, sign-in mails only to an allowlist (#145)

### Changed

- The tournament card keeps a gold frame while the tournament runs and
  "Freies Match" stays grey; finished tournaments stay on the start screen
  for 24 hours instead of until midnight. The API returns `finished_at` in
  the tournament list and view (#154)
- "Neues Match" on the start screen is now "Freies Match" to set it apart
  from tournament matches (#153)

### Fixed

- When the server cannot be reached, the start screen says so and offers
  "Erneut versuchen" instead of silently dropping the account buttons; it
  also retries when the network comes back. On staging an expired Cloudflare
  Access session is recognised and "Seite neu laden" signs in again (#157)
- Opening a sign-in link on staging with an expired Cloudflare Access session
  no longer reports "Keine Verbindung": the link stays valid and "Bei
  Cloudflare anmelden und weiter" signs in there and redeems it (#158)

- Deployment: a single timeout from ghcr.io no longer raises an alert; images
  are pulled up to three times, 30 seconds apart (#147)

## [1.0.0-rc.1] - 2026-11-25

### Known limitations

- Not yet tested on a real iPhone, only in iPhone emulation; the test follows
  in v1.0.1 (#156)

### Added

- Admin script for the home server (`infra/ops/admin.sh`): list players and
  tournaments, delete test tournaments and players without an account (refused
  while they are in a tournament), create personal invitation links; every
  `--apply` takes a backup first (#155)
- Start screen card for a running tournament you play in: set, round, your
  place, points and record, and the next step (start your match, live life
  totals, next round, bye with the next opponent, final place); it updates
  live. Gold marks that next step, otherwise "Freies Match" (#153)
- Pull your next match forward or start the next round right from the start
  screen card, with a short confirmation; during a bye the card lists the
  running matches with life totals (#154)
- Portfolio README in German and English with screenshots generated by
  Playwright, an architecture diagram, the list of ADRs and how testing,
  deployment and backups work (#152)
- Feedback button: friends report bugs and wishes from the app without a GitHub
  account; the server turns them into issues with an anonymous ID per account,
  keeps an optional screenshot on the home server and retries when GitHub is
  unreachable (#146)
- Staging at `beta.topstack.win`: a second stack on the home server with its own
  database that follows `main`; pull requests get images `pr-<number>` and can be
  shown there before the merge with `scripts/stage.sh`; the app shows a beta band
  and installs as "TopStack Beta"; no push, sign-in mails only to an allowlist (#145)

### Changed

- The tournament card keeps a gold frame while the tournament runs and
  "Freies Match" stays grey; finished tournaments stay on the start screen
  for 24 hours instead of until midnight. The API returns `finished_at` in
  the tournament list and view (#154)
- "Neues Match" on the start screen is now "Freies Match" to set it apart
  from tournament matches (#153)

### Fixed

- When the server cannot be reached, the start screen says so and offers
  "Erneut versuchen" instead of silently dropping the account buttons; it
  also retries when the network comes back. On staging an expired Cloudflare
  Access session is recognised and "Seite neu laden" signs in again (#157)
- Opening a sign-in link on staging with an expired Cloudflare Access session
  no longer reports "Keine Verbindung": the link stays valid and "Bei
  Cloudflare anmelden und weiter" signs in there and redeems it (#158)

- Deployment: a single timeout from ghcr.io no longer raises an alert; images
  are pulled up to three times, 30 seconds apart (#147)

## [0.9.0] - 2026-11-23

### Added

- Versions and changelog: one version for app and server, `scripts/release.sh`,
  automatic tag, images and GitHub release after merging a release PR; the start
  screen shows the version and a one-time "Was ist neu" after an update (#143)
- Automatic deployment: the home server pulls new images every 5 minutes, takes a
  backup first, rolls back on failure and does not retry a bad state; deploy lock
  for game nights; push notification via ntfy (#140)
- Monitoring: `/api/v1/health` returns 503 without the database; Uptime Kuma,
  healthchecks.io and ntfy alerts (#139)
- Backups: nightly `pg_dump` with retention 7/4/6, encrypted copy in Cloudflare R2
  (`age`), monthly restore test, restore on another machine documented (#136, #137)
- Profile shows who belongs to each group, including players without an account (#135)
- Rankings and basic statistics, including colour records (#122, #123)
- Web Push for "your turn", new round and tournament end (#119, #120)
- Live view and break view over WebSocket; the start screen shows the running update
  (#114, #115, #118)
- Life tracker on the server: outbox, sync and two phones per match (#111, #112,
  #116, #117)
- Draft tournaments: start, invite, guests, seat draw, colours, schedule, pulling
  matches forward, results with corrections, cancelling and the award ceremony
  (#61, #62, #64, #107, #108, #109, #110)
- Sign-in with magic link and passkey, group invitations (#58, #59, #60)
- Home server: app and API at `https://topstack.win` via Cloudflare Tunnel, database
  migrations on start (#53, #54, #55, #56, #57)
- Offline life tracker as PWA: best-of-3, d20 roll, time limit, multicolour and
  colourless decks, undo, seat draw with pass direction (#49, #50, #51)

[Unreleased]: https://github.com/krauspeter/topstack/compare/v1.4.1...HEAD
[1.4.1]: https://github.com/krauspeter/topstack/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/krauspeter/topstack/compare/v1.4.0-rc.1...v1.4.0
[1.4.0-rc.1]: https://github.com/krauspeter/topstack/compare/v1.3.3...v1.4.0-rc.1
[1.3.3]: https://github.com/krauspeter/topstack/compare/v1.3.2...v1.3.3
[1.3.2]: https://github.com/krauspeter/topstack/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/krauspeter/topstack/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/krauspeter/topstack/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/krauspeter/topstack/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/krauspeter/topstack/compare/v1.2.0-rc.1...v1.2.0
[1.2.0-rc.1]: https://github.com/krauspeter/topstack/compare/v1.1.1...v1.2.0-rc.1
[1.1.1]: https://github.com/krauspeter/topstack/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/krauspeter/topstack/compare/v1.1.0-rc.1...v1.1.0
[1.1.0-rc.1]: https://github.com/krauspeter/topstack/compare/v1.0.1...v1.1.0-rc.1
[1.0.1]: https://github.com/krauspeter/topstack/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/krauspeter/topstack/compare/v0.9.0...v1.0.0
[1.0.0-rc.1]: https://github.com/krauspeter/topstack/compare/v0.9.0...v1.0.0-rc.1
[0.9.0]: https://github.com/krauspeter/topstack/releases/tag/v0.9.0
