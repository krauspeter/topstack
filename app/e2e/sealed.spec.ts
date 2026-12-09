import { type Page, type Route, expect, test } from '@playwright/test';

/** Sealed und Cube in der App (Phase 7, AP-3) gegen eine nachgebaute API. */
test.use({ serviceWorkers: 'block' });

const GROUP = '0193a000-0000-7000-8000-0000000000bb';
const TID = '0193a000-0000-7000-8000-0000000000s1';
const ME_PLAYER = 'p-dana';
const START = new Date('2026-12-27T19:00:00Z');
/** Deckbau startet eine Minute später; die Uhr steht dann, damit der Countdown genau prüfbar ist. */
const BUILD_AT = new Date(START.getTime() + 60_000);

const ME = {
  id: 'u1',
  email: 'dana@example.org',
  display_name: 'Dana',
  favorite_colors: '',
  locale: 'de',
  has_passkey: true,
  // Gruppenname ohne „Draft“, damit die Suche nach falschem „Draft“ unten greift
  groups: [{ id: GROUP, name: 'Dienstagsrunde', role: 'member', player_id: ME_PLAYER }],
};

const entry = (id: string, name: string, kind: string, colors: string | null = null) => ({
  player_id: id,
  display_name: name,
  kind,
  status: 'accepted',
  seat_no: null,
  colors,
  is_me: id === ME_PLAYER,
});

const match = (extra: Record<string, unknown> = {}) => ({
  id: 'm1',
  player_a_id: ME_PLAYER,
  player_a: 'Dana',
  player_b_id: 'p-ben',
  player_b: 'Ben',
  status: 'scheduled',
  games_a: 0,
  games_b: 0,
  games_drawn: 0,
  version: 0,
  mine: true,
  can_report: true,
  ...extra,
});

const standing = (id: string, name: string, rank: number, extra: Record<string, unknown> = {}) => ({
  player_id: id,
  display_name: name,
  rank,
  played: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  match_points: 0,
  games_won: 0,
  games_lost: 0,
  game_diff: 0,
  needs_roll: false,
  roll: null,
  final_place: null,
  ranking_points: null,
  ...extra,
});

function sealed(status: string, extra: Record<string, unknown> = {}) {
  return {
    id: TID,
    group_id: GROUP,
    group_name: 'Dienstagsrunde',
    set_code: 'DSK',
    format: 'sealed',
    variant: null,
    settings: { boosters: 7, build_minutes: 30, build_started_at: null },
    status,
    held_on: '2026-12-27',
    location: null,
    started_by: ME_PLAYER,
    seating: null,
    entries: [entry(ME_PLAYER, 'Dana', 'member'), entry('p-ben', 'Ben', 'reserved')],
    my_player_id: ME_PLAYER,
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

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockBase(page: Page) {
  await page.route('**/api/v1/me', (route) => json(route, 200, ME));
  await page.routeWebSocket('**/ws**', () => undefined);
  // Vibration mitschreiben (Android-Handy), damit der Test sie sieht
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { __vibrations: unknown[] }).__vibrations = calls;
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p: unknown) => (calls.push(p), true) });
  });
}

/** Kein „Draft“ auf dem Bildschirm, wo ein Sealed läuft (TC-210). */
async function noDraft(page: Page) {
  await expect(page.locator('main')).not.toContainText(/Draft|Plätze|auslosen/);
}

