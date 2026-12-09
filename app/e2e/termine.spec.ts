import { type Page, type Route, expect, test } from '@playwright/test';

/** Terminumfrage in der App (Phase 6, AP-3): Anlegen, Abstimmen im Raster, Festlegen, Absagen (TC-185 bis TC-188). */
test.use({ serviceWorkers: 'block' });

const GROUP = 'g-1';
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

type Answer = 'yes' | 'maybe' | 'no';

/** Kleiner Server im Test: hält eine Umfrage und einen Spieleabend. Anna (ich) ist Ersteller. */
async function fakeServer(page: Page) {
  const state = {
    poll: null as null | Record<string, unknown>,
    mine: {} as Record<string, Answer>,
    others: { Ben: {} as Record<string, Answer>, Chris: {} as Record<string, Answer> },
    night: null as null | Record<string, unknown>,
    attendance: null as Answer | null,
    puts: [] as unknown[],
    canPrepare: false,
    tournaments: [] as { id: string; set_code: string; status: string }[],
  };
  const options = () => (state.poll!.options as { id: string; starts_at: string }[]).map((o) => {
    const all = [state.mine[o.id], ...Object.values(state.others).map((a) => a[o.id])].filter(Boolean);
    const yes = all.filter((a) => a === 'yes').length;
    const maybe = all.filter((a) => a === 'maybe').length;
    return { ...o, ends_at: null, location: null, proposed_by: 'Anna', yes, maybe, no: all.length - yes - maybe, score: yes + maybe / 2, my_answer: state.mine[o.id] ?? null };
  });
  const pollOut = () => {
    const opts = options();
    const best = [...opts].sort((a, b) => b.score - a.score)[0];
    const fixed = state.night !== null;
    return {
      ...state.poll,
      group_id: GROUP,
      note: null,
      deadline: null,
      ask_set: false,
      status: fixed ? 'fixed' : 'open',
      created_by: 'Anna',
      created_at: new Date().toISOString(),
      can_vote: !fixed,
      can_manage: !fixed,
      options: opts,
      voters: [
        ...(Object.keys(state.mine).length ? [{ id: 'v-me', name: 'Anna', is_guest: false, is_me: true, answers: state.mine, set_id: null }] : []),
        ...Object.entries(state.others).map(([name, answers]) => ({ id: `v-${name}`, name, is_guest: false, is_me: false, answers, set_id: null })),
      ],
      sets: [],
      missing: Object.keys(state.mine).length ? [] : ['Anna'],
      suggestion: best && best.score > 0 ? best.id : null,
      too_few: !best || best.yes < 4,
      best_set: null,
      game_night_id: fixed ? 'n-1' : null,
    };
  };
  const nightOut = () => ({
    ...state.night,
    yes: ['Ben', ...(state.attendance === 'yes' || (!state.attendance && state.mine[state.night!.option as string] === 'yes') ? ['Anna'] : [])],
    maybe: [],
    no: state.attendance === 'no' ? ['Anna'] : [],
    my_answer: state.attendance ?? state.mine[state.night!.option as string] ?? null,
    guests: ['Gustav'],
    can_prepare: state.canPrepare,
    tournaments: state.tournaments,
  });

  await page.route('**/api/v1/me', (route) =>
    json(route, { id: 'u1', email: 'anna@example.org', display_name: 'Anna', favorite_colors: '', locale: 'de', has_passkey: true, groups: [{ id: GROUP, name: 'Draft-Runde', role: 'member', player_id: 'p-anna' }] }),
  );
  await page.route('**/api/v1/groups/*/polls', async (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as { title: string; options: { starts_at: string }[] };
      state.poll = { id: 'p-1', title: body.title, options: body.options.map((o, i) => ({ id: `o-${i + 1}`, starts_at: o.starts_at })) };
      // Ben und Chris haben schon abgestimmt
      state.others = { Ben: { 'o-1': 'yes', 'o-2': 'no' }, Chris: { 'o-1': 'maybe', 'o-2': 'yes' } };
      return json(route, pollOut(), 201);
    }
    return json(route, state.poll ? [pollOut()] : []);
  });
  await page.route('**/api/v1/me/polls', (route) => json(route, state.poll ? [pollOut()] : []));
  await page.route('**/api/v1/me/game-nights', (route) => json(route, state.night ? [nightOut()] : []));
  await page.route('**/api/v1/polls/p-1', (route) => json(route, pollOut()));
  await page.route('**/api/v1/polls/p-1/vote', (route) => {
    const body = route.request().postDataJSON() as { answers: Record<string, Answer> };
    state.puts.push(body);
    Object.assign(state.mine, body.answers);
    return json(route, pollOut());
  });
  await page.route('**/api/v1/polls/p-1/fix', (route) => {
    const body = route.request().postDataJSON() as { option_id: string; format?: string };
    const o = options().find((x) => x.id === body.option_id)!;
    const format = body.format === 'sealed' ? 'sealed' : null; // Draft speichert der Server leer
    state.night = { id: 'n-1', group_id: GROUP, poll_id: 'p-1', option: o.id, starts_at: o.starts_at, ends_at: null, location: null, set_code: null, format, status: 'planned', created_by: 'Anna', can_manage: true, can_answer: true };
    return json(route, nightOut(), 201);
  });
  await page.route('**/api/v1/game-nights/n-1', (route) => json(route, nightOut()));
  await page.route('**/api/v1/game-nights/n-1/attendance', (route) => {
    state.attendance = (route.request().postDataJSON() as { answer: Answer }).answer;
    return json(route, nightOut());
  });
  return state;
}

