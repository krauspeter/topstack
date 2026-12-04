import { type Page, type Route, expect, test } from '@playwright/test';

/** Life-Tracker für Turnier-Matches gegen eine nachgebaute API (AP-6, ADR-0012). */
test.use({ serviceWorkers: 'block' });

const GROUP = 'g-1';
const TID = 't-1';
const MID = 'm-1';
const PETER = 'p-peter';
const BEN = 'p-ben';

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

type ApiEvent = { id: string; type: string; player_id: string | null; delta?: number; game_id: string; [k: string]: unknown };

const entry = (id: string, name: string, kind: string, seat: number) => ({
  player_id: id,
  display_name: name,
  kind,
  status: 'accepted',
  seat_no: seat,
  colors: 'G',
  is_me: id === PETER,
});

const tournament = {
  id: TID,
  group_id: GROUP,
  group_name: 'Draft-Runde',
  set_code: 'DSK',
  status: 'running',
  held_on: '2026-11-20',
  location: null,
  started_by: PETER,
  seating: { seed: 1, draw: 1 },
  entries: [entry(PETER, 'Peter', 'member', 1), entry(BEN, 'Ben', 'reserved', 2)],
  my_player_id: PETER,
  actions: ['report_result', 'next_round', 'pause', 'finish', 'cancel'],
  rounds: [
    {
      number: 1,
      status: 'running',
      bye: null,
      matches: [
        {
          id: MID,
          player_a_id: PETER,
          player_b_id: BEN,
          player_a: 'Peter',
          player_b: 'Ben',
          status: 'scheduled',
          games_a: 0,
          games_b: 0,
          games_drawn: 0,
          version: 0,
          mine: true,
          can_report: true,
        },
      ],
    },
  ],
  current_round: 1,
  open_in_current: 1,
  rounds_left: 0,
  standings: [],
  suggestion: null,
  cancel_vote: null,
};

const matchInfo = (mode: string, status = 'running', a = 0, b = 0) => ({
  id: MID,
  status,
  tracker_mode: mode,
  games_a: a,
  games_b: b,
  games_drawn: 0,
  version: status === 'finished' ? 1 : 0,
});

function tracker(mode: string, events: ApiEvent[], status = 'running') {
  return {
    tournament_id: TID,
    match: matchInfo(mode, status),
    player_a: { id: PETER, display_name: 'Peter', colors: 'G', kind: 'member' },
    player_b: { id: BEN, display_name: 'Ben', colors: 'R', kind: 'reserved' },
    my_player_id: PETER,
    starting_life: 20,
    time_limit_min: null,
    events,
  };
}

/** Nachgebauter Server: speichert Ereignisse idempotent, zählt Spielsiege wie der echte. */
async function mockServer(page: Page, opts: { mode?: string; initial?: ApiEvent[] } = {}) {
  const server = {
    events: [...(opts.initial ?? [])],
    mode: opts.mode ?? 'shared',
    offline: false,
    batches: 0,
    seats: {} as Record<string, string>,
    rolls: {} as Record<string, number>,
  };
  const lobby = () => ({
    seats: Object.entries(server.seats).map(([player_id, device_id]) => ({
      player_id,
      device_id,
      roll: server.rolls[player_id] ?? null,
    })),
    tie: null,
  });
  const status = () => {
    const ends = server.events.filter((e) => e.type === 'game_end');
    const a = ends.filter((e) => e.player_id === PETER).length;
    const b = ends.filter((e) => e.player_id === BEN).length;
    return matchInfo(server.mode, a >= 2 || b >= 2 ? 'finished' : 'running', a, b);
  };
  await page.route('**/api/v1/me', (route) =>
    json(route, 200, {
      id: 'u1',
      email: 'peter@example.org',
      display_name: 'Peter',
      favorite_colors: '',
      locale: 'de',
      has_passkey: true,
      groups: [{ id: GROUP, name: 'Draft-Runde', role: 'admin', player_id: PETER }],
    }),
  );
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, tournament));
  await page.route(`**/api/v1/tournaments/${TID}/matches/${MID}/tracker`, async (route) => {
    if (server.offline) return route.abort('internetdisconnected');
    if (route.request().method() === 'POST') {
      server.mode = (route.request().postDataJSON() as { mode: string }).mode;
    }
    return json(route, 200, { ...tracker(server.mode, server.events), match: status(), ...lobby() });
  });
  await page.route(`**/api/v1/tournaments/${TID}/matches/${MID}/tracker/seats/**`, async (route) => {
    const url = route.request().url();
    const body = route.request().postDataJSON() as { device_id: string; value?: number };
    const pid = url.split('/seats/')[1].split('/')[0];
    if (url.endsWith('/roll')) server.rolls[pid] = 15; // Server merkt sich den Wurf (hier fest 15)
    else server.seats[pid] = body.device_id;
    return json(route, 200, { ...tracker(server.mode, server.events), match: status(), ...lobby() });
  });
  await page.route(`**/api/v1/tournaments/${TID}/matches/${MID}/events`, async (route) => {
    if (server.offline) return route.abort('internetdisconnected');
    server.batches += 1;
    const { events } = route.request().postDataJSON() as { events: ApiEvent[] };
    const known = new Set(server.events.map((e) => e.id));
    const fresh = events.filter((e) => !known.has(e.id));
    server.events.push(...fresh);
    return json(route, 200, {
      accepted: fresh.map((e) => e.id),
      duplicates: events.filter((e) => known.has(e.id)).map((e) => e.id),
      rejected: [],
      match: status(),
    });
  });
  return server;
}