test('Sealed von der Anmeldung bis zur Siegerehrung (TC-210)', async ({ page }) => {
  await mockBase(page);
  await page.clock.install({ time: START });
  let state: Record<string, unknown> | null = null;
  let created: unknown = null;
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, async (route) => {
    if (route.request().method() === 'POST') {
      created = route.request().postDataJSON();
      state = sealed('setup', { actions: ['invite', 'respond', 'start_build', 'cancel'] });
      return json(route, 201, state);
    }
    return json(route, 200, []);
  });
  await page.route(`**/api/v1/groups/${GROUP}/rules`, (route) => json(route, 200, {}));
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) => json(route, 200, null));
  await page.route(`**/api/v1/tournaments/${TID}/build`, async (route) => {
    state = sealed('building', {
      settings: { boosters: 7, build_minutes: 30, build_started_at: BUILD_AT.toISOString() },
      actions: ['report_colors', 'start_round', 'cancel'],
    });
    return json(route, 200, state);
  });
  await page.route(`**/api/v1/tournaments/${TID}/entries/*/colors`, async (route) => {
    const body = route.request().postDataJSON() as { colors: string };
    const s = state as { entries: ReturnType<typeof entry>[] };
    state = { ...s, entries: s.entries.map((e) => (e.player_id === ME_PLAYER ? { ...e, colors: body.colors } : e)) };
    return json(route, 200, state);
  });
  const starts: unknown[] = [];
  await page.route(`**/api/v1/tournaments/${TID}/rounds/next`, async (route) => {
    const body = route.request().postDataJSON() as { confirm: boolean };
    starts.push(body);
    if (!body.confirm) {
      return route.fulfill({
        status: 409,
        contentType: 'application/problem+json',
        body: JSON.stringify({ title: 'Konflikt', status: 409, detail: 'Noch nicht alle haben ihre Farben eingetragen: Ben', code: 'missing_colors', names: ['Ben'] }),
      });
    }
    const s = state as Record<string, unknown>;
    state = {
      ...s,
      status: 'running',
      actions: ['report_colors', 'report_result', 'finish', 'cancel'],
      rounds: [{ number: 1, status: 'running', bye: null, matches: [match()] }],
      current_round: 1,
      open_in_current: 1,
      standings: [standing(ME_PLAYER, 'Dana', 1), standing('p-ben', 'Ben', 1)],
    };
    return json(route, 200, state);
  });
  await page.route(`**/api/v1/tournaments/${TID}/matches/m1/result`, async (route) => {
    const s = state as Record<string, unknown>;
    state = {
      ...s,
      rounds: [{ number: 1, status: 'finished', bye: null, matches: [match({ status: 'finished', games_a: 2, version: 1 })] }],
      open_in_current: 0,
      standings: [
        standing(ME_PLAYER, 'Dana', 1, { played: 1, wins: 1, match_points: 3, games_won: 2 }),
        standing('p-ben', 'Ben', 2, { played: 1, losses: 1, games_lost: 2 }),
      ],
    };
    return json(route, 200, state);
  });
  await page.route(`**/api/v1/tournaments/${TID}/finish`, async (route) => {
    const s = state as Record<string, unknown>;
    state = {
      ...s,
      status: 'finished',
      actions: [],
      current_round: null,
      standings: [
        standing(ME_PLAYER, 'Dana', 1, { played: 1, wins: 1, match_points: 3, final_place: 1, ranking_points: 3 }),
        standing('p-ben', 'Ben', 2, { played: 1, losses: 1, final_place: 2, ranking_points: 1 }),
      ],
      awards: [],
    };
    return json(route, 200, state);
  });

  // Turnier starten: Sealed mit 7 Boostern und 30 Minuten Deckbau
  await page.goto('/turnier');
  const kind = page.getByRole('group', { name: 'Turnierart' });
  await expect(kind.getByRole('button', { name: 'Draft' })).toHaveAttribute('aria-pressed', 'true');
  await kind.getByRole('button', { name: 'Sealed' }).click();
  await expect(page.getByText('Jeder öffnet eigene Booster und baut daraus ein Deck.')).toBeVisible();
  await page.getByLabel('Set, z. B. DSK oder Foundations').fill('DSK');
  const boosters = page.getByRole('group', { name: 'Booster pro Spieler' });
  await expect(boosters.getByRole('button', { name: '6' })).toHaveAttribute('aria-pressed', 'true');
  await boosters.getByRole('button', { name: '7' }).click();
  const build = page.getByRole('group', { name: 'Zeit für den Deckbau' });
  await expect(build.getByRole('button', { name: '45 min' })).toHaveAttribute('aria-pressed', 'true');
  await build.getByRole('button', { name: '30 min' }).click();
  await page.getByRole('button', { name: 'Turnier starten', exact: true }).click();
  await expect.poll(() => created).toEqual({ set_code: 'DSK', format: 'sealed', boosters: 7, build_minutes: 30 });

  // Anmeldung: kein Auslosen, der Starter startet den Deckbau
  await expect(page.getByRole('heading', { name: 'DSK-Sealed' })).toBeVisible();
  await expect(page.getByTestId('sealed-line')).toHaveText('7 Booster pro Spieler · 30 min Deckbau');
  await expect(page.getByRole('button', { name: 'Deckbau starten' })).toHaveClass(/primary/);
  await expect(page.getByText('Kein Auslosen beim Sealed.', { exact: false })).toBeVisible();
  await noDraft(page);

  // Deckbau: großer Countdown für alle, bei 0 vibriert das Handy
  await page.clock.pauseAt(BUILD_AT);
  await page.getByRole('button', { name: 'Deckbau starten' }).click();
  await expect(page.getByText('Deckbau läuft')).toBeVisible();
  const clock = page.getByTestId('build-clock');
  await expect(clock).toContainText('30:00');
  await expect(clock).toContainText('von 30 min');
  await page.clock.fastForward('12:48');
  await expect(clock).toContainText('17:12');
  await expect(page.getByRole('timer', { name: 'Deckbau: noch 17:12' })).toBeVisible();
  await expect(page.locator('.seating, [data-testid="tournament-seats"]')).toHaveCount(0);
  await noDraft(page);
  await page.clock.fastForward('17:20');
  await expect(clock).toContainText('0:00');
  await expect(clock).toContainText('Zeit ist um');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __vibrations: unknown[] }).__vibrations)).toContainEqual([400, 150, 400]);

  // Farben ohne Plätze für alle Zusagen, dann Runde 1 mit Farbwarnung
  await expect(page.getByRole('heading', { name: 'Farben nach dem Deckbau' })).toBeVisible();
  await page.getByRole('group', { name: 'Farben für Dana' }).getByRole('button', { name: 'Grün' }).click();
  await expect(page.getByTestId('colors-missing')).toContainText('Noch 1 von 2 offen');
  await page.getByRole('button', { name: 'Runde 1 starten' }).click();
  const warning = page.getByRole('dialog', { name: 'Warnung' });
  await expect(warning).toContainText('Ben');
  await warning.getByRole('button', { name: 'Trotzdem starten' }).click();
  await expect.poll(() => starts).toEqual([{ confirm: false }, { confirm: true }]);

  // Spielen wie beim Draft und abschließen
  await expect(page.getByRole('heading', { name: 'Runde 1 von 1' })).toBeVisible();
  await page.getByTestId('match').getByRole('button', { name: 'Ergebnis' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ergebnis eintragen' });
  await sheet.getByRole('button', { name: '2:0' }).click();
  await sheet.getByRole('button', { name: 'Ergebnis bestätigen' }).click();
  await page.getByRole('button', { name: 'Turnier abschließen' }).click();
  const ceremony = page.getByTestId('ceremony');
  await expect(ceremony.getByRole('heading', { name: 'Siegerehrung' })).toBeVisible();
  await expect(ceremony.getByRole('list', { name: 'Podest' }).getByRole('listitem').first()).toContainText('Dana');
  await expect(page.getByRole('heading', { name: 'DSK-Sealed' })).toBeVisible();
  await noDraft(page);
});

