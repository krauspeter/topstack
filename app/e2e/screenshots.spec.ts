import { type Page, type Route, expect, test } from '@playwright/test';

/**
 * Screenshots fürs README (Phase 4, AP-6). Läuft nur mit SCREENSHOTS=1, nicht in der normalen CI:
 *   SCREENSHOTS=1 npx playwright test screenshots --project=android
 * oder auf GitHub: Actions → „Screenshots“ → Run workflow. Die Bilder landen in docs/img/.
 * Alle Daten sind erfunden; die API wird nachgebaut, damit kein Server nötig ist.
 */
// Node-Typen sind im App-Projekt nicht eingebunden, process gibt es zur Laufzeit trotzdem
declare const process: { env: Record<string, string | undefined> };
test.skip(!process.env.SCREENSHOTS, 'nur mit SCREENSHOTS=1');
// Datumsfelder nehmen das Format aus der Sprache des Browsers, nicht der Seite: deshalb --lang
test.use({
  serviceWorkers: 'block',
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
  launchOptions: { args: ['--lang=de-DE'], env: { LANG: 'de_DE.UTF-8', LANGUAGE: 'de' } },
});

const OUT = '../docs/img';
/** Profilbilder (AP-15): Wesen für alle außer Chris, der zeigt die Initialen. */
const AV: Record<string, string> = { 'p-anna': 'preset:eule', 'p-ben': 'preset:golem', 'p-dana': 'preset:drache', 'p-eli': 'preset:elf', 'p-finn': 'preset:goblin' };
const GROUP = 'g-1';
const TID = 't-1';
const ME = 'p-anna';

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function signedIn(page: Page) {
  await page.route('**/api/v1/health', (route) =>
    json(route, { status: 'ok', version: '1.0.0', environment: 'prod', build: { pr: '', sha: '', time: '' } }),
  );
  await page.route('**/api/v1/me', (route) =>
    json(route, {
      id: 'u1',
      email: 'anna@example.org',
      display_name: 'Anna',
      favorite_colors: 'UR',
      locale: 'de',
      has_passkey: true,
      groups: [{ id: GROUP, name: 'Draft-Runde', role: 'admin', player_id: ME }],
    }),
  );
}