test('Umfrage anlegen, im Raster abstimmen, festlegen und absagen (TC-185 bis TC-188)', async ({ page }) => {
  const state = await fakeServer(page);
  await page.goto('/termine');
  await expect(page.getByText('Noch kein Spieleabend geplant')).toBeVisible();
  await page.getByRole('button', { name: 'Umfrage starten' }).click();
  await expect(page).toHaveURL(/\/termine\/neu$/);

  await page.getByLabel('Titel').fill('Draftabend Januar');
  await page.getByLabel('Datum Termin 1').fill('2030-01-11');
  await page.getByRole('button', { name: '+ Termin' }).click();
  await page.getByLabel('Datum Termin 2').fill('2030-01-12');
  await page.getByLabel('Beginn Termin 2').fill('18:00');
  await expect(page.getByText('Sa 12.01. · 18:00')).toBeVisible();
  await page.getByRole('button', { name: 'Umfrage starten' }).click();

  // Raster: eigene Zeile oben, Ben und Chris darunter
  await expect(page).toHaveURL(/\/termine\/umfrage\/p-1$/);
  const grid = page.getByRole('region', { name: 'Abstimmung' });
  await expect(grid.getByRole('row')).toHaveCount(5); // Kopf, Du, Ben, Chris, Summe
  await expect(grid.getByRole('rowheader').first()).toHaveText('Du');
  const first = grid.getByRole('button', { name: /Fr 11\.01\. · 19:00/ });
  await first.click();
  await expect(first).toHaveAccessibleName(/Ja$/);
  const second = grid.getByRole('button', { name: /Sa 12\.01\. · 18:00/ });
  await second.click();
  await second.click(); // Ja → Vielleicht
  await expect(second).toHaveAccessibleName(/Vielleicht$/);
  await page.getByRole('button', { name: 'Stimme speichern' }).click();
  await expect(page.getByRole('status')).toHaveText('Deine Stimme ist gespeichert.');
  expect(state.puts).toEqual([{ answers: { 'o-1': 'yes', 'o-2': 'maybe' } }]);

  // Festlegen mit Vorschlag und Warnung unter 4 Zusagen
  await page.getByRole('button', { name: 'Termin festlegen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Termin festlegen' });
  await expect(sheet.getByRole('radio').first()).toBeChecked();
  await expect(sheet.getByText('Vorschlag')).toBeVisible();
  await expect(sheet.getByRole('alert')).toContainText('Nur 2 sichere Zusagen');
  await sheet.getByRole('button', { name: 'Fr 11.01. festlegen' }).click();

  // Spieleabend: später absagen
  await expect(page).toHaveURL(/\/termine\/abend\/n-1$/);
  await expect(page.getByRole('heading', { name: 'Spieleabend' })).toBeVisible();
  await expect(page.locator('.nh-when')).toHaveText('Fr 11.01. · 19:00');
  await expect(page.getByRole('link', { name: 'In den Kalender' })).toHaveAttribute('href', '/api/v1/game-nights/n-1/ics');
  await expect(page.getByRole('button', { name: 'Ich komme' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Ich kann nicht' }).click();
  await expect(page.getByRole('button', { name: 'Ich kann nicht' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Können nicht (1)')).toBeVisible();

  // Übersicht zeigt den nächsten Abend
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Termine' }).click();
  await expect(page.getByText('Nächster Spieleabend')).toBeVisible();
});

test('Punkt am Reiter, solange die eigene Stimme fehlt', async ({ page }) => {
  const state = await fakeServer(page);
  state.poll = { id: 'p-1', title: 'Commander', options: [{ id: 'o-1', starts_at: '2030-02-01T18:00:00Z' }] };
  await page.goto('/termine');
  const tabs = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(tabs.getByLabel('neu')).toBeVisible();
  await expect(page.getByText('Deine Stimme fehlt')).toBeVisible();
  await page.getByRole('button', { name: /Commander/ }).click();
  await page.getByRole('region', { name: 'Abstimmung' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Stimme speichern' }).click();
  await tabs.getByRole('button', { name: 'Termine' }).click();
  await expect(tabs.getByLabel('neu')).toHaveCount(0);
});

/** Umfrage über den Link für alle (AP-4): Gast ohne Konto, Teilen in WhatsApp (TC-190, TC-199). */
function guestPoll(extra: Record<string, unknown> = {}) {
  const opts = ['2030-01-11T18:00:00Z', '2030-01-12T17:00:00Z'].map((starts_at, i) => ({
    id: `o-${i + 1}`, starts_at, ends_at: null, location: null, proposed_by: 'Anna', yes: i === 0 ? 1 : 0, maybe: 0, no: 0, score: i === 0 ? 1 : 0, my_answer: null,
  }));
  return {
    id: 'p-1', group_id: GROUP, title: 'Draftabend Januar', note: null, deadline: null, ask_set: false, status: 'open', created_by: 'Anna',
    created_at: '2029-12-01T10:00:00Z', can_vote: true, can_manage: false, options: opts,
    voters: [{ id: 'v-anna', name: 'Anna', is_guest: false, is_me: false, answers: { 'o-1': 'yes' }, set_id: null }],
    sets: [], missing: [], suggestion: 'o-1', too_few: true, best_set: null, chosen_option: null, game_night_id: null, ...extra,
  };
}

test('Gast stimmt über den Link mit Namen ab und kann ändern (TC-190)', async ({ page }) => {
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"status":401}' }));
  const sent: { headers: Record<string, string>; body: unknown }[] = [];
  let poll = guestPoll();
  await page.route('**/api/v1/public/polls/abcd2345', (route) => json(route, { poll, member_poll_id: null, group_name: 'Draft-Runde' }));
  await page.route('**/api/v1/public/polls/abcd2345/vote', (route) => {
    const body = route.request().postDataJSON() as { name?: string; answers: Record<string, Answer> };
    sent.push({ headers: route.request().headers(), body });
    const first = sent.length === 1;
    if (!first && body.name === undefined && route.request().headers()['x-gast-token'] !== 'tok-1') return json(route, { status: 409 }, 409);
    const answers: Record<string, string> = { ...(poll.voters[1]?.answers ?? {}), ...body.answers };
    poll = guestPoll({ voters: [...guestPoll().voters, { id: 'v-g', name: 'Gustav', is_guest: true, is_me: true, answers, set_id: null }], options: guestPoll().options.map((o) => ({ ...o, my_answer: answers[o.id] ?? null })) });
    return json(route, { token: first ? 'tok-1' : null, poll });
  });
  await page.goto('/umfrage/abcd2345');
  await expect(page.getByRole('heading', { name: 'Draftabend Januar' })).toBeVisible();
  await expect(page.getByText('TopStack · Draft-Runde')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toHaveCount(0);
  const grid = page.getByRole('region', { name: 'Abstimmung' });
  await grid.getByRole('button').first().click();
  await expect(page.getByRole('button', { name: 'Stimme speichern' })).toBeDisabled(); // Name fehlt
  await page.getByLabel('Dein Name').fill('Gustav');
  await page.getByRole('button', { name: 'Stimme speichern' }).click();
  await expect(page.getByRole('status')).toContainText('Deine Stimme ist gespeichert');
  expect(sent[0].body).toEqual({ name: 'Gustav', answers: { 'o-1': 'yes' } });

  // Neu laden: Gerät erkennt den Gast, ändert ohne Namen
  await page.reload();
  await expect(page.getByLabel('Dein Name')).toHaveCount(0);
  await grid.getByRole('button').nth(1).click();
  await page.getByRole('button', { name: 'Stimme speichern' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  expect(sent[1].headers['x-gast-token']).toBe('tok-1');
  expect(sent[1].body).toEqual({ answers: { 'o-2': 'yes' } });
});

test('Mitglied über den Link landet in seiner Umfrage', async ({ page }) => {
  await fakeServer(page);
  await page.route('**/api/v1/public/polls/abcd2345', (route) => json(route, { poll: null, member_poll_id: 'p-1', group_name: 'Draft-Runde' }));
  await page.route('**/api/v1/polls/p-1', (route) => json(route, guestPoll({ can_manage: true })));
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.goto('/u/abcd2345');
  await expect(page).toHaveURL(/\/termine\/umfrage\/p-1$/);
  // Teilen: WhatsApp mit fertigem Text und Link (TC-199)
  const wa = page.getByRole('link', { name: 'In WhatsApp teilen' });
  await expect(wa).toBeVisible();
  const href = decodeURIComponent((await wa.getAttribute('href')) ?? '');
  expect(href).toContain('https://wa.me/?text=Draftabend Januar: bitte abstimmen, wann du kannst.');
  expect(href).toContain('https://topstack.win/u/abcd2345');
});

test('Gast mit ähnlichem Namen wird gefragt, ob er Mitglied ist (TC-202)', async ({ page }) => {
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"status":401}' }));
  const sent: Record<string, unknown>[] = [];
  await page.route('**/api/v1/public/polls/abcd2345', (route) => json(route, { poll: guestPoll(), member_poll_id: null, group_name: 'Draft-Runde' }));
  await page.route('**/api/v1/public/polls/abcd2345/vote', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    if (!body.not_member) {
      return route.fulfill({
        status: 409,
        contentType: 'application/problem+json',
        body: JSON.stringify({ status: 409, detail: 'Bist du Anna? Dann melde dich an, sonst zählt deine Stimme doppelt.', code: 'similar_member', names: ['Anna'] }),
      });
    }
    const poll = guestPoll({ voters: [...guestPoll().voters, { id: 'v-g', name: 'Annika', is_guest: true, is_me: true, answers: { 'o-1': 'yes' }, set_id: null }] });
    return json(route, { token: 'tok-2', poll });
  });
  await page.goto('/umfrage/abcd2345');
  // Hinweis zum Anmelden steht oben, vor dem Raster
  await expect(page.getByText('Bist du in der Gruppe?')).toBeVisible();
  await page.getByRole('region', { name: 'Abstimmung' }).getByRole('button').first().click();
  await page.getByLabel('Dein Name').fill('Annika');
  await page.getByRole('button', { name: 'Stimme speichern' }).click();
  const ask = page.getByRole('alert');
  await expect(ask).toContainText('Bist du Anna?');
  await expect(page.getByRole('button', { name: 'Stimme speichern' })).toBeDisabled();
  await ask.getByRole('button', { name: 'Nein, ich bin Gast' }).click();
  await expect(page.getByRole('status')).toContainText('Deine Stimme ist gespeichert');
  expect(sent[1]).toEqual({ name: 'Annika', answers: { 'o-1': 'yes' }, not_member: true });
  // Token auch nach der Umfrage-ID, damit die Stimme nach dem Anmelden ins Konto wandert
  expect(await page.evaluate(() => localStorage.getItem('topstack.gastUmfrage.p-1'))).toBe('tok-2');
});

test('Nach dem Anmelden wandert die Gast-Stimme ins Konto (TC-202)', async ({ page }) => {
  await fakeServer(page);
  await page.addInitScript(() => localStorage.setItem('topstack.gastUmfrage.p-1', 'tok-3'));
  const guest = { id: 'v-g', name: 'Benni', is_guest: true, is_me: false, answers: { 'o-1': 'yes' }, set_id: null };
  let adoptHeader: string | undefined;
  await page.route('**/api/v1/polls/p-1', (route) => json(route, guestPoll({ voters: [...guestPoll().voters, guest] })));
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.route('**/api/v1/polls/p-1/adopt-guest', (route) => {
    adoptHeader = route.request().headers()['x-gast-token'];
    return json(route, guestPoll({ voters: [...guestPoll().voters, { ...guest, id: 'v-me', name: 'Ben', is_guest: false, is_me: true }] }));
  });
  await page.goto('/termine/umfrage/p-1');
  await expect(page.getByRole('status')).toContainText('Deine Stimme als Gast ist jetzt in deinem Konto');
  expect(adoptHeader).toBe('tok-3');
  await expect(page.getByRole('region', { name: 'Abstimmung' }).getByText('Benni')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('topstack.gastUmfrage.p-1'))).toBeNull();
});

test('Ersteller löscht die Stimme eines Gasts (TC-202)', async ({ page }) => {
  await fakeServer(page);
  const guest = { id: 'v-g', name: 'Gustav', is_guest: true, is_me: false, answers: { 'o-1': 'yes' }, set_id: null };
  let deleted = '';
  await page.route('**/api/v1/polls/p-1', (route) => json(route, guestPoll({ can_manage: true, voters: [...guestPoll().voters, guest] })));
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.route('**/api/v1/polls/p-1/voters/*', (route) => {
    deleted = `${route.request().method()} ${new URL(route.request().url()).pathname}`;
    return json(route, guestPoll({ can_manage: true }));
  });
  await page.goto('/termine/umfrage/p-1');
  const grid = page.getByRole('region', { name: 'Abstimmung' });
  await expect(grid.getByText('Gustav')).toBeVisible();
  // Für Mitglieder gibt es keinen Knopf, nur für Gäste
  await expect(grid.getByRole('button', { name: /löschen/ })).toHaveCount(1);
  await grid.getByRole('button', { name: 'Stimme von Gustav (Gast) löschen' }).click();
  const confirm = page.getByRole('region', { name: 'Gast-Stimme löschen' });
  await expect(confirm).toContainText('Das geht nicht rückgängig');
  await confirm.getByRole('button', { name: 'Stimme löschen' }).click();
  await expect(grid.getByText('Gustav')).toHaveCount(0);
  expect(deleted).toBe('DELETE /api/v1/polls/p-1/voters/v-g');
});

test('Ohne Verwalten-Recht kein Löschen-Knopf beim Gast', async ({ page }) => {
  await fakeServer(page);
  const guest = { id: 'v-g', name: 'Gustav', is_guest: true, is_me: false, answers: {}, set_id: null };
  await page.route('**/api/v1/polls/p-1', (route) => json(route, guestPoll({ voters: [...guestPoll().voters, guest] })));
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.goto('/termine/umfrage/p-1');
  const grid = page.getByRole('region', { name: 'Abstimmung' });
  await expect(grid.getByText('Gustav')).toBeVisible();
  await expect(grid.getByRole('button', { name: /löschen/ })).toHaveCount(0);
});

test('Unbekannter Link zeigt einen Hinweis', async ({ page }) => {
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"status":401}' }));
  await page.route('**/api/v1/public/polls/*', (route) => route.fulfill({ status: 404, contentType: 'application/problem+json', body: '{"status":404,"detail":"Umfrage nicht gefunden."}' }));
  await page.goto('/umfrage/gibtsnix');
  await expect(page.getByRole('heading', { name: 'Umfrage nicht gefunden' })).toBeVisible();
});

test('Kalender: Termin als .ics und Abo im Profil (TC-191)', async ({ page }) => {
  await fakeServer(page);
  let active = false;
  await page.route('**/api/v1/me/calendar', (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      active = true;
      return json(route, { url: 'webcal://topstack.win/api/v1/calendar/geheim.ics', https_url: 'https://topstack.win/api/v1/calendar/geheim.ics' });
    }
    if (method === 'DELETE') {
      active = false;
      return route.fulfill({ status: 204 });
    }
    return json(route, { active, created_at: active ? '2026-11-29T10:00:00Z' : null });
  });
  await page.route('**/api/v1/me/notifications', (route) => json(route, { subscriptions: 0, events: [] }));
  await page.route('**/api/v1/push/vapid-key', (route) => json(route, { key: null }));
  await page.route('**/api/v1/me/awards', (route) => json(route, []));
  await page.goto('/profil');
  const section = page.locator('section.calendar-sub');
  await section.getByRole('button', { name: 'Kalender abonnieren' }).click();
  await expect(section.getByRole('link', { name: 'Im Kalender abonnieren' })).toHaveAttribute('href', 'webcal://topstack.win/api/v1/calendar/geheim.ics');
  await section.getByRole('button', { name: 'Abo beenden' }).click();
  await expect(section.getByRole('button', { name: 'Kalender abonnieren' })).toBeVisible();
});

test('Turnier aus dem Spieleabend vorbereiten (TC-193)', async ({ page }) => {
  const state = await fakeServer(page);
  state.poll = { id: 'p-1', title: 'Draftabend Januar', options: [{ id: 'o-1', starts_at: '2030-01-11T18:00:00Z' }] };
  state.mine = { 'o-1': 'yes' };
  state.night = { id: 'n-1', group_id: GROUP, poll_id: 'p-1', option: 'o-1', starts_at: '2030-01-11T18:00:00Z', ends_at: null, location: 'bei Ben', set_code: 'MKM', status: 'planned', created_by: 'Anna', can_manage: true, can_answer: true };
  state.canPrepare = true;
  const sent: unknown[] = [];
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.route(`**/api/v1/groups/${GROUP}`, (route) => route.fulfill({ status: 404, contentType: 'application/problem+json', body: '{"status":404}' }));
  await page.route('**/api/v1/game-nights/n-1/tournament', (route) => {
    sent.push(route.request().postDataJSON());
    state.tournaments = [{ id: 't-1', set_code: 'MKM', status: 'setup' }];
    return json(route, { id: 't-1' }, 201);
  });
  await page.route('**/api/v1/tournaments/t-1', (route) => route.fulfill({ status: 404, contentType: 'application/problem+json', body: '{"status":404,"detail":"Nicht gefunden."}' }));
  await page.goto('/termine/abend/n-1');
  await page.getByRole('button', { name: 'Turnier vorbereiten' }).click();
  const form = page.getByRole('form', { name: 'Turnier vorbereiten' });
  await expect(form.getByLabel(/Name des Drafts/)).toHaveValue('MKM');
  await expect(form.getByText('Dabei: Ben, Anna')).toBeVisible();
  await form.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page).toHaveURL(/\/turnier\/t-1$/);
  expect(sent).toEqual([{ set_code: 'MKM', format: 'draft' }]);

  // Danach führt der Abend zum Turnier, statt ein zweites anzubieten
  await page.goto('/termine/abend/n-1');
  await expect(page.getByRole('button', { name: 'Turnier vorbereiten' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zum Turnier: MKM' }).click();
  await expect(page).toHaveURL(/\/turnier\/t-1$/);
});

test('Sealed-Abend: festlegen, in den Terminen sehen, Sealed vorbereiten (TC-213)', async ({ page }) => {
  const state = await fakeServer(page);
  state.poll = { id: 'p-1', title: 'Sealed im Januar', options: [{ id: 'o-1', starts_at: '2030-01-11T18:00:00Z' }] };
  state.mine = { 'o-1': 'yes' };
  const sent: unknown[] = [];
  await page.route('**/api/v1/polls/p-1/share-link', (route) => json(route, { code: 'abcd2345', url: 'https://topstack.win/u/abcd2345' }));
  await page.route(`**/api/v1/groups/${GROUP}`, (route) => route.fulfill({ status: 404, contentType: 'application/problem+json', body: '{"status":404}' }));
  await page.route('**/api/v1/game-nights/n-1/tournament', (route) => {
    sent.push(route.request().postDataJSON());
    state.tournaments = [{ id: 't-1', set_code: 'DSK', status: 'setup' }];
    return json(route, { id: 't-1' }, 201);
  });
  await page.route('**/api/v1/tournaments/t-1', (route) => route.fulfill({ status: 404, contentType: 'application/problem+json', body: '{"status":404,"detail":"Nicht gefunden."}' }));

  // Beim Festlegen Sealed wählen
  await page.goto('/termine/umfrage/p-1');
  await page.getByRole('button', { name: 'Termin festlegen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Termin festlegen' });
  const kind = sheet.getByRole('group', { name: 'Turnierart' });
  await expect(kind.getByRole('button', { name: 'Draft' })).toHaveAttribute('aria-pressed', 'true');
  await kind.getByRole('button', { name: 'Sealed' }).click();
  await expect(kind.getByRole('button', { name: 'Sealed' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByRole('alert')).toContainText('Für ein Sealed braucht ihr');
  await sheet.getByRole('button', { name: 'Fr 11.01. festlegen' }).click();
  await expect.poll(() => state.night?.format).toBe('sealed');

  // Termine zeigen den Sealed-Abend
  await page.goto('/termine');
  await expect(page.locator('.night-card.lead')).toContainText('Sealed-Abend');

  // „Turnier vorbereiten“ übernimmt Sealed, Booster wählbar
  state.canPrepare = true;
  await page.goto('/termine/abend/n-1');
  await expect(page.locator('.night-hero')).toContainText('Sealed-Abend');
  await page.getByRole('button', { name: 'Turnier vorbereiten' }).click();
  const form = page.getByRole('form', { name: 'Turnier vorbereiten' });
  await expect(form.getByRole('group', { name: 'Turnierart' }).getByRole('button', { name: 'Sealed' })).toHaveAttribute('aria-pressed', 'true');
  const boosters = form.getByRole('group', { name: 'Booster pro Spieler' });
  await expect(boosters.getByRole('button', { name: '6' })).toHaveAttribute('aria-pressed', 'true');
  await boosters.getByRole('button', { name: '7' }).click();
  await form.getByLabel(/^Set, z\. B\./).fill('DSK');
  await form.getByRole('button', { name: 'Sealed anlegen' }).click();
  await expect(page).toHaveURL(/\/turnier\/t-1$/);
  expect(sent).toEqual([{ set_code: 'DSK', format: 'sealed', boosters: 7, build_minutes: 45 }]);
});

for (const width of [390, 1280]) {
  test(`Raster: eigene Kästchen stehen mittig unter dem Datum (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const state = await fakeServer(page);
    state.others = { Ben: { 'o-1': 'yes', 'o-2': 'no', 'o-3': 'maybe' }, Chris: {} };
    state.mine = { 'o-1': 'maybe', 'o-2': 'maybe', 'o-3': 'maybe' };
    state.poll = { id: 'p-1', title: 'Draft', options: ['2030-01-04', '2030-01-11', '2030-01-18'].map((d, i) => ({ id: `o-${i + 1}`, starts_at: `${d}T18:00:00Z` })) };
    await page.goto('/termine/umfrage/p-1');
    const grid = page.getByRole('region', { name: 'Abstimmung' });
    await expect(grid.locator('.cell-btn')).toHaveCount(3);
    const offsets = await grid.evaluate((el) => {
      const mid = (e: Element) => e.getBoundingClientRect().left + e.getBoundingClientRect().width / 2;
      const heads = [...el.querySelectorAll('thead th')].slice(1).map(mid);
      return [...el.querySelectorAll('tbody tr')].flatMap((tr) => [...tr.querySelectorAll('td')].map((td, i) => Math.abs(mid(td.querySelector('.cell') ?? td) - heads[i])));
    });
    expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
  });
}

test('Mehrere Gruppen: gemeinsam nach Datum, Filter und Gruppenwahl (TC-200)', async ({ page }) => {
  await page.route('**/api/v1/me', (route) =>
    json(route, {
      id: 'u1', email: 'anna@example.org', display_name: 'Anna', favorite_colors: '', locale: 'de', has_passkey: true,
      groups: [
        { id: 'g-1', name: 'Draft-Runde', role: 'member', player_id: 'p-1' },
        { id: 'g-2', name: 'Commander-Kreis', role: 'member', player_id: 'p-2' },
        { id: 'g-3', name: 'Nur Zuschauen', role: 'viewer', player_id: null },
      ],
    }),
  );
  const night = (id: string, group_id: string, day: string) => ({
    id, group_id, poll_id: 'p-x', starts_at: `${day}T18:00:00Z`, ends_at: null, location: null, set_code: null, status: 'planned', created_by: 'Anna', can_manage: false,
    can_answer: true, yes: [], maybe: [], no: [], my_answer: null, guests: [], can_prepare: false, tournaments: [],
  });
  await page.route('**/api/v1/me/game-nights', (route) => json(route, [night('n-1', 'g-1', '2030-01-20'), night('n-2', 'g-2', '2030-01-10')]));
  await page.route('**/api/v1/me/polls', (route) => json(route, [{ ...guestPoll(), id: 'p-2', group_id: 'g-2', title: 'Commander im Februar', can_vote: true }]));
  await page.route('**/api/v1/game-nights/n-2', (route) => json(route, night('n-2', 'g-2', '2030-01-10')));
  let created = '';
  await page.route('**/api/v1/groups/*/polls', (route) => {
    created = new URL(route.request().url()).pathname;
    return json(route, { ...guestPoll(), id: 'p-9' }, 201);
  });
  await page.goto('/termine');
  const cards = page.locator('.night-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Commander-Kreis'); // 10.01. vor 20.01.
  await expect(page.locator('.poll-card')).toContainText('Commander-Kreis');

  const filter = page.getByRole('group', { name: 'Gruppe filtern' });
  await filter.getByRole('button', { name: 'Draft-Runde' }).click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator('.poll-card')).toHaveCount(0);
  await filter.getByRole('button', { name: 'Nur Zuschauen' }).click();
  await expect(page.getByRole('button', { name: 'Umfrage starten' })).toHaveCount(0);

  // Ohne Filter keine Vorauswahl, Zuschauer-Gruppe nicht wählbar
  await filter.getByRole('button', { name: 'Alle' }).click();
  await page.getByRole('button', { name: 'Umfrage starten' }).click();
  await page.getByLabel('Titel').fill('Neue Runde');
  await page.getByLabel('Datum Termin 1').fill('2030-03-01');
  const start = page.getByRole('button', { name: 'Umfrage starten' });
  await expect(start).toBeDisabled();
  await expect(page.getByRole('radio')).toHaveCount(2);
  await page.getByRole('radio', { name: 'Commander-Kreis' }).check();
  await start.click();
  await expect.poll(() => created).toBe('/api/v1/groups/g-2/polls');

  await page.goto('/termine/abend/n-2');
  await expect(page.locator('.title-bar')).toContainText('Commander-Kreis');
});

test('Eine Gruppe: kein Filter, kein Gruppenname', async ({ page }) => {
  const state = await fakeServer(page);
  state.poll = { id: 'p-1', title: 'Draft', options: [{ id: 'o-1', starts_at: '2030-02-01T18:00:00Z' }] };
  await page.goto('/termine');
  await expect(page.locator('.poll-card')).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Gruppe filtern' })).toHaveCount(0);
  await expect(page.locator('.group-name')).toHaveCount(0);
});

/** Ausgaben (AP-9): nachgebaute Übersicht, Anna ist angemeldet und schuldet Ben etwas. */
function expensesOverview(extra: Record<string, unknown> = {}) {
  const p = (key: string, name: string, balance_cents: number, attending = true) => ({ key, name, is_guest: key.startsWith('g:'), attending, balance_cents });
  return {
    game_night_id: 'n-1', me: 'p:anna', can_add: true, total_cents: 7200,
    people: [p('p:anna', 'Anna', -1800), p('p:ben', 'Ben', 5400), p('p:chris', 'Chris', 0, false), p('g:Gustav', 'Gustav', -3600)],
    expenses: [{ id: 'e-1', payer: 'p:ben', kind: 'booster', amount_cents: 7200, note: null, split: 'equal', shares: ['p:anna', 'p:ben', 'g:Gustav'].map((person) => ({ person, value: null, amount_cents: 2400 })), created_by: 'Ben', created_at: '2030-01-11T22:00:00Z', can_edit: false }],
    transfers: [
      { from_person: 'g:Gustav', to_person: 'p:ben', amount_cents: 3600, can_settle: false, paypal_url: null },
      { from_person: 'p:anna', to_person: 'p:ben', amount_cents: 1800, can_settle: true, paypal_url: 'https://paypal.me/BenB/18.00EUR' },
    ],
    settlements: [], ...extra,
  };
}

test('Ausgaben: Saldo, eintragen mit Beträgen, abhaken und zurücknehmen (TC-194 bis TC-196)', async ({ page }) => {
  const state = await fakeServer(page);
  state.poll = { id: 'p-1', title: 'Draft', options: [{ id: 'o-1', starts_at: '2030-01-11T18:00:00Z' }] };
  state.night = { id: 'n-1', group_id: GROUP, poll_id: 'p-1', option: 'o-1', starts_at: '2030-01-11T18:00:00Z', ends_at: null, location: 'bei Ben', set_code: 'DSK', status: 'planned', created_by: 'Anna', can_manage: true, can_answer: true };
  let current: Record<string, unknown> = expensesOverview();
  const sent: Record<string, unknown>[] = [];
  await page.route('**/api/v1/game-nights/n-1/expenses', (route) => {
    if (route.request().method() === 'POST') {
      sent.push(route.request().postDataJSON() as Record<string, unknown>);
      return json(route, current, 201);
    }
    return json(route, current);
  });
  await page.route('**/api/v1/game-nights/n-1/settlements', (route) => {
    sent.push(route.request().postDataJSON() as Record<string, unknown>);
    const full = expensesOverview();
    current = { ...full, transfers: full.transfers.slice(0, 1), people: full.people.map((x) => (x.key === 'p:anna' ? { ...x, balance_cents: 0 } : x)), settlements: [{ id: 's-1', from_person: 'p:anna', to_person: 'p:ben', amount_cents: 1800, created_at: '2030-01-12T10:00:00Z', can_undo: true }] };
    return json(route, current, 201);
  });
  await page.route('**/api/v1/settlements/s-1', (route) => {
    current = expensesOverview();
    return json(route, current);
  });

  // Karte am Spieleabend führt zur eigenen Seite
  await page.goto('/termine/abend/n-1');
  const card = page.locator('.expenses-card');
  await expect(card).toContainText('−18,00 €');
  await card.click();
  await expect(page).toHaveURL(/\/termine\/abend\/n-1\/ausgaben$/);
  await expect(page.locator('.saldo')).toHaveText('18,00 €');

  // Eigene Überweisung zuerst, mit PayPal-Link in Gold
  const first = page.locator('.transfer-list > li').first();
  await expect(first).toContainText('Du an Ben');
  await expect(first.getByRole('link', { name: 'PayPal öffnen' })).toHaveAttribute('href', 'https://paypal.me/BenB/18.00EUR');
  await expect(page.locator('.btn.primary')).toHaveCount(1);

  // Eintragen: Anwesende vorausgewählt, feste Beträge mit Rest
  await page.getByRole('button', { name: 'Ausgabe eintragen' }).click();
  const list = page.getByRole('list', { name: 'Wer zahlt mit' });
  await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await page.getByRole('button', { name: 'Essen' }).click();
  await page.getByLabel('Betrag in Euro').fill('24,80');
  await page.getByLabel('Wofür').fill('Pizza');
  await expect(list).toContainText('8,27 €');
  await page.getByRole('button', { name: 'Beträge' }).click();
  const save = page.getByRole('button', { name: 'Eintragen', exact: true });
  await expect(save).toBeDisabled();
  await page.getByLabel('Euro für Du').fill('10');
  await page.getByLabel('Euro für Ben').fill('8');
  await expect(page.locator('.warn-box')).toContainText('Es fehlen noch 6,80 €');
  await page.getByLabel('Euro für Gustav').fill('6,80');
  await expect(page.locator('.warn-box')).toHaveCount(0);
  // Gast dazu, dann fehlt nichts, weil er noch 0 zahlt; Rest verteilen nach größerem Betrag
  await page.getByLabel('Gast mit Namen').fill('Heidi');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByLabel('Betrag in Euro').fill('28,80');
  await page.getByRole('button', { name: 'Rest auf alle verteilen' }).click();
  await expect(page.getByLabel('Euro für Heidi')).toHaveValue('1');
  await save.click();
  await expect(page.getByRole('heading', { name: 'Ausgaben' })).toBeVisible();
  expect(sent[0]).toEqual({
    payer: 'p:anna', kind: 'food', amount_cents: 2880, note: 'Pizza', split: 'exact',
    shares: [{ person: 'p:anna', value: 1100 }, { person: 'p:ben', value: 900 }, { person: 'g:Gustav', value: 780 }, { person: 'g:Heidi', value: 100 }],
  });

  // Abhaken und zurücknehmen
  await page.getByRole('button', { name: 'Bezahlt' }).click();
  await expect(page.locator('.saldo-card')).toContainText('ausgeglichen');
  expect(sent[1]).toEqual({ from_person: 'p:anna', to_person: 'p:ben', amount_cents: 1800 });
  await page.getByText('Erledigt (1)').click();
  await page.getByRole('button', { name: 'Zurücknehmen' }).click();
  await expect(page.locator('.saldo')).toHaveText('18,00 €');
});

test('Ausgaben: Posten ändern und löschen, veralteter Vorschlag', async ({ page }) => {
  await fakeServer(page);
  await page.route('**/api/v1/game-nights/n-1', (route) => json(route, { id: 'n-1', group_id: GROUP, poll_id: null, starts_at: '2030-01-11T18:00:00Z', ends_at: null, location: null, set_code: null, status: 'planned', created_by: 'Anna', can_manage: true, can_answer: false, yes: [], maybe: [], no: [], my_answer: null, guests: [], can_prepare: false, tournaments: [] }));
  const full = expensesOverview();
  const editable = { ...full, expenses: full.expenses.map((e) => ({ ...e, can_edit: true, split: 'shares', note: 'Booster Display', shares: [{ person: 'p:anna', value: 2, amount_cents: 4800 }, { person: 'p:ben', value: 1, amount_cents: 2400 }] })) };
  await page.route('**/api/v1/game-nights/n-1/expenses', (route) => json(route, editable));
  await page.route('**/api/v1/game-nights/n-1/settlements', (route) => route.fulfill({ status: 409, contentType: 'application/problem+json', body: JSON.stringify({ status: 409, detail: 'Die Beträge haben sich geändert. Bitte neu ansehen.' }) }));
  const calls: string[] = [];
  await page.route('**/api/v1/expenses/e-1', (route) => {
    calls.push(route.request().method());
    return json(route, editable);
  });
  await page.goto('/termine/abend/n-1/ausgaben');
  await page.getByRole('button', { name: 'Bezahlt' }).click();
  await expect(page.getByRole('alert')).toContainText('haben sich geändert');
  await page.getByRole('button', { name: 'Booster Display ändern' }).click();
  await expect(page.getByLabel('Anteile für Du')).toHaveValue('2');
  await expect(page.getByLabel('Betrag in Euro')).toHaveValue('72');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: 'Booster Display ändern' }).click();
  await page.getByRole('button', { name: 'Posten löschen' }).click();
  await page.getByRole('button', { name: 'Posten löschen' }).click();
  await expect(page.getByRole('heading', { name: 'Ausgaben' })).toBeVisible();
  expect(calls).toEqual(['PUT', 'DELETE']);
});

test('Zuschauer sehen keine Ausgaben; PayPal.me im Profil (TC-196)', async ({ page }) => {
  const state = await fakeServer(page);
  state.poll = { id: 'p-1', title: 'Draft', options: [{ id: 'o-1', starts_at: '2030-01-11T18:00:00Z' }] };
  state.night = { id: 'n-1', group_id: GROUP, poll_id: 'p-1', option: 'o-1', starts_at: '2030-01-11T18:00:00Z', ends_at: null, location: null, set_code: null, status: 'planned', created_by: 'Anna', can_manage: false, can_answer: false };
  await page.route('**/api/v1/game-nights/n-1/expenses', (route) => route.fulfill({ status: 403, contentType: 'application/problem+json', body: '{"status":403}' }));
  await page.goto('/termine/abend/n-1');
  await expect(page.getByRole('link', { name: 'In den Kalender' })).toBeVisible();
  await expect(page.locator('.expenses-card')).toHaveCount(0);

  const me = { id: 'u1', email: 'anna@example.org', display_name: 'Anna', favorite_colors: '', locale: 'de', has_passkey: true, groups: [{ id: GROUP, name: 'Draft-Runde', role: 'member', player_id: 'p-anna' }], paypal_name: null as string | null };
  const sent: unknown[] = [];
  await page.route('**/api/v1/me', (route) => {
    if (route.request().method() !== 'PATCH') return json(route, me);
    sent.push(route.request().postDataJSON());
    me.paypal_name = 'AnnaB';
    return json(route, me);
  });
  await page.goto('/profil');
  const section = page.locator('section.paypal-name');
  await section.getByLabel('PayPal.me-Name').fill('https://paypal.me/AnnaB');
  await section.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(section.getByRole('status')).toHaveText('Gespeichert.');
  await expect(section.getByLabel('PayPal.me-Name')).toHaveValue('AnnaB');
  expect(sent).toEqual([{ paypal_name: 'https://paypal.me/AnnaB' }]);
});