test('Mitspieler sieht den Deckbau, aber nur der Starter startet ihn', async ({ page }) => {
  await mockBase(page);
  const state = sealed('setup', { started_by: 'p-ben', actions: ['respond', 'cancel'] });
  state.entries = [entry(ME_PLAYER, 'Dana', 'member'), entry('p-ben', 'Ben', 'member')];
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.goto(`/turnier/${TID}`);
  await expect(page.getByRole('heading', { name: 'DSK-Sealed' })).toBeVisible();
  await expect(page.getByText('Gleich startet Ben den Deckbau.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Deckbau starten' })).toHaveCount(0);
});

test('Tisch-Modus zeigt den Countdown des Deckbaus', async ({ page }) => {
  await mockBase(page);
  await page.clock.install({ time: START });
  await page.clock.pauseAt(new Date(START.getTime() + 10 * 60_000));
  const state = sealed('building', {
    settings: { boosters: 6, build_minutes: 45, build_started_at: START.toISOString() },
    actions: ['report_colors', 'start_round', 'cancel'],
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) => json(route, 200, null));
  await page.goto(`/turnier/${TID}/tisch`);
  const arena = page.getByTestId('spectate');
  await expect(arena.getByRole('heading', { name: 'DSK-SEALED' })).toBeVisible();
  await expect(arena).toContainText('Deckbau läuft');
  await expect(arena.getByTestId('build-clock')).toContainText('35:00');
  await expect(arena).not.toContainText(/Draft|Plätze/);
});

test('Cube: Name des Cubes statt Set, Titel „Cube: Name“ (TC-209)', async ({ page }) => {
  await mockBase(page);
  let created: unknown = null;
  let state: Record<string, unknown> | null = null;
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, async (route) => {
    if (route.request().method() === 'POST') {
      created = route.request().postDataJSON();
      state = sealed('setup', {
        set_code: 'Peters Cube',
        format: 'draft',
        variant: 'cube',
        settings: { boosters: null, build_minutes: null, build_started_at: null },
        actions: ['invite', 'respond', 'seat', 'cancel'],
      });
      return json(route, 201, state);
    }
    return json(route, 200, []);
  });
  await page.route(`**/api/v1/groups/${GROUP}/rules`, (route) => json(route, 200, {}));
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.goto('/turnier');
  await page.getByRole('group', { name: 'Turnierart' }).getByRole('button', { name: 'Cube' }).click();
  await expect(page.getByRole('group', { name: 'Booster pro Spieler' })).toHaveCount(0);
  await page.getByLabel('Name des Cubes, z. B. Peters Cube').fill('Peters Cube');
  await page.getByRole('button', { name: 'Turnier starten', exact: true }).click();
  await expect.poll(() => created).toEqual({ set_code: 'Peters Cube', format: 'draft', variant: 'cube' });
  await expect(page.getByRole('heading', { name: 'Cube: Peters Cube' })).toBeVisible();
  // Ablauf wie beim Draft: Plätze auslosen
  await expect(page.getByRole('button', { name: 'Plätze auslosen' })).toBeVisible();
});