async function shoot(page: Page, name: string) {
  await page.waitForTimeout(400); // Animationen auslaufen lassen
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

/** Laufendes Turnier, Runde 2: Annas Match gegen Dana läuft, Ben gegen Eli auch. */
function liveTournament() {
  const players: [string, string, string][] = [
    [ME, 'Anna', 'UR'],
    ['p-ben', 'Ben', 'G'],
    ['p-chris', 'Chris', 'WB'],
    ['p-dana', 'Dana', 'BR'],
    ['p-eli', 'Eli', 'WU'],
  ];
  const name = (id: string) => players.find((p) => p[0] === id)?.[1] ?? '';
  const match = (id: string, a: string, b: string, extra: Record<string, unknown> = {}) => ({
    id,
    player_a_id: a,
    player_a: name(a),
    avatar_a: AV[a] ?? null,
    player_b_id: b,
    player_b: name(b),
    avatar_b: AV[b] ?? null,
    status: 'scheduled',
    games_a: 0,
    games_b: 0,
    games_drawn: 0,
    version: 0,
    mine: a === ME || b === ME,
    can_report: true,
    tracker_mode: 'none',
    game_no: null,
    life_a: null,
    life_b: null,
    ...extra,
  });
  const done = (id: string, a: string, b: string, ga: number, gb: number) =>
    match(id, a, b, { status: 'finished', games_a: ga, games_b: gb });
  const standing = (id: string, rank: number, w: number, l: number, gw: number, gl: number) => ({
    player_id: id,
    display_name: name(id),
    avatar: AV[id] ?? null,
    rank,
    played: w + l,
    wins: w,
    draws: 0,
    losses: l,
    match_points: 3 * w,
    games_won: gw,
    games_lost: gl,
    game_diff: gw - gl,
    needs_roll: false,
    roll: null,
    final_place: null,
    ranking_points: null,
  });
  const tournament = {
    id: TID,
    group_id: GROUP,
    group_name: 'Draft-Runde',
    set_code: 'DSK',
    status: 'running',
    held_on: '2026-12-28',
    location: null,
    started_by: ME,
    seating: { seed: 1, draw: 1 },
    entries: players.map(([id, n, colors], i) => ({
      player_id: id,
      display_name: n,
      kind: 'member',
      status: 'accepted',
      seat_no: i + 1,
      colors,
      is_me: id === ME,
    })),
    my_player_id: ME,
    actions: ['report_result', 'next_round', 'pause', 'finish', 'cancel'],
    rounds: [
      { number: 1, status: 'finished', bye: 'Eli', matches: [done('m1', ME, 'p-ben', 2, 1), done('m2', 'p-chris', 'p-dana', 0, 2)] },
      {
        number: 2,
        status: 'running',
        bye: 'Chris',
        matches: [
          match('m3', ME, 'p-dana', { status: 'running', tracker_mode: 'dual', game_no: 2, life_a: 8, life_b: 14, games_a: 1 }),
          match('m4', 'p-ben', 'p-eli', { status: 'running', tracker_mode: 'shared', game_no: 1, life_a: 20, life_b: 11 }),
        ],
      },
      { number: 3, status: 'planned', bye: 'Dana', matches: [match('m5', ME, 'p-eli'), match('m6', 'p-ben', 'p-chris')] },
    ],
    current_round: 2,
    open_in_current: 2,
    rounds_left: 3,
    standings: [
      standing('p-dana', 1, 1, 0, 2, 0),
      standing(ME, 2, 1, 0, 2, 1),
      standing('p-ben', 3, 0, 1, 1, 2),
      standing('p-chris', 4, 0, 1, 0, 2),
      standing('p-eli', 5, 0, 0, 0, 0),
    ],
    suggestion: null,
    cancel_vote: null,
    next_opponent: null,
  };
  return tournament;
}

test('Life-Tracker', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Freies Match' }).click();
  await page.getByLabel('Spieler 1', { exact: true }).fill('Anna');
  await page.getByLabel('Spieler 2', { exact: true }).fill('Ben');
  const colors = (i: number) => page.getByRole('group', { name: `Farben für Spieler ${i}` });
  await colors(1).getByRole('button', { name: 'Rot', exact: true }).click(); // Blau (voreingestellt) plus Rot
  // Erst Grün dazu, dann Rot (voreingestellt) weg: die letzte Farbe lässt sich nicht abwählen
  await colors(2).getByRole('button', { name: 'Grün', exact: true }).click();
  await colors(2).getByRole('button', { name: 'Rot', exact: true }).click();
  await page.getByRole('button', { name: 'Weiter zum W20-Wurf' }).click();
  const anna = page.getByRole('button', { name: 'Anna würfelt' });
  const ben = page.getByRole('button', { name: 'Ben würfelt' });
  const start = page.getByRole('button', { name: 'Ich beginne' });
  await expect(async () => {
    if (await anna.isEnabled()) await anna.click();
    if (await ben.isEnabled()) await ben.click();
    await expect(start).toBeEnabled({ timeout: 2500 });
  }).toPass({ timeout: 30_000 });
  await shoot(page, 'wuerfeln');
  await start.click();
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Ben −1' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Anna −1' }).click();
  await expect(page.getByTestId('life-p2')).toHaveText('13');
  await expect(page.getByRole('img', { name: 'Grün', exact: true })).toBeVisible();
  await shoot(page, 'life-tracker');
});

test('Tischgrafik', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Draftplätze auslosen' }).click();
  for (const name of ['Anna', 'Ben', 'Chris', 'Dana', 'Eli', 'Finn']) {
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Name').press('Enter');
  }
  await page.getByRole('button', { name: 'Plätze auslosen' }).click();
  await expect(page.getByTestId('seats').locator('li')).toHaveCount(6, { timeout: 5000 });
  await expect(page.getByRole('button', { name: /Booster 1, nach links/ })).toBeVisible();
  await shoot(page, 'tischgrafik');
});

test('Live-Ansicht', async ({ page }) => {
  await signedIn(page);
  const tournament = liveTournament();
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, tournament));
  await page.routeWebSocket('**/ws', () => undefined);
  await page.goto(`/turnier/${TID}`);
  await expect(page.getByTestId('live-life').first()).toBeVisible();
  await shoot(page, 'live-ansicht');
});

test('Rangliste', async ({ page }) => {
  await signedIn(page);
  const row = (rank: number, id: string, n: string, points: number, mp: number, t: number, wins: number) => ({
    rank,
    player_id: id,
    display_name: n,
    avatar: AV[id] ?? null,
    kind: 'member',
    tournaments: t,
    wins,
    ranking_points: points,
    match_points: mp,
    avg_match_points: mp / t,
  });
  await page.route(`**/api/v1/groups/${GROUP}/seasons`, (route) =>
    json(route, [{ id: 's-2027', name: '2027', starts_on: '2027-01-01', ends_on: null, current: true }]),
  );
  await page.route(`**/api/v1/groups/${GROUP}/leaderboard**`, (route) =>
    json(route, {
      tournaments: 6,
      has_sealed: true, // Filter nach Turnierart (Phase 7, AP-4)
      rows: [
        row(1, 'p-dana', 'Dana', 38, 41, 6, 2),
        row(2, ME, 'Anna', 35, 39, 6, 2),
        row(3, 'p-ben', 'Ben', 29, 30, 6, 1),
        row(4, 'p-chris', 'Chris', 24, 27, 6, 1),
        row(5, 'p-eli', 'Eli', 19, 18, 5, 0),
        row(6, 'p-finn', 'Finn', 11, 12, 4, 0),
      ],
    }),
  );
  await page.route(`**/api/v1/groups/${GROUP}/players/*/stats**`, (route) => json(route, annaStats()));
  await page.goto('/rangliste');
  await expect(page.getByText('Dana').first()).toBeVisible();
  await shoot(page, 'rangliste');
  await page.getByRole('button', { name: 'Statistik von Anna' }).click();
  const card = page.getByTestId('player-stats');
  await expect(card.getByRole('region', { name: 'Platzierungen' })).toBeVisible();
  await card.evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await shoot(page, 'statistik');
});

