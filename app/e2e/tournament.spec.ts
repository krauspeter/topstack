import { type Page, type Route, expect, test } from '@playwright/test';

/** Turnier vorbereiten gegen eine nachgebaute API (AP-4). */
test.use({ serviceWorkers: 'block' });

const GROUP = '0193a000-0000-7000-8000-0000000000aa';
const TID = '0193a000-0000-7000-8000-0000000000t1';
const ME_PLAYER = 'p-peter';

const ME = {
  id: 'u1',
  email: 'peter@example.org',
  display_name: 'Peter',
  favorite_colors: '',
  locale: 'de',
  has_passkey: true,
  groups: [{ id: GROUP, name: 'Draft-Runde', role: 'admin', player_id: ME_PLAYER }],
};

type Entry = {
  player_id: string;
  display_name: string;
  kind: string;
  status: string;
  seat_no: number | null;
  colors: string | null;
  is_me: boolean;
};

function tournament(status: string, entries: Entry[], extra: Record<string, unknown> = {}) {
  const actions =
    status === 'setup' ? ['invite', 'respond', 'seat', 'cancel'] : status === 'seated' ? ['seat', 'start_draft', 'cancel'] : ['cancel'];
  return {
    id: TID,
    group_id: GROUP,
    group_name: 'Draft-Runde',
    set_code: 'DSK',
    status,
    held_on: '2026-11-20',
    location: null,
    started_by: ME_PLAYER,
    seating: null,
    entries,
    my_player_id: ME_PLAYER,
    actions,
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

const entry = (id: string, name: string, kind = 'reserved', seat: number | null = null): Entry => ({
  player_id: id,
  display_name: name,
  kind,
  status: 'accepted',
  seat_no: seat,
  colors: null,
  is_me: id === ME_PLAYER,
});

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockBase(page: Page) {
  await page.route('**/api/v1/me', (route) => json(route, 200, ME));
}

test('Turnier starten', async ({ page }) => {
  await mockBase(page);
  let started: unknown = null;
  let current: unknown = null;
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, async (route) => {
    if (route.request().method() === 'POST') {
      started = route.request().postDataJSON();
      current = { ...tournament('setup', [entry(ME_PLAYER, 'Peter', 'member')]), set_code: 'Mirrodin Besieged' };
      return json(route, 201, current);
    }
    return json(route, 200, []);
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, current));

  await page.goto('/');
  await page.getByRole('button', { name: 'Turnier', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Turniere' })).toBeVisible();
  await page.getByLabel(/Name des Drafts/).fill('Mirrodin Besieged');
  await page.getByRole('button', { name: 'Turnier starten', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mirrodin Besieged' })).toBeVisible();
  await expect(page.getByText('Anmeldung offen')).toBeVisible();
  expect(started).toEqual({ set_code: 'Mirrodin Besieged' });
});

test('Spieler hinzufügen, Gäste-QR-Code, auslosen', async ({ page }) => {
  await mockBase(page);
  let state = tournament('setup', [entry(ME_PLAYER, 'Peter', 'member')]);
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/groups/${GROUP}/players`, (route) =>
    json(route, 200, [
      { id: 'p-ben', display_name: 'Ben', kind: 'reserved', is_me: false },
      { id: 'p-chris', display_name: 'Chris', kind: 'reserved', is_me: false },
      { id: ME_PLAYER, display_name: 'Peter', kind: 'member', is_me: true },
    ]),
  );
  let invited: unknown = null;
  await page.route(`**/api/v1/tournaments/${TID}/entries`, async (route) => {
    invited = route.request().postDataJSON();
    state = tournament('setup', [entry('p-ben', 'Ben'), entry('p-chris', 'Chris'), entry(ME_PLAYER, 'Peter', 'member')]);
    return json(route, 200, state);
  });
  await page.route(`**/api/v1/tournaments/${TID}/guest-link`, (route) =>
    json(route, 201, { token: 'gasttoken', url: 'https://topstack.win/gast/gasttoken', expires_at: '2026-11-21T08:00:00Z' }),
  );
  await page.route(`**/api/v1/tournaments/${TID}/seating`, async (route) => {
    state = tournament(
      'seated',
      [entry('p-chris', 'Chris', 'reserved', 1), entry(ME_PLAYER, 'Peter', 'member', 2), entry('p-ben', 'Ben', 'reserved', 3)],
      { seating: { seed: 12345, draw: 1 } },
    );
    return json(route, 200, state);
  });

  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Spieler hinzufügen' }).click();
  const group = page.getByRole('group', { name: 'Spieler der Gruppe' });
  await group.getByRole('button', { name: /Ben/ }).click();
  await group.getByRole('button', { name: /Chris/ }).click();
  await page.getByRole('button', { name: '2 hinzufügen' }).click();
  await expect(page.getByRole('list', { name: 'Teilnehmer' }).getByRole('listitem')).toHaveCount(3);
  expect(invited).toEqual({ player_ids: ['p-ben', 'p-chris'] });

  await page.getByRole('button', { name: 'Gäste-QR-Code zeigen' }).click();
  await expect(page.getByRole('img', { name: 'QR-Code für Gäste' })).toBeVisible();
  await expect(page.getByText('https://topstack.win/gast/gasttoken')).toBeVisible();

  await page.getByRole('button', { name: 'Plätze auslosen' }).click();
  await expect(page.getByTestId('tournament-seats')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('tournament-seats').getByRole('listitem')).toHaveText([
    'Chris gibt an Peter',
    'Peter gibt an Ben',
    'Ben gibt an Chris',
  ]);
  await expect(page.getByRole('button', { name: 'Draft beginnen' })).toBeVisible();
  // Farben erst beim Deckbau, also nach Draftbeginn
  await expect(page.getByRole('list', { name: 'Farben' })).toHaveCount(0);
  await expect(page.getByText('Die Farben trägt jeder nach dem Draft beim Deckbau ein.')).toBeVisible();
});

test('Farben melden, auch für Spieler ohne Konto', async ({ page }) => {
  await mockBase(page);
  let state = {
    ...tournament('drafting', [entry(ME_PLAYER, 'Peter', 'member', 1), entry('p-ben', 'Ben', 'reserved', 2)], {
      seating: { seed: 1, draw: 1 },
    }),
    actions: ['report_colors', 'cancel'],
  };
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  const reported: Record<string, unknown> = {};
  await page.route(`**/api/v1/tournaments/${TID}/entries/*/colors`, async (route) => {
    const pid = route.request().url().split('/entries/')[1].split('/')[0];
    const body = route.request().postDataJSON() as { colors: string };
    reported[pid] = body;
    state = {
      ...state,
      entries: state.entries.map((e) => (e.player_id === pid ? { ...e, colors: body.colors } : e)),
    };
    return json(route, 200, state);
  });

  await page.goto(`/turnier/${TID}`);
  await page.getByRole('group', { name: 'Farben für Peter' }).getByRole('button', { name: 'Rot' }).click();
  await expect(page.getByRole('img', { name: 'Rot' })).toBeVisible();
  await page.getByRole('group', { name: 'Farben für Ben' }).getByRole('button', { name: 'Farblos' }).click();
  await expect(page.getByRole('list', { name: 'Farben' })).toContainText('Farblos');
  expect(reported).toEqual({ [ME_PLAYER]: { colors: 'R' }, 'p-ben': { colors: '' } });
});

test('Turnier abbrechen mit Bestätigung', async ({ page }) => {
  await mockBase(page);
  let state = tournament('setup', [entry(ME_PLAYER, 'Peter', 'member')]);
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/tournaments/${TID}/cancel`, async (route) => {
    state = tournament('cancelled', state.entries);
    return json(route, 200, state);
  });
  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Turnier abbrechen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ja, abbrechen' }).click();
  await expect(page.getByText('Dieses Turnier wurde abgebrochen und zählt nicht.')).toBeVisible();
});

test('Abgebrochenes Turnier löschen', async ({ page }) => {
  await mockBase(page);
  const state = { ...tournament('cancelled', [entry(ME_PLAYER, 'Peter', 'member')]), actions: ['delete'] };
  let deleted = false;
  await page.route(`**/api/v1/tournaments/${TID}`, async (route) => {
    if (route.request().method() === 'DELETE') {
      deleted = true;
      return route.fulfill({ status: 204 });
    }
    return json(route, 200, state);
  });
  await page.route(`**/api/v1/groups/${GROUP}/tournaments`, (route) => json(route, 200, []));
  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Turnier löschen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ja, löschen' }).click();
  await expect(page).toHaveURL(/\/turnier$/);
  expect(deleted).toBe(true);
});

test('Farbzeilen sehen gleich aus, egal wie viele Farben, und nichts ist breiter als der Bildschirm', async ({ page }) => {
  await mockBase(page);
  const long = 'Maximilian-Alexander';
  const state = tournament(
    'drafting',
    [
      { ...entry(ME_PLAYER, 'Peter', 'member', 1), colors: 'G' },
      { ...entry('p-max', long, 'reserved', 2), colors: 'BRG' },
      entry('p-sebastian', 'Sebastian', 'reserved', 3),
    ],
    { seating: { seed: 7, draw: 1 }, set_code: 'Mirrodin Besieged XL', actions: ['report_colors', 'cancel'] },
  );
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.goto(`/turnier/${TID}`);
  const rows = page.getByRole('list', { name: 'Farben' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  const heights = await rows.evaluateAll((items) => items.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1); // eine, drei oder keine Farbe: gleiche Höhe
  await expect(page.getByRole('heading', { name: 'Mirrodin Besieged XL' })).toBeVisible();
  // Kein Element ragt über den rechten Rand hinaus (sonst lässt sich die Seite seitlich schieben)
  const tooWide = await page.evaluate(() =>
    [...document.querySelectorAll('main *')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .map((el) => el.tagName + '.' + el.className),
  );
  expect(tooWide).toEqual([]);
});

test('Gast meldet sich per QR-Code an', async ({ page }) => {
  await page.route('**/api/v1/me', (route) => json(route, 401, { status: 401 }));
  await page.route('**/api/v1/guest/gasttoken', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ display_name: 'Gina' });
      return json(route, 201, { tournament_id: TID, player_id: 'p-gina', display_name: 'Gina' });
    }
    return json(route, 200, { group_name: 'Draft-Runde', set_code: 'DSK', open: true });
  });
  await page.goto('/gast/gasttoken');
  await expect(page.getByRole('heading', { name: 'Turnier DSK · Draft-Runde' })).toBeVisible();
  await page.getByLabel('Dein Name').fill('Gina');
  await page.getByRole('button', { name: 'Als Gast mitspielen' }).click();
  await expect(page.getByRole('status')).toContainText('Du bist dabei, Gina!');
});

// ---------------------------------------------------------------------------
// Turnier spielen (AP-5)
// ---------------------------------------------------------------------------

const PLAYERS = [
  { ...entry(ME_PLAYER, 'Peter', 'member', 1), colors: 'G' },
  entry('p-ben', 'Ben', 'reserved', 2),
  { ...entry('p-chris', 'Chris', 'reserved', 3), colors: 'UB' },
];

const match = (id: string, a: [string, string], b: [string, string], extra: Record<string, unknown> = {}) => ({
  id,
  player_a_id: a[0],
  player_a: a[1],
  player_b_id: b[0],
  player_b: b[1],
  status: 'scheduled',
  games_a: 0,
  games_b: 0,
  games_drawn: 0,
  version: 0,
  mine: a[0] === ME_PLAYER || b[0] === ME_PLAYER,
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

const PETER: [string, string] = [ME_PLAYER, 'Peter'];
const BEN: [string, string] = ['p-ben', 'Ben'];
const CHRIS: [string, string] = ['p-chris', 'Chris'];

function runningState(first: Record<string, unknown> = {}, standings = [standing(ME_PLAYER, 'Peter', 1), standing('p-ben', 'Ben', 1), standing('p-chris', 'Chris', 1)]) {
  return tournament('running', PLAYERS, {
    seating: { seed: 1, draw: 1 },
    actions: ['report_colors', 'next_round', 'report_result', 'pause', 'finish', 'cancel', 'request_cancel'],
    rounds: [
      { number: 1, status: 'running', bye: 'Chris', matches: [match('m1', PETER, BEN, first)] },
      { number: 2, status: 'planned', bye: 'Ben', matches: [match('m2', PETER, CHRIS)] },
      { number: 3, status: 'planned', bye: 'Peter', matches: [match('m3', BEN, CHRIS)] },
    ],
    current_round: 1,
    open_in_current: first.status === 'finished' ? 0 : 1,
    rounds_left: 2,
    standings,
  });
}

test('Runde 1 mit Warnung starten und Ergebnis eintragen', async ({ page }) => {
  await mockBase(page);
  let state: Record<string, unknown> = tournament('drafting', PLAYERS, {
    seating: { seed: 1, draw: 1 },
    actions: ['report_colors', 'start_round', 'cancel'],
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  const starts: unknown[] = [];
  await page.route(`**/api/v1/tournaments/${TID}/rounds/next`, async (route) => {
    const body = route.request().postDataJSON() as { confirm: boolean };
    starts.push(body);
    if (!body.confirm) {
      return route.fulfill({
        status: 409,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Konflikt',
          status: 409,
          detail: 'Noch nicht alle haben ihre Farben eingetragen: Ben',
          code: 'missing_colors',
          names: ['Ben'],
        }),
      });
    }
    state = runningState();
    return json(route, 200, state);
  });
  let reported: unknown = null;
  await page.route(`**/api/v1/tournaments/${TID}/matches/m1/result`, async (route) => {
    reported = route.request().postDataJSON();
    state = runningState({ status: 'finished', games_a: 2, games_b: 1, version: 1 }, [
      standing(ME_PLAYER, 'Peter', 1, { played: 1, wins: 1, match_points: 3, games_won: 2, games_lost: 1 }),
      standing('p-chris', 'Chris', 2),
      standing('p-ben', 'Ben', 3, { played: 1, losses: 1, games_won: 1, games_lost: 2 }),
    ]);
    return json(route, 200, state);
  });

  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Runde 1 starten' }).click();
  const warning = page.getByRole('dialog', { name: 'Warnung' });
  await expect(warning).toContainText('Ben');
  await warning.getByRole('button', { name: 'Trotzdem starten' }).click();
  await expect(page.getByRole('heading', { name: 'Runde 1 von 3' })).toBeVisible();
  await expect(page.getByText('Diese Runde pausiert Chris.')).toBeVisible();
  expect(starts).toEqual([{ confirm: false }, { confirm: true }]);

  await page.getByTestId('match').getByRole('button', { name: 'Ergebnis' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ergebnis eintragen' });
  await sheet.getByRole('button', { name: '2:1' }).click();
  await expect(sheet.getByTestId('verdict')).toHaveText('Peter gewinnt');
  await sheet.getByRole('button', { name: 'Ergebnis bestätigen' }).click();
  expect(reported).toEqual({ games_a: 2, games_b: 1, games_drawn: 0 });
  await expect(page.getByTestId('match').first()).toContainText('2 : 1');
  const table = page.getByRole('table', { name: 'Turniertabelle' });
  await expect(table.getByRole('row').nth(1)).toContainText('Peter');
  await expect(page.getByRole('button', { name: 'Runde 2 starten' })).toBeVisible();
});

test('Ergebnis korrigieren schickt die Version mit', async ({ page }) => {
  await mockBase(page);
  const state = runningState({ status: 'finished', games_a: 2, games_b: 0, version: 3 });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  let body: unknown = null;
  await page.route(`**/api/v1/tournaments/${TID}/matches/m1/result`, async (route) => {
    body = route.request().postDataJSON();
    return json(route, 200, state);
  });
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('match').getByRole('button', { name: 'Ändern' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ergebnis eintragen' });
  await expect(sheet.getByRole('button', { name: 'Korrektur speichern' })).toBeDisabled();
  await sheet.getByRole('button', { name: '1:1' }).click();
  await expect(sheet.getByTestId('verdict')).toHaveText('Unentschieden');
  await sheet.getByRole('button', { name: 'Korrektur speichern' }).click();
  await expect.poll(() => body).toEqual({ games_a: 1, games_b: 1, games_drawn: 0, version: 3 });
});

test('Siegerehrung nach dem Abschluss', async ({ page }) => {
  await mockBase(page);
  const done = (id: string, name: string, place: number, points: number, rp: number) =>
    standing(id, name, place, { final_place: place, match_points: points, ranking_points: rp, played: 2 });
  const state = tournament('finished', PLAYERS, {
    actions: [],
    rounds: [{ number: 1, status: 'finished', bye: null, matches: [match('m1', PETER, BEN, { status: 'finished', games_a: 2 })] }],
    standings: [
      { ...done(ME_PLAYER, 'Maximilian', 1, 6, 5), avatar: 'preset:drache' },
      done('p-chris', 'Christopher', 2, 3, 3),
      done('p-ben', 'Sebastian', 3, 0, 1),
    ],
    awards: [
      { kind: 'phoenix', player_id: ME_PLAYER, display_name: 'Maximilian', details: { low: 3 } },
      { kind: 'marathon', player_id: 'p-chris', display_name: 'Christopher', details: { seconds: 2460, with: 'Sebastian' } },
      { kind: 'marathon', player_id: 'p-ben', display_name: 'Sebastian', details: { seconds: 2460, with: 'Christopher' } },
    ],
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  // Schmales Handy und lange Namen (Feedback #203)
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/turnier/${TID}`);
  const ceremony = page.getByTestId('ceremony');
  await expect(ceremony.getByRole('heading', { name: 'Siegerehrung' })).toBeVisible();
  const podium = ceremony.getByRole('list', { name: 'Podest' });
  await expect(podium.getByRole('listitem')).toHaveCount(3);
  await expect(podium.getByRole('listitem').first()).toContainText('Maximilian');
  // Profilbilder auf dem Podest: Wesen beim Sieger, Initialen bei den anderen (AP-15)
  await expect(ceremony.getByRole('img', { name: 'Maximilian: Drache' })).toBeVisible();
  await expect(ceremony.locator('.avatar.initials')).toHaveCount(2);
  // Namen in Textgröße, nicht in der Größe der Tasten des Life-Trackers (Klasse „step“ kollidierte)
  const nameSize = await podium.getByText('Christopher').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(nameSize).toBeLessThan(20);
  await expect(podium.getByRole('listitem').first()).toContainText('gewinnt das Turnier');
  await expect(podium.getByRole('listitem').first()).toContainText('+5 Ranglistenpunkte');
  // Design „Spielbrett“: Sieger groß oben, Platz 2 und 3 nebeneinander darunter, alles im Bild
  const box = async (i: number) => (await podium.getByRole('listitem').nth(i).boundingBox())!;
  expect((await box(0)).y + (await box(0)).height).toBeLessThanOrEqual((await box(1)).y);
  expect((await box(1)).x).toBeLessThan((await box(2)).x);
  expect((await box(1)).y).toBe((await box(2)).y);
  const winner = (await podium.getByText('Maximilian').boundingBox())!;
  expect(winner.x).toBeGreaterThanOrEqual(0);
  expect(winner.x + winner.width).toBeLessThanOrEqual(360);
  // Awards des Abends (AP-9): Medaillen mit Begründung, gleiche Awards zusammengefasst
  const awards = ceremony.getByRole('region', { name: 'Awards des Abends' });
  await expect(awards.getByRole('listitem')).toHaveCount(2);
  await expect(awards.getByRole('listitem', { name: 'Phönix: Maximilian' })).toContainText('von 3 Leben zurück');
  await expect(awards.getByRole('listitem', { name: 'Marathon: Christopher und Sebastian' })).toContainText('41 min');
  await expect(page.getByRole('heading', { name: 'Endstand' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ergebnis' })).toHaveCount(0);
});

test('Siegerehrung: Unterlängen im Siegernamen stoßen nicht an die Zeile darunter', async ({ page }) => {
  await mockBase(page);
  const done = (id: string, name: string, place: number) => standing(id, name, place, { final_place: place, match_points: 3, ranking_points: 3, played: 2 });
  const state = tournament('finished', PLAYERS, {
    actions: [],
    rounds: [{ number: 1, status: 'finished', bye: null, matches: [match('m1', PETER, BEN, { status: 'finished', games_a: 2 })] }],
    standings: [done(ME_PLAYER, 'Peggy Gray', 1), done('p-chris', 'Gregory', 2), done('p-ben', 'Yvonne', 3)],
    awards: [],
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  for (const width of [360, 412]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/turnier/${TID}`);
    const winner = page.getByTestId('ceremony').getByRole('listitem').first();
    await expect(winner).toContainText('gewinnt das Turnier');
    // Textrahmen samt Unterlängen (g, y), nicht nur die Zeilenhöhe
    const [name, line] = await winner.evaluate((li) =>
      ['.winner-name', '.winner-line'].map((sel) => {
        const range = document.createRange();
        range.selectNodeContents(li.querySelector(sel)!);
        const r = range.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      }),
    );
    expect(name.bottom).toBeLessThanOrEqual(line.top);
  }
});

test('Abbruch per Abstimmung bestätigen', async ({ page }) => {
  await mockBase(page);
  let state: Record<string, unknown> = {
    ...runningState(),
    actions: ['report_result', 'next_round', 'pause', 'finish', 'vote_cancel'],
    cancel_vote: { requested_by: 'Anna', confirmed: 1, required: 3, participants: 4, i_voted: false, voters: ['p-anna'] },
  };
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/tournaments/${TID}/cancel-request/vote`, async (route) => {
    expect(route.request().method()).toBe('PUT');
    state = { ...state, cancel_vote: { requested_by: 'Anna', confirmed: 2, required: 3, participants: 4, i_voted: true, voters: ['p-anna', ME_PLAYER] } };
    return json(route, 200, state);
  });
  await page.goto(`/turnier/${TID}`);
  const vote = page.getByTestId('cancel-vote');
  await expect(vote).toContainText('Anna möchte das Turnier abbrechen. 1 von 4 haben bestätigt, nötig sind 3.');
  await vote.getByRole('button', { name: 'Abbruch bestätigen' }).click();
  await expect(vote).toContainText('2 von 4');
  await expect(vote.getByRole('button', { name: 'Bestätigung zurücknehmen' })).toBeVisible();
});

test('Starter bestätigt den Abbruch für Spieler ohne Konto', async ({ page }) => {
  await mockBase(page);
  const vote = (voters: string[]) => ({ requested_by: 'Peter', confirmed: voters.length, required: 2, participants: 3, i_voted: true, voters });
  let state: Record<string, unknown> = { ...runningState(), cancel_vote: vote([ME_PLAYER]) };
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  const calls: string[] = [];
  await page.route(`**/api/v1/tournaments/${TID}/cancel-request/votes/*`, async (route) => {
    calls.push(`${route.request().method()} ${route.request().url().split('/votes/')[1]}`);
    state = { ...state, status: 'cancelled', cancel_vote: null, rounds: [], actions: ['delete'] };
    return json(route, 200, state);
  });
  await page.goto(`/turnier/${TID}`);
  const group = page.getByRole('group', { name: 'Bestätigen für' });
  await expect(group.getByRole('button')).toHaveText(['Ben', 'Chris']); // Peter stimmt selbst ab
  await group.getByRole('button', { name: 'Ben' }).click();
  await expect(page.getByText('Dieses Turnier wurde abgebrochen und zählt nicht.')).toBeVisible();
  expect(calls).toEqual(['PUT p-ben']);
});

test('Spieler hinzufügen passt auf ein schmales Handy (360 px)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockBase(page);
  const state = tournament('setup', [entry(ME_PLAYER, 'Peter', 'member')], { set_code: 'Test' });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/groups/${GROUP}/players`, (route) =>
    json(
      route,
      200,
      ['Andreas', 'Max', 'Sebastian', 'Yannick'].map((name) => ({
        id: `p-${name}`,
        display_name: name,
        kind: 'reserved',
        is_me: false,
      })),
    ),
  );
  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Spieler hinzufügen' }).click();
  await expect(page.getByPlaceholder('Neuer Spieler ohne Konto')).toBeVisible();
  const tooWide = await page.evaluate(() =>
    [...document.querySelectorAll('main *')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .map((el) => `${el.tagName}.${el.className} ${(el.textContent ?? '').slice(0, 30)}`),
  );
  expect(tooWide).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

/* ---------- Zuschauer-Link (Phase 5, AP-7) ---------- */

test('Zuschauer-Link: QR-Code zeigen und sperren', async ({ page }) => {
  await mockBase(page);
  await page.addInitScript(() => {
    delete (window as unknown as { PresentationRequest?: unknown }).PresentationRequest;
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, runningState()));
  const calls: string[] = [];
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) => {
    calls.push(route.request().method());
    if (route.request().method() === 'DELETE') return route.fulfill({ status: 204 });
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(6, 0, 0, 0);
    return json(route, 201, {
      token: 'zuschau123',
      url: 'https://topstack.win/zuschauen/zuschau123',
      expires_at: tomorrow.toISOString(),
      can_revoke: true,
    });
  });

  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Zuschauer-Link' }).click();
  const share = page.getByRole('region', { name: 'Zuschauer-Link' });
  await expect(share.getByRole('img', { name: 'QR-Code für Zuschauer' })).toBeVisible();
  await expect(share.getByText('Gültig bis morgen 06:00. Ohne Anmeldung, nur ansehen.')).toBeVisible();
  await expect(share.getByText('https://topstack.win/zuschauen/zuschau123')).toBeVisible();

  // Browser ohne Streamen: sagt es und zeigt die anderen Wege
  await share.getByRole('button', { name: 'Auf Fernseher zeigen' }).click();
  await expect(share.getByTestId('cast-result')).toHaveText('Dieser Browser kann nicht direkt streamen. Nimm einen der Wege unten.');
  const help = share.getByRole('note', { name: 'Auf den Fernseher bringen' });
  await expect(help).toContainText('„Streamen …“');
  await expect(help).toContainText('„Bildschirm übertragen“');
  await expect(help).toContainText('Bildschirmsynchronisierung');

  await share.getByRole('button', { name: 'Link sperren' }).click();
  await share.getByRole('button', { name: 'Sperren', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Zuschauer-Link gesperrt');
  expect(calls).toEqual(['POST', 'DELETE']);
});

test('Zuschauer ohne Konto: Handy hochkant und Arena quer (TC-155)', async ({ page }) => {
  const live = runningState({ status: 'running', game_no: 2, life_a: 4, life_b: 13, games_a: 1, tracker_mode: 'shared' });
  const view = {
    ...live,
    actions: [],
    my_player_id: null,
    entries: live.entries.map((e) => ({ ...e, is_me: false })),
    rounds: (live.rounds as { matches: Record<string, unknown>[] }[]).map((r) => ({ ...r, matches: r.matches.map((m) => ({ ...m, mine: false, can_report: false })) })),
  };
  let wsUrl = '';
  await page.routeWebSocket('**/ws**', (ws) => {
    wsUrl = ws.url();
  });
  await page.route('**/api/v1/spectate/zuschau123', (route) => json(route, 200, view));

  await page.goto('/zuschauen/zuschau123');
  const spectate = page.getByTestId('spectate');
  await expect(spectate.getByRole('heading', { name: 'DSK' })).toBeVisible();
  await expect(spectate.getByText('Draft-Runde · Runde 1 von 3 · Freilos: Chris')).toBeVisible();
  const m = spectate.getByTestId('arena-match');
  await expect(m).toHaveCount(1);
  await expect(m).toContainText('4');
  await expect(m).toContainText('13');
  await expect(m).toContainText('Spiel 2');
  await expect(spectate.getByText('Du schaust zu.')).toBeVisible();
  // Nur ansehen: keine Knöpfe
  await expect(spectate.getByRole('button')).toHaveCount(0);
  await expect.poll(() => wsUrl).toContain('zuschauer=zuschau123');

  // Quer (wie am Fernseher): Matches links, Tabelle rechts, QR-Code zum Mitschauen
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(spectate.getByRole('img', { name: 'QR-Code zum Mitschauen auf dem Handy' })).toBeVisible();
  const matchBox = (await m.boundingBox())!;
  const tableBox = (await spectate.getByRole('table', { name: 'Turniertabelle' }).boundingBox())!;
  expect(tableBox.x).toBeGreaterThan(matchBox.x + matchBox.width - 1);
});

test('Abgelaufener Zuschauer-Link', async ({ page }) => {
  await page.route('**/api/v1/spectate/alt', (route) =>
    route.fulfill({
      status: 410,
      contentType: 'application/problem+json',
      body: JSON.stringify({ status: 410, title: 'Gone', detail: 'Dieser Zuschauer-Link ist abgelaufen. Frag am Tisch nach einem neuen.' }),
    }),
  );
  await page.goto('/zuschauen/alt');
  await expect(page.getByRole('heading', { name: 'Link abgelaufen' })).toBeVisible();
  await expect(page.getByText('Frag am Tisch nach einem neuen.')).toBeVisible();
});

test('Bildschirm bleibt im Turnier an, Hinweis wenn das Handy nicht will (AP-13)', async ({ page }) => {
  await mockBase(page);
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, runningState()));
  let asked = 0;
  await page.exposeFunction('wakeAsked', () => asked++);
  // Handy verweigert die Sperre (z. B. Energiesparmodus)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          (window as unknown as { wakeAsked: () => void }).wakeAsked();
          throw new Error('NotAllowedError');
        },
      },
    });
  });
  await page.goto(`/turnier/${TID}`);
  await expect(page.getByTestId('wake-refused')).toContainText('Dein Handy lässt den Bildschirm hier nicht an.');
  expect(asked).toBeGreaterThan(0);
});

test('Auf Fernseher zeigen: kein Fernseher gefunden, dann läuft es', async ({ page }) => {
  await mockBase(page);
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, runningState()));
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) =>
    json(route, 201, { token: 'zuschau123', url: 'https://topstack.win/zuschauen/zuschau123', expires_at: '2026-12-29T05:00:00Z', can_revoke: false }),
  );
  // Nachgebautes Chrome: erst findet es keinen Fernseher, beim zweiten Mal startet es
  await page.addInitScript(() => {
    let calls = 0;
    class FakeRequest {
      constructor(readonly urls: string[]) {}
      start() {
        calls += 1;
        (window as unknown as { castUrls: string[] }).castUrls = this.urls;
        return calls === 1 ? Promise.reject(Object.assign(new Error('Kein Gerät'), { name: 'NotFoundError' })) : Promise.resolve({});
      }
    }
    (window as unknown as { PresentationRequest: unknown }).PresentationRequest = FakeRequest;
  });
  await page.goto(`/turnier/${TID}`);
  await page.getByRole('button', { name: 'Zuschauer-Link' }).click();
  const share = page.getByRole('region', { name: 'Zuschauer-Link' });
  await share.getByRole('button', { name: 'Auf Fernseher zeigen' }).click();
  await expect(share.getByTestId('cast-result')).toContainText('Kein Fernseher gefunden.');
  await expect(share.getByRole('note', { name: 'Auf den Fernseher bringen' })).toBeVisible();
  await share.getByRole('button', { name: 'Auf Fernseher zeigen' }).click();
  await expect(share.getByTestId('cast-result')).toHaveText('Läuft auf dem Fernseher.');
  await expect(share.getByRole('note', { name: 'Auf den Fernseher bringen' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { castUrls: string[] }).castUrls)).toEqual(['https://topstack.win/zuschauen/zuschau123']);
});

test('Spieler des Abends wählen (AP-9, TC-178)', async ({ page }) => {
  await mockBase(page);
  const done = (id: string, name: string, place: number) => standing(id, name, place, { final_place: place, ranking_points: 3 - place, played: 2 });
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(6, 0, 0, 0);
  const vote = { open: true, closes_at: tomorrow.toISOString(), eligible: 3, voted: 0, can_vote: true, my_vote: null as string | null };
  const state = () =>
    tournament('finished', PLAYERS, {
      actions: [],
      rounds: [{ number: 1, status: 'finished', bye: null, matches: [match('m1', PETER, BEN, { status: 'finished', games_a: 2 })] }],
      standings: [done(ME_PLAYER, 'Peter', 1), done('p-chris', 'Chris', 2), done('p-ben', 'Ben', 3)],
      awards: [],
      vote: { ...vote },
    });
  let sent: unknown = null;
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state()));
  await page.route(`**/api/v1/tournaments/${TID}/vote`, (route) => {
    sent = route.request().postDataJSON();
    vote.my_vote = 'p-chris';
    vote.voted = 1;
    return json(route, 200, state());
  });
  await page.goto(`/turnier/${TID}`);
  const card = page.getByRole('region', { name: 'Spieler des Abends' });
  await expect(card).toContainText('Läuft bis morgen 06:00');
  const options = card.getByRole('radiogroup', { name: 'Wen wählst du?' }).getByRole('radio');
  // Nicht für sich selbst: nur Ben und Chris
  await expect(options).toHaveText(['Ben', 'Chris']);
  await expect(card.getByRole('button', { name: /stimmen$/ })).toHaveCount(0);
  await card.getByRole('radio', { name: 'Chris' }).click();
  await card.getByRole('button', { name: 'Für Chris stimmen' }).click();
  await expect.poll(() => sent).toEqual({ player_id: 'p-chris' });
  await expect(card.getByRole('status')).toContainText('Deine Stimme: Chris. 1 von 3 haben abgestimmt.');
  await expect(card.getByRole('button', { name: /stimmen$/ })).toHaveCount(0);
});

test('Teilen-Bild nach dem Turnier (AP-10)', async ({ page }) => {
  await mockBase(page);
  const done = (id: string, name: string, place: number) => standing(id, name, place, { final_place: place, ranking_points: 3 - place, played: 2, match_points: 6 - 2 * place });
  const state = tournament('finished', PLAYERS, {
    actions: [],
    rounds: [{ number: 1, status: 'finished', bye: null, matches: [match('m1', PETER, BEN, { status: 'finished', games_a: 2 })] }],
    standings: [{ ...done(ME_PLAYER, 'Peter', 1), avatar: 'preset:drache' }, done('p-chris', 'Chris', 2), done('p-ben', 'Ben', 3)],
    awards: [{ kind: 'phoenix', player_id: ME_PLAYER, display_name: 'Peter', details: { low: 3 } }],
  });
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  // Teilen-Menü des Handys nachbauen: merkt sich die Datei
  await page.addInitScript(() => {
    const w = window as unknown as { shared?: File };
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files: File[] }) => {
        w.shared = data.files[0];
      },
    });
  });
  await page.goto(`/turnier/${TID}`);
  await page.getByTestId('share-image').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: File }).shared?.name ?? null)).toBe('topstack-dsk-2026-11-20.png');
  const size = await page.evaluate(async () => {
    const bmp = await createImageBitmap((window as unknown as { shared: File }).shared);
    return [bmp.width, bmp.height];
  });
  expect(size).toEqual([1080, 1350]);
});

test('Tisch-Modus mit Uhr, Restzeit, Kurve, Duell und Ticker (AP-11, TC-182)', async ({ page }) => {
  await mockBase(page);
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const live = runningState({
    status: 'running',
    game_no: 2,
    life_a: 4,
    life_b: 14,
    games_a: 1,
    tracker_mode: 'shared',
    started_at: minutesAgo(44),
    time_limit_min: 50,
    curve: [
      [0, 20, 20],
      [120, 12, 20],
      [300, 4, 14],
    ],
    duel: { wins_a: 3, wins_b: 5, draws: 0, elo_a: 1012, elo_b: 1084 },
  });
  const state = {
    ...live,
    rounds: (live.rounds as { number: number }[]).map((r) => (r.number === 1 ? { ...r, started_at: minutesAgo(27) } : r)),
    ticker: [
      { kind: 'phoenix', names: ['Peter'], details: { life: 4 }, possible: true },
      { kind: 'unbeaten', names: ['Peter', 'Ben'], details: {}, possible: false },
    ],
  };
  await page.route(`**/api/v1/tournaments/${TID}`, (route) => json(route, 200, state));
  await page.route(`**/api/v1/tournaments/${TID}/spectator-link`, (route) => json(route, 200, null));
  await page.routeWebSocket('**/ws**', () => undefined);
  await page.goto(`/turnier/${TID}`);
  await page.getByRole('link', { name: 'Tisch-Modus (Großbild)' }).click();
  await expect(page).toHaveURL(new RegExp(`/turnier/${TID}/tisch$`));
  const arena = page.getByTestId('spectate');
  await expect(arena.getByTestId('round-clock')).toContainText(/27:\d\d/);
  await expect(arena.getByTestId('match-timer')).toContainText(/noch [56]:\d\d/);
  await expect(arena.getByTestId('match-timer')).toHaveClass(/low/);
  await expect(arena.getByTestId('duel')).toContainText('Ben führt 5:3');
  await expect(arena.getByTestId('duel')).toContainText('Elo 1012 · 1084');
  await expect(arena.getByRole('img', { name: 'Verlauf: Peter 4, Ben 14' })).toBeVisible();
  const ticker = arena.getByRole('list', { name: 'Award-Ticker' });
  await expect(ticker.getByRole('listitem')).toHaveText([/Phönix möglich: Peter steht bei 4/, /Noch ungeschlagen: Peter und Ben/]);
  await arena.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(new RegExp(`/turnier/${TID}$`));
});