async function rollAndStart(page: Page) {
  const peter = page.getByRole('button', { name: 'Peter würfelt' });
  const ben = page.getByRole('button', { name: 'Ben würfelt' });
  const start = page.getByRole('button', { name: 'Ich beginne' });
  await expect(async () => {
    if (await peter.isEnabled()) await peter.click();
    if (await ben.isEnabled()) await ben.click();
    await expect(start).toBeEnabled({ timeout: 2500 });
  }).toPass({ timeout: 30_000 });
  await start.click();
  await dismissDnd(page);
}

/** Turnier-Match: Hinweis „Nicht stören“ beim Start wegklicken (AP-13). */
async function dismissDnd(page: Page) {
  await page.getByRole('dialog', { name: 'Nicht stören einschalten?' }).getByRole('button', { name: 'Verstanden' }).click();
}

const lifeOf = (server: { events: ApiEvent[] }, player: string) =>
  server.events.filter((e) => e.type === 'life' && e.player_id === player).reduce((sum, e) => sum + (e.delta ?? 0), 0);

test('Turnier-Match mit einem Handy: Ereignisse und Ergebnis landen auf dem Server', async ({ page }) => {
  const server = await mockServer(page);
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Spielen' }).click();
  await page.getByRole('dialog', { name: 'Match spielen' }).getByRole('button', { name: 'Ein Handy für beide' }).click();
  await expect(page).toHaveURL(/\/$/);
  await rollAndStart(page);
  // Nach „Verstanden“ kommt der Hinweis für dieses Match nicht wieder, auch nicht nach dem Neuladen
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Nicht stören einschalten?' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Ben −1' }).click();
  await page.getByRole('button', { name: 'Ben −1' }).click();
  await expect(page.getByTestId(`life-${BEN}`)).toHaveText('18');
  await expect.poll(() => lifeOf(server, BEN)).toBe(-2);
  await expect(page.getByTestId('sync')).toHaveText('gespeichert');
  expect(server.events.filter((e) => e.type === 'die_roll').length).toBeGreaterThanOrEqual(2);

  const concede = async () => {
    await page.getByRole('button', { name: 'Menü' }).click();
    await page.getByRole('button', { name: 'Ben gibt auf' }).click();
    await page.getByRole('button', { name: 'Ja, Spiel beenden' }).click();
  };
  await concede();
  // Zwischen den Spielen: Lebenspunkte-Kurve von Spiel 1 (AP-10)
  await expect(page.getByRole('figure', { name: 'Spiel 1' }).getByRole('img')).toHaveAttribute('aria-label', /Ben mit 18 Leben/);
  await page.getByRole('button', { name: 'Ich beginne' }).click();
  await concede();

  await expect(page.getByTestId('match-winner')).toHaveText('Peter gewinnt');
  await expect(page.getByTestId('result-saved')).toBeVisible({ timeout: 10_000 });
  const ends = server.events.filter((e) => e.type === 'game_end');
  expect(ends.map((e) => [e.player_id, e.reason])).toEqual([
    [PETER, 'concede'],
    [PETER, 'concede'],
  ]);
  await page.getByRole('button', { name: 'Zurück zum Turnier' }).click();
  await expect(page).toHaveURL(new RegExp(`/turnier/${TID}$`));
});