/** Erfundene Statistik von Anna für Rangliste und Profil. */
function annaStats() {
  const rec = (w: number, d: number, l: number) => ({ wins: w, draws: d, losses: l });
  return {
    player_id: ME,
    display_name: 'Anna',
    elo: 1512,
    elo_matches: 24,
    elo_by_format: [
      { format: 'draft', elo: 1508, matches: 20 },
      { format: 'sealed', elo: 1504, matches: 4 },
    ],
    elo_history: [
      { played_on: '2027-11-20', rating: 1512, delta: 8, opponent_id: 'p-ben', opponent: 'Ben' },
      { played_on: '2027-11-20', rating: 1504, delta: -10, opponent_id: 'p-dana', opponent: 'Dana' },
      { played_on: '2027-11-06', rating: 1514, delta: 7, opponent_id: 'p-eli', opponent: 'Eli' },
    ],
    tournaments: 6,
    tournament_wins: 2,
    ranking_points: 35,
    places: { '1': 2, '2': 2, '3': 1, '4': 1 },
    avg_place: 2.17,
    matches: rec(13, 1, 6),
    match_win_rate: 65,
    games_won: 28,
    games_lost: 15,
    games_drawn: 1,
    game_win_rate: 63.6,
    colors: [],
    combos: [{ key: 'UR', count: 3 }, { key: 'WU', count: 2 }, { key: 'BG', count: 1 }],
    opponents: [
      { player_id: 'p-dana', display_name: 'Dana', ...rec(1, 0, 3) },
      { player_id: 'p-ben', display_name: 'Ben', ...rec(3, 0, 1) },
      { player_id: 'p-chris', display_name: 'Chris', ...rec(2, 1, 0) },
      { player_id: 'p-eli', display_name: 'Eli', ...rec(2, 0, 1) },
    ],
    with_colors: [
      { key: 'UR', ...rec(6, 0, 2), win_rate: 75 },
      { key: 'WU', ...rec(4, 1, 2), win_rate: 57.1 },
      { key: 'BG', ...rec(1, 0, 2), win_rate: 33.3 },
    ],
    vs_colors: [],
    awards: [],
    best_of_last_3: null,
  };
}

test('Profil', async ({ page }) => {
  await signedIn(page);
  await page.route(`**/api/v1/groups/${GROUP}/players/*/stats**`, (route) => json(route, annaStats()));
  await page.goto('/profil');
  await expect(page.getByRole('region', { name: 'Siegquote nach Farbe' })).toBeVisible();
  await shoot(page, 'profil');
});

/* Bilder für die Anleitung der Gruppe (Phase 4, AP-8), in docs/img/anleitung/ */
const GUIDE = `${OUT}/anleitung`;

test('Anleitung: Anmelden', async ({ page }) => {
  await page.route('**/api/v1/health', (route) =>
    json(route, { status: 'ok', version: '1.0.0', environment: 'prod', build: { pr: '', sha: '', time: '' } }),
  );
  await page.route('**/api/v1/me', (route) =>
    route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"title":"Nicht angemeldet"}' }),
  );
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail-Adresse').fill('anna@example.org');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${GUIDE}/anmelden.png` });
});

test('Anleitung: Startseite mit Turnier', async ({ page }) => {
  await signedIn(page);
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, (route) =>
    json(route, [{ id: TID, set_code: 'DSK', status: 'running', held_on: '2026-12-27', players: 5 }]),
  );
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, liveTournament()));
  await page.routeWebSocket('**/ws', () => undefined);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Turnier DSK' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${GUIDE}/startseite.png` });
});

