import { type Page, type Route, expect, test } from '@playwright/test';

/** Tour durch die App (v1.2.1, Entwurf A „Lichtkegel“). */
test.use({ serviceWorkers: 'block' });

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function signedIn(page: Page) {
  await page.route('**/api/v1/me', (route) =>
    json(route, { id: 'u1', email: 'anna@example.org', display_name: 'Anna', favorite_colors: '', locale: 'de', has_passkey: true, groups: [{ id: 'g-1', name: 'Draft-Runde', role: 'member', player_id: 'p-anna' }] }),
  );
  await page.route('**/api/v1/groups/*/tournaments', (route) => json(route, []));
  await page.route('**/api/v1/me/polls', (route) => json(route, []));
  await page.route('**/api/v1/me/notifications', (route) => json(route, { subscriptions: 0, events: [] }));
  await page.route('**/api/v1/me/calendar', (route) => json(route, { active: false, created_at: null }));
  await page.route('**/api/v1/me/deleted-groups', (route) => json(route, []));
}

/** In den Tests startet die Tour nur mit diesem Schalter; `seen` = zuletzt gesehene Version. */
async function allowTour(page: Page, seen?: string) {
  await page.addInitScript((v) => {
    (window as { __TOPSTACK_TOUR__?: boolean }).__TOPSTACK_TOUR__ = true;
    if (v && !sessionStorage.getItem('seeded')) {
      localStorage.setItem('topstack.seenVersion', v);
      sessionStorage.setItem('seeded', '1');
    }
  }, seen);
}

const dialog = (page: Page) => page.getByRole('dialog');

test('Neues Gerät, angemeldet: Tour startet einmal und führt durch die Reiter', async ({ page }) => {
  await signedIn(page);
  await allowTour(page);
  await page.goto('/');
  await expect(dialog(page)).toContainText('Willkommen bei TopStack');
  await expect(dialog(page)).toContainText('1 von 7');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(dialog(page).getByRole('heading')).toHaveText('Freies Match');

  // Der Lichtkegel liegt auf dem erklärten Knopf
  const target = await page.locator('[data-tour="match"]').boundingBox();
  await expect
    .poll(async () => {
      const spot = await page.locator('.tour-spot').boundingBox();
      return spot && target ? Math.max(Math.abs(spot.x + 6 - target.x), Math.abs(spot.y + 6 - target.y)) : 99;
    })
    .toBeLessThan(2);

  // Die App ist gesperrt, solange die Tour läuft
  await page.mouse.click(target!.x + target!.width / 2, target!.y + target!.height / 2);
  await expect(page).toHaveURL(/\/$/);
  await expect(dialog(page).getByRole('heading')).toHaveText('Freies Match');

  for (const title of ['Termine', 'Turnier', 'Rangliste', 'Profil', 'Fertig']) {
    await page.keyboard.press('ArrowRight');
    await expect(dialog(page).getByRole('heading')).toHaveText(title);
  }
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(dialog(page).getByRole('heading')).toHaveText('Profil');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Los geht’s' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('topstack.tourSeen'))).toBe('1');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('Update: Angebot statt „Was ist neu“, Später, dann aus dem Profil', async ({ page }) => {
  await signedIn(page);
  await allowTour(page, '1.0.0');
  await page.goto('/');
  await expect(dialog(page)).toContainText('Neu: Ausgaben teilen und eine Tour');
  await expect(page.getByRole('dialog', { name: 'Was ist neu' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Später' }).click();
  await expect(dialog(page)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Profil' }).click();
  await page.getByRole('button', { name: 'Tour starten' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(dialog(page)).toContainText('Willkommen bei TopStack');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('Update: Tour starten aus dem Angebot', async ({ page }) => {
  await signedIn(page);
  await allowTour(page, '1.1.0');
  await page.goto('/');
  await page.getByRole('button', { name: 'Tour starten' }).click();
  await expect(dialog(page)).toContainText('Willkommen bei TopStack');
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(dialog(page)).toHaveCount(0);
  // Das Angebot ersetzt „Was ist neu“: die neue Version gilt als gesehen
  expect(await page.evaluate(() => localStorage.getItem('topstack.seenVersion'))).not.toBe('1.1.0');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('Ohne Konto: kurze Tour zum Life-Tracker', async ({ page }) => {
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"status":401}' }));
  await allowTour(page);
  await page.goto('/');
  await expect(dialog(page)).toContainText('1 von 3');
  await expect(dialog(page).getByRole('heading')).toHaveText('Freies Match');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(dialog(page).getByRole('heading')).toHaveText('Draftplätze auslosen');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(dialog(page)).toContainText('Einladung');
  await page.getByRole('button', { name: 'Los geht’s' }).click();
  expect(await page.evaluate(() => localStorage.getItem('topstack.tourGuestSeen'))).toBe('1');
});