test('Offline weiterzählen, danach kommt alles an (N-01)', async ({ page }) => {
  const server = await mockServer(page);
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Spielen' }).click();
  await page.getByRole('button', { name: 'Ein Handy für beide' }).click();
  await rollAndStart(page);
  await expect(page.getByTestId('sync')).toHaveText('gespeichert');

  server.offline = true;
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Peter −1' }).click();
  await expect(page.getByTestId(`life-${PETER}`)).toHaveText('15');
  await expect(page.getByTestId('sync')).toHaveText('offline · zählt weiter');

  // Neuladen ohne Netz: Stand und Outbox bleiben auf dem Handy
  await page.reload();
  await expect(page.getByTestId(`life-${PETER}`)).toHaveText('15');

  server.offline = false;
  await expect.poll(() => lifeOf(server, PETER), { timeout: 10_000 }).toBe(-5);
  await expect(page.getByTestId('sync')).toHaveText('gespeichert');
  expect(new Set(server.events.map((e) => e.id)).size).toBe(server.events.length);
});

test('Zweites Handy koppeln: zählt nur den eigenen Spieler und sieht den Gegner (UC-11)', async ({ page }) => {
  const game = 'game-1';
  const other = (id: string, type: string, player: string | null, seq: number, extra = {}) => ({
    id,
    game_id: game,
    type,
    player_id: player,
    device_id: 'handy-ben',
    seq,
    client_ts: `2026-11-20T19:00:0${seq}Z`,
    source: 'app',
    ...extra,
  });
  const server = await mockServer(page, { mode: 'dual', initial: [other('e1', 'game_start', BEN, 1)] });
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Spielen' }).click();
  await dismissDnd(page);
  // Spiel läuft schon: kein Modus wählen, Peter zählt automatisch sich selbst
  await expect(page.getByTestId('score')).toContainText('Spiel 1');
  await expect(page.getByRole('button', { name: 'Ben −1' })).toHaveCount(0);
  // Gegner oben und richtig herum, eigene Lebenspunkte unten
  const halves = page.locator('.table > .half');
  await expect(halves.first()).toHaveAttribute('data-testid', `half-${BEN}`);
  await expect(halves.first()).not.toHaveClass(/flipped/);
  await expect(halves.last()).toHaveAttribute('data-testid', `half-${PETER}`);
  expect(Object.keys(server.seats)).toEqual([PETER]);
  await page.getByRole('button', { name: 'Peter −1' }).click();
  await expect.poll(() => lifeOf(server, PETER)).toBe(-1);

  // Ben zählt auf seinem Handy, dieses Handy holt es sich vom Server
  server.events.push(other('e2', 'life', BEN, 2, { delta: -3 }));
  await expect(page.getByTestId(`life-${BEN}`)).toHaveText('17', { timeout: 6000 });
  await page.getByRole('button', { name: 'Menü' }).click();
  await expect(page.getByRole('button', { name: 'Peter gibt auf' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ben gibt auf' })).toHaveCount(0);
});

test('Jeder sein Handy: warten auf den Gegner, nur den eigenen W20 würfeln', async ({ page }) => {
  const server = await mockServer(page, { mode: 'shared' });
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Spielen' }).click();
  await page.getByRole('button', { name: 'Jeder sein eigenes Handy' }).click();

  // Peter spielt selbst mit und zählt automatisch sich; Ben ist noch nicht da
  await expect(page.getByTestId('opponent-status')).toContainText('Warte auf Ben');
  await expect(page.getByRole('button', { name: 'Peter würfelt' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Ben würfelt' })).toHaveCount(0);
  await expect(page.getByTestId('half-opponent')).not.toHaveClass(/flipped/);
  expect(server.seats[PETER]).toBeTruthy();

  // Ben öffnet das Match auf seinem Handy
  server.seats[BEN] = 'handy-ben';
  await expect(page.getByTestId('opponent-status')).toContainText('Ben ist da', { timeout: 6000 });
  await page.getByRole('button', { name: 'Peter würfelt' }).click();
  await expect(page.getByTestId(`roll-${PETER}`)).toHaveText('15');
  await expect(page.getByText('Warte auf den Wurf des Gegners')).toBeVisible();

  // Ben würfelt auf seinem Handy niedriger: Peter entscheidet
  server.rolls[BEN] = 4;
  await expect(page.getByTestId(`roll-${BEN}`)).toHaveText('4', { timeout: 6000 });
  // Beide Würfel gleich aufgebaut, auch beim Gegner: Zahl waagrecht mittig, senkrecht in der
  // Dreiecksfläche knapp unter der Mitte (Design „Spielbrett“)
  const drops: number[] = [];
  for (const id of [BEN, PETER]) {
    const num = await page.getByTestId(`roll-${id}`).boundingBox();
    const die = await page.getByTestId(`roll-${id}`).locator('..').boundingBox();
    expect(num && die).toBeTruthy();
    if (!num || !die) continue;
    expect(Math.abs(num.x + num.width / 2 - (die.x + die.width / 2))).toBeLessThan(4);
    const drop = num.y + num.height / 2 - (die.y + die.height / 2);
    expect(drop).toBeGreaterThanOrEqual(0);
    expect(drop).toBeLessThan(14);
    drops.push(drop);
    expect(die.width).toBeCloseTo(200, 0);
  }
  expect(Math.abs(drops[0] - drops[1])).toBeLessThan(1);
  await page.getByRole('button', { name: 'Ich beginne' }).click();
  await expect(page.getByTestId('score')).toContainText('Spiel 1');
  // Gleiche Uhrzeit, Reihenfolge in der Outbox beliebig; der Server sortiert selbst
  await expect
    .poll(() => server.events.map((e) => `${e.type} ${e.player_id} ${e.value ?? '-'}`).sort())
    .toEqual([`die_roll ${BEN} 4`, `die_roll ${PETER} 15`, `game_start ${PETER} -`]);
  await expect(page.locator('.table > .half').first()).toHaveAttribute('data-testid', `half-${BEN}`);
});

test('Jeder sein Handy: Platz schon belegt, auf dieses Handy übernehmen', async ({ page }) => {
  const server = await mockServer(page, { mode: 'dual' });
  // Alter Platz von einem anderen Handy; die Nachbildung lehnt ohne force ab
  server.seats[PETER] = 'altes-handy';
  await page.route(`**/api/v1/tournaments/${TID}/matches/${MID}/tracker/seats/${PETER}`, async (route) => {
    const body = route.request().postDataJSON() as { device_id: string; force?: boolean };
    if (!body.force) {
      return route.fulfill({
        status: 409,
        contentType: 'application/problem+json',
        body: JSON.stringify({ status: 409, title: 'Konflikt', detail: 'Für diesen Spieler zählt schon ein anderes Handy.' }),
      });
    }
    server.seats[PETER] = body.device_id;
    return route.fallback();
  });
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Spielen' }).click();
  await page.getByRole('button', { name: 'Jeder sein eigenes Handy' }).click();
  await expect(page.getByTestId('seat-taken')).toContainText('Für Peter zählt schon ein anderes Handy.');
  await page.getByRole('button', { name: 'Auf dieses Handy übernehmen' }).click();
  await expect(page.getByTestId('opponent-status')).toContainText('Warte auf Ben');
  expect(server.seats[PETER]).not.toBe('altes-handy');
});

test('Hinweis „Nicht stören“ beim Turnier-Match, „Nicht mehr zeigen“ gilt fürs Gerät (AP-13)', async ({ page }) => {
  await mockServer(page);
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Spielen' }).click();
  await page.getByRole('button', { name: 'Ein Handy für beide' }).click();
  const peter = page.getByRole('button', { name: 'Peter würfelt' });
  const ben = page.getByRole('button', { name: 'Ben würfelt' });
  const start = page.getByRole('button', { name: 'Ich beginne' });
  await expect(async () => {
    if (await peter.isEnabled()) await peter.click();
    if (await ben.isEnabled()) await ben.click();
    await expect(start).toBeEnabled({ timeout: 2500 });
  }).toPass({ timeout: 30_000 });
  await start.click();

  const hint = page.getByRole('dialog', { name: 'Nicht stören einschalten?' });
  await expect(hint).toContainText('TopStack schickt dir während des Matches nichts.');
  await expect(hint.getByRole('listitem')).toHaveCount(2);
  await hint.getByRole('button', { name: 'Nicht mehr zeigen' }).click();
  await expect(hint).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('topstack.dnd-hint'))).toBe('off');
  // Oben bleibt ein Streifen ohne Tasten für Banner anderer Apps
  const top = await page.locator('.table > .half').first().boundingBox();
  const minus = await page.getByRole('button', { name: 'Peter −1' }).boundingBox();
  const plus = await page.getByRole('button', { name: 'Peter +1' }).boundingBox();
  expect(top && minus && plus).toBeTruthy();
  if (top && minus && plus) {
    // Obere Hälfte ist gedreht: Peter sitzt oben, seine Tasten beginnen erst unter dem Streifen
    expect(Math.min(minus.y, plus.y)).toBeGreaterThanOrEqual(top.y + 60);
  }
});