test('Anleitung: Push', async ({ page }) => {
  await signedIn(page);
  await page.route(`**/api/v1/groups/${GROUP}/players`, (route) => json(route, []));
  await page.route('**/api/v1/me/notifications', (route) =>
    json(route, {
      devices: 0,
      events: [
        { event: 'your_turn', label: 'Du bist dran', enabled: true },
        { event: 'new_round', label: 'Neue Runde', enabled: true },
        { event: 'tournament_end', label: 'Turnierende', enabled: true },
        { event: 'invitation', label: 'Einladung zu einem Turnier', enabled: true },
      ],
    }),
  );
  // Service Worker sind hier gesperrt: Push-Fähigkeit nachbauen, damit der Knopf erscheint
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: async () => undefined,
        getRegistrations: async () => [],
        ready: new Promise(() => undefined),
        // Die Update-Prüfung (AP-14) lauscht auf „controllerchange“; ohne diese Methoden stürzt die App ab
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    const w = window as unknown as Record<string, unknown>;
    w.PushManager ??= function PushManager() {};
    w.Notification ??= function Notification() {};
    Object.defineProperty(w.Notification as object, 'permission', { configurable: true, get: () => 'default' });
  });
  await page.goto('/profil');
  const push = page.getByRole('region', { name: 'Benachrichtigungen' });
  await expect(push.getByRole('button', { name: 'Push auf diesem Gerät aktivieren' })).toBeVisible();
  await push.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -80));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${GUIDE}/push.png` });
});

test('Anleitung: Feedback', async ({ page }) => {
  await signedIn(page);
  await page.goto('/feedback');
  await page.getByRole('button', { name: 'Wunsch' }).click();
  await page.getByLabel('Was wünschst du dir?').fill('Eine Statistik, wer am häufigsten gegen wen gewinnt.');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${GUIDE}/feedback.png` });
});

test('Siegerehrung', async ({ page }) => {
  await signedIn(page);
  const t = liveTournament();
  const place = (s: (typeof t.standings)[number], p: number, rp: number) => ({ ...s, final_place: p, ranking_points: rp });
  const finished = {
    ...t,
    status: 'finished',
    actions: [],
    rounds: t.rounds.map((r) => ({ ...r, status: 'finished' })),
    standings: t.standings.map((s, i) => place(s, i + 1, [5, 3, 2, 1, 0][i])),
    awards: [
      { kind: 'phoenix', player_id: 'p-dana', display_name: 'Dana', details: { low: 3 } },
      { kind: 'unbeaten', player_id: 'p-dana', display_name: 'Dana', details: { matches: 3 } },
      { kind: 'blitz', player_id: ME, display_name: 'Anna', details: { seconds: 372, against: 'Chris' } },
      { kind: 'marathon', player_id: 'p-ben', display_name: 'Ben', details: { seconds: 2460, with: 'Eli' } },
      { kind: 'marathon', player_id: 'p-eli', display_name: 'Eli', details: { seconds: 2460, with: 'Ben' } },
      { kind: 'hammer', player_id: 'p-eli', display_name: 'Eli', details: { amount: 14, victim: 'Ben' } },
      { kind: 'unlucky', player_id: 'p-chris', display_name: 'Chris', details: { rolls: 4 } },
    ],
  };
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, finished));
  await page.routeWebSocket('**/ws', () => undefined);
  await page.goto(`/turnier/${TID}`);
  await expect(page.getByTestId('ceremony')).toBeVisible();
  // Das Podest baut sich nacheinander auf; erst das fertige Bild aufnehmen
  await page.waitForTimeout(3000);
  await shoot(page, 'siegerehrung');
  await page.getByTestId('awards').scrollIntoViewIfNeeded();
  await page.getByTestId('awards').screenshot({ path: `${OUT}/awards.png` });
});

test('Teilen-Bild', async ({ page }) => {
  await signedIn(page);
  const t = liveTournament();
  const place = (s: (typeof t.standings)[number], p: number, rp: number) => ({ ...s, final_place: p, ranking_points: rp });
  const finished = {
    ...t,
    status: 'finished',
    held_on: '2026-12-27',
    actions: [],
    rounds: t.rounds.map((r) => ({ ...r, status: 'finished' })),
    standings: t.standings.map((s, i) => place(s, i + 1, [5, 3, 2, 1, 0][i])),
    awards: [
      { kind: 'player_of_the_night', player_id: 'p-eli', display_name: 'Eli', details: { votes: 3 } },
      { kind: 'phoenix', player_id: 'p-dana', display_name: 'Dana', details: { low: 3 } },
      { kind: 'unbeaten', player_id: 'p-dana', display_name: 'Dana', details: { matches: 3 } },
      { kind: 'blitz', player_id: ME, display_name: 'Anna', details: { seconds: 372, against: 'Chris' } },
    ],
  };
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, finished));
  await page.routeWebSocket('**/ws', () => undefined);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files: File[] }) => {
        (window as unknown as { shared: File }).shared = data.files[0];
      },
    });
  });
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('share-image').click();
  await page.waitForFunction(() => (window as unknown as { shared?: File }).shared !== undefined);
  await page.evaluate(() => {
    const img = document.createElement('img');
    img.id = 'shared-preview';
    img.src = URL.createObjectURL((window as unknown as { shared: File }).shared);
    img.style.cssText = 'position:fixed;inset:0;width:1080px;height:1350px;z-index:99';
    document.body.append(img);
    return new Promise((r) => (img.onload = r));
  });
  await page.setViewportSize({ width: 1080, height: 1350 });
  await page.locator('#shared-preview').screenshot({ path: `${OUT}/teilen-bild.png` });
});

test('Zuschauer: Arena am Fernseher', async ({ page }) => {
  const t = liveTournament();
  const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const view = {
    ...t,
    actions: [],
    my_player_id: null,
    entries: t.entries.map((e) => ({ ...e, is_me: false })),
    rounds: t.rounds.map((r) => ({
      ...r,
      started_at: r.number === 2 ? ago(27) : null,
      matches: r.matches.map((m) => ({
        ...m,
        mine: false,
        can_report: false,
        ...(m.id === 'm3'
          ? {
              started_at: ago(44),
              time_limit_min: 50,
              curve: [[0, 20, 20], [140, 17, 20], [260, 17, 16], [400, 9, 16], [520, 8, 14]],
              duel: { wins_a: 3, wins_b: 5, draws: 0, elo_a: 1012, elo_b: 1084 },
            }
          : m.id === 'm4'
            ? {
                started_at: ago(20),
                time_limit_min: 50,
                curve: [[0, 20, 20], [200, 20, 15], [330, 20, 11]],
                duel: { wins_a: 0, wins_b: 0, draws: 0, elo_a: 998, elo_b: 1031 },
              }
            : {}),
      })),
    })),
    ticker: [
      { kind: 'unbeaten', names: ['Anna', 'Dana'], details: {}, possible: false },
      { kind: 'blitz', names: ['Dana'], details: { seconds: 425 }, possible: false },
      { kind: 'hammer', names: ['Eli'], details: { amount: 9 }, possible: false },
    ],
  };
  await page.route('**/api/v1/spectate/zuschau', (route) => json(route, view));
  await page.routeWebSocket('**/ws**', () => undefined);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/zuschauen/zuschau');
  await expect(page.getByTestId('arena-match').first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/zuschauer-arena.png` });
});

test('Zuschauer: Link teilen', async ({ page }) => {
  await signedIn(page);
  const t = liveTournament();
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, t));
  await page.routeWebSocket('**/ws', () => undefined);
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) =>
    json(route, { token: 'zuschau', url: 'https://topstack.win/zuschauen/zuschau', expires_at: '2026-12-29T05:00:00Z', can_revoke: true }),
  );
  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Zuschauer-Link' }).click();
  const share = page.getByRole('region', { name: 'Zuschauer-Link' });
  await expect(share.getByRole('img', { name: 'QR-Code für Zuschauer' })).toBeVisible();
  await share.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await share.screenshot({ path: `${OUT}/zuschauer-link.png` });
});

/** Terminumfrage (Phase 6, AP-3): Raster mit fünf Terminen und ein festgelegter Abend. */
function samplePoll() {
  const day = (d: number, h = 19) => new Date(2030, 0, d, h).toISOString();
  const opts = [day(11), day(12, 18), day(18), day(19, 18), day(25)].map((starts_at, i) => ({ id: `o-${i}`, starts_at }));
  const votes: [string, string[]][] = [
    ['Ben', ['yes', 'no', 'yes', 'maybe', 'no']],
    ['Chris', ['maybe', 'yes', 'maybe', 'yes', 'yes']],
    ['Dana', ['yes', 'yes', 'no', 'maybe', 'no']],
    ['Eli', ['yes', 'maybe', 'yes', 'no', 'maybe']],
  ];
  const mine = ['yes', 'maybe', '', 'yes', ''];
  const options = opts.map((o, i) => {
    const all = [mine[i], ...votes.map(([, v]) => v[i])].filter(Boolean);
    const yes = all.filter((a) => a === 'yes').length;
    const maybe = all.filter((a) => a === 'maybe').length;
    return { ...o, ends_at: null, location: i === 0 ? 'bei Ben' : null, proposed_by: 'Anna', yes, maybe, no: all.length - yes - maybe, score: yes + maybe / 2, my_answer: mine[i] || null };
  });
  const answers = (v: string[]) => Object.fromEntries(v.map((a, i) => [`o-${i}`, a]).filter(([, a]) => a));
  return {
    id: 'p-1', group_id: GROUP, title: 'Draftabend Januar', note: 'Pizza bestellen wir zusammen.', deadline: new Date(2029, 11, 21, 20).toISOString(),
    ask_set: true, status: 'open', created_by: 'Anna', created_at: new Date(2029, 11, 1).toISOString(), can_vote: true, can_manage: true, options,
    voters: [{ id: 'v-me', name: 'Anna', is_guest: false, is_me: true, answers: answers(mine), set_id: 's-2' }, ...votes.map(([name, v]) => ({ id: `v-${name}`, name, is_guest: false, is_me: false, answers: answers(v), set_id: null }))],
    sets: [{ id: 's-1', name: 'DSK', votes: 2, mine: false }, { id: 's-2', name: 'MKM', votes: 3, mine: true }],
    missing: ['Finn'], suggestion: 'o-0', too_few: false, best_set: 's-2', chosen_option: null, game_night_id: null,
  };
}

test('Termine: Abstimmen im Raster', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/v1/polls/p-1', (route) => json(route, samplePoll()));
  await page.route('**/api/v1/me/polls', (route) => json(route, [samplePoll()]));
  await page.goto('/termine/umfrage/p-1');
  await expect(page.getByRole('region', { name: 'Abstimmung' })).toBeVisible();
  await shoot(page, 'termine-umfrage');
  await page.getByRole('button', { name: 'Termin festlegen' }).click();
  await shoot(page, 'termine-festlegen');
});

test('Termine: Übersicht', async ({ page }) => {
  await signedIn(page);
  const night = {
    id: 'n-1', group_id: GROUP, poll_id: 'p-0', starts_at: new Date(2029, 11, 13, 19).toISOString(), ends_at: null, location: 'bei Ben', set_code: 'DSK',
    status: 'planned', created_by: 'Ben', can_manage: false, can_answer: true, yes: ['Anna', 'Ben', 'Chris', 'Dana'], maybe: ['Eli'], no: [], my_answer: 'yes', guests: [], can_prepare: true, tournaments: [],
  };
  const poll = { ...samplePoll(), options: samplePoll().options.map((o) => ({ ...o, my_answer: null })), voters: samplePoll().voters.slice(1) };
  await page.route('**/api/v1/me/polls', (route) => json(route, [poll]));
  await page.route('**/api/v1/me/game-nights', (route) => json(route, [night]));
  await page.route('**/api/v1/game-nights/n-1', (route) => json(route, night));
  await page.goto('/termine');
  await expect(page.getByText('Nächster Spieleabend')).toBeVisible();
  await shoot(page, 'termine-uebersicht');
  await page.getByRole('button', { name: /bei Ben/ }).click();
  await expect(page.getByRole('heading', { name: 'Spieleabend' })).toBeVisible();
  await shoot(page, 'termine-abend');
});

test('Termine: Gast über den Link', async ({ page }) => {
  await page.route('**/api/v1/health', (route) => json(route, { status: 'ok', version: '1.0.0', environment: 'prod', build: { pr: '', sha: '', time: '' } }));
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"status":401}' }));
  const poll = { ...samplePoll(), can_manage: false, missing: [], voters: samplePoll().voters.slice(1), options: samplePoll().options.map((o) => ({ ...o, my_answer: null })) };
  await page.route('**/api/v1/public/polls/*', (route) => json(route, { poll, member_poll_id: null, group_name: 'Draft-Runde' }));
  await page.goto('/umfrage/abcd2345');
  await expect(page.getByLabel('Dein Name')).toBeVisible();
  await shoot(page, 'termine-gast');
});

test('Termine: Teilen', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/v1/polls/p-1', (route) => json(route, samplePoll()));
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.route('**/api/v1/me/polls', (route) => json(route, [samplePoll()]));
  await page.goto('/termine/umfrage/p-1');
  const share = page.locator('section.share');
  await share.scrollIntoViewIfNeeded();
  await share.screenshot({ path: `${OUT}/termine-teilen.png` });
});

test('Termine: Turnier vorbereiten', async ({ page }) => {
  await signedIn(page);
  const night = {
    id: 'n-1', group_id: GROUP, poll_id: null, starts_at: new Date(2029, 11, 13, 19).toISOString(), ends_at: null, location: 'bei Ben', set_code: 'DSK',
    status: 'planned', created_by: 'Ben', can_manage: false, can_answer: true, yes: ['Anna', 'Ben', 'Chris', 'Gustav'], maybe: ['Eli', 'Gerda'], no: ['Dana'], my_answer: 'yes',
    guests: ['Gustav', 'Gerda'], can_prepare: true, tournaments: [],
  };
  await page.route('**/api/v1/me/polls', (route) => json(route, []));
  await page.route('**/api/v1/game-nights/n-1', (route) => json(route, night));
  await page.goto('/termine/abend/n-1');
  await page.getByRole('button', { name: 'Turnier vorbereiten' }).click();
  await page.getByRole('button', { name: 'Turnier anlegen' }).scrollIntoViewIfNeeded();
  await shoot(page, 'termine-turnier');
});

test('Termine: mehrere Gruppen', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/v1/me', (route) =>
    json(route, {
      id: 'u1', email: 'anna@example.org', display_name: 'Anna', favorite_colors: 'UR', locale: 'de', has_passkey: true,
      groups: [{ id: GROUP, name: 'Draft-Runde', role: 'admin', player_id: ME }, { id: 'g-2', name: 'Commander-Kreis', role: 'member', player_id: 'p-x' }],
    }),
  );
  const night = (id: string, group_id: string, day: number, location: string, set_code: string | null, yes: string[]) => ({
    id, group_id, poll_id: 'p-0', starts_at: new Date(2029, 11, day, 19).toISOString(), ends_at: null, location, set_code, status: 'planned', created_by: 'Ben',
    can_manage: false, can_answer: true, yes, maybe: [], no: [], my_answer: 'yes', guests: [], can_prepare: false, tournaments: [],
  });
  const open = samplePoll();
  const missing = { ...open, id: 'p-2', group_id: 'g-2', title: 'Januar-Runde', options: open.options.slice(0, 3).map((o) => ({ ...o, my_answer: null })), voters: open.voters.slice(1, 3), missing: ['Anna', 'Finn', 'Gerda'] };
  await page.route('**/api/v1/me/polls', (route) => json(route, [open, missing]));
  await page.route('**/api/v1/me/game-nights', (route) =>
    json(route, [night('n-1', GROUP, 13, 'bei Ben', 'DSK', ['Anna', 'Ben', 'Chris']), night('n-2', 'g-2', 18, 'bei Gerda', null, ['Anna', 'Gerda', 'Finn', 'Dana'])]),
  );
  await page.goto('/termine');
  await expect(page.getByText('Januar-Runde')).toBeVisible();
  await shoot(page, 'termine-gruppen');
});

test('Termine: Ausgaben', async ({ page }) => {
  await signedIn(page);
  const night = {
    id: 'n-1', group_id: GROUP, poll_id: null, starts_at: new Date(2029, 11, 13, 19).toISOString(), ends_at: null, location: 'bei Ben', set_code: 'DSK', status: 'past', created_by: 'Ben',
    can_manage: false, can_answer: false, yes: ['Anna', 'Ben', 'Gustav'], maybe: [], no: [], my_answer: 'yes', guests: ['Gustav'], can_prepare: false, tournaments: [],
  };
  const p = (key: string, name: string, balance_cents: number, attending = true) => ({ key, name, is_guest: key.startsWith('g:'), attending, balance_cents });
  const e = (id: string, payer: string, kind: string, amount_cents: number, note: string | null, split: string, n: number, can_edit: boolean) => ({
    id, payer, kind, amount_cents, note, split, created_by: 'Ben', created_at: '2029-12-13T22:00:00Z', can_edit, shares: Array.from({ length: n }, (_, i) => ({ person: `x${i}`, value: null, amount_cents: 1 })),
  });
  const overview = {
    game_night_id: 'n-1', me: 'p:anna', can_add: true, total_cents: 11080,
    people: [p('p:anna', 'Anna', -1750), p('p:ben', 'Ben', 4390), p('p:dana', 'Dana', -520), p('g:Gustav', 'Gustav', -2120), p('p:chris', 'Chris', 0, false)],
    expenses: [e('e1', 'p:ben', 'booster', 7200, '12 Booster DSK', 'equal', 4, false), e('e2', 'p:anna', 'food', 2480, 'Pizza', 'exact', 3, true), e('e3', 'p:ben', 'drinks', 1400, null, 'shares', 4, false)],
    transfers: [
      { from_person: 'p:anna', to_person: 'p:ben', amount_cents: 1750, can_settle: true, paypal_url: 'https://paypal.me/BenB/17.50EUR' },
      { from_person: 'p:dana', to_person: 'p:ben', amount_cents: 520, can_settle: false, paypal_url: null },
      { from_person: 'g:Gustav', to_person: 'p:ben', amount_cents: 2120, can_settle: false, paypal_url: null },
    ],
    settlements: [],
  };
  await page.route('**/api/v1/game-nights/n-1', (route) => json(route, night));
  await page.route('**/api/v1/game-nights/n-1/expenses', (route) => json(route, overview));
  await page.route('**/api/v1/me/polls', (route) => json(route, []));
  await page.goto('/termine/abend/n-1/ausgaben');
  await expect(page.locator('.saldo')).toBeVisible();
  await shoot(page, 'ausgaben');
  await page.getByRole('button', { name: 'Ausgabe eintragen' }).click();
  await page.getByRole('button', { name: 'Essen' }).click();
  await page.getByLabel('Betrag in Euro').fill('24,80');
  await page.getByLabel('Wofür').fill('Pizza');
  await page.getByRole('button', { name: 'Beträge' }).click();
  await page.getByLabel('Euro für Du').fill('9,80');
  await page.getByLabel('Euro für Ben').fill('8');
  await page.getByLabel('Euro für Gustav').fill('5');
  await page.getByLabel('Euro für Gustav').blur();
  await shoot(page, 'ausgaben-eintragen');
});

test('Tour durch die App', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/v1/groups/*/tournaments', (route) => json(route, []));
  await page.route('**/api/v1/me/polls', (route) => json(route, []));
  await page.addInitScript(() => {
    (window as { __TOPSTACK_TOUR__?: boolean }).__TOPSTACK_TOUR__ = true;
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Termine');
  await shoot(page, 'tour-termine');
});

test('Tour: Angebot beim Update', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/v1/groups/*/tournaments', (route) => json(route, []));
  await page.route('**/api/v1/me/polls', (route) => json(route, []));
  await page.addInitScript(() => {
    (window as { __TOPSTACK_TOUR__?: boolean }).__TOPSTACK_TOUR__ = true;
    localStorage.setItem('topstack.seenVersion', '1.2.0');
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Tour starten' })).toBeVisible();
  await shoot(page, 'tour-angebot');
});

test('Startseite', async ({ page }) => {
  await signedIn(page);
  await page.clock.setFixedTime(new Date('2027-12-03T20:15:00'));
  await page.route('**/api/v1/me/polls', (route) => json(route, []));
  await page.route('**/api/v1/me/game-nights', (route) => json(route, []));
  await page.route(`**/api/v1/groups/${GROUP}/seasons`, (route) => json(route, [{ id: 's-27', name: '2027', starts_on: '2027-01-01', ends_on: null, current: true }]));
  await page.route(`**/api/v1/groups/${GROUP}/leaderboard*`, (route) => {
    const r = (player_id: string, rank: number, ranking_points: number, elo: number, elo_trend: number[]) => ({
      rank, player_id, display_name: player_id, kind: 'member', tournaments: 5, wins: 1, ranking_points, match_points: 12, avg_match_points: 2.4, elo, elo_matches: 14, elo_trend,
    });
    return json(route, {
      tournaments: 5,
      rows: [
        r('p-dana', 1, 41, 1540, [1500, 1520, 1540]),
        r(ME, 2, 35, 1512, [1488, 1482, 1496, 1490, 1506, 1502, 1514, 1512]),
        r('p-ben', 3, 30, 1495, [1500, 1495]),
        r('p-chris', 4, 22, 1480, [1500, 1480]),
        r('p-eli', 5, 18, 1470, [1500, 1470]),
        r('p-finn', 6, 10, 1460, [1500, 1460]),
      ],
    });
  });
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, (route) =>
    json(route, [{ id: 't-old', set_code: 'DSK', status: 'finished', held_on: '2027-11-27', players: 6, finished_at: '2027-11-27T23:00:00Z' }]),
  );
  await page.route('**/api/v1/tournaments/t-old', (route) =>
    json(route, { id: 't-old', set_code: 'DSK', held_on: '2027-11-27', status: 'finished', standings: [{ display_name: 'Dana', final_place: 1 }] }),
  );
  await page.goto('/');
  await expect(page.getByText('Dana gewinnt')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Deine Saison 2027/ })).toBeVisible();
  await shoot(page, 'startseite');
});

/** Sealed (Phase 7, AP-3): Anna startet ein Sealed, alle sehen den Countdown des Deckbaus. */
function sealedTournament(status: string, extra: Record<string, unknown> = {}) {
  const players: [string, string, string | null][] = [
    [ME, 'Anna', 'UR'],
    ['p-ben', 'Ben', 'G'],
    ['p-chris', 'Chris', null],
    ['p-dana', 'Dana', null],
  ];
  return {
    id: TID,
    group_id: GROUP,
    group_name: 'Draft-Runde',
    set_code: 'DSK',
    format: 'sealed',
    variant: null,
    settings: { boosters: 6, build_minutes: 45, build_started_at: null },
    status,
    held_on: '2026-12-28',
    location: null,
    started_by: ME,
    seating: null,
    entries: players.map(([id, n, colors]) => ({ player_id: id, display_name: n, kind: 'member', status: 'accepted', seat_no: null, colors, is_me: id === ME })),
    my_player_id: ME,
    actions: ['cancel'],
    rounds: [],
    current_round: null,
    open_in_current: 0,
    rounds_left: 0,
    standings: [],
    suggestion: null,
    cancel_vote: null,
    ...extra,
  };
}

test('Sealed: Turnier starten', async ({ page }) => {
  await signedIn(page);
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, (route) => json(route, []));
  await page.route(`**/api/v1/groups/${GROUP}`, (route) => json(route, { id: GROUP, name: 'Draft-Runde', rules: {} }));
  await page.goto('/turnier');
  await page.getByRole('group', { name: 'Turnierart' }).getByRole('button', { name: 'Sealed' }).click();
  await page.getByLabel('Set, z. B. DSK oder Foundations').fill('DSK');
  await shoot(page, 'sealed-start');
});

test('Sealed: Deckbau', async ({ page }) => {
  await signedIn(page);
  const start = new Date('2026-12-28T19:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 6 * 60_000 + 48_000));
  const state = sealedTournament('building', {
    settings: { boosters: 6, build_minutes: 45, build_started_at: start.toISOString() },
    actions: ['report_colors', 'start_round', 'cancel'],
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, state));
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) => json(route, null));
  await page.goto(`/turnier/${TID}`);
  await expect(page.getByTestId('build-clock')).toContainText('38:12');
  await shoot(page, 'sealed-deckbau');
});
