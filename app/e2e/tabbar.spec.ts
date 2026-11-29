import { type Route, expect, test } from '@playwright/test';

/** Untere Tab-Leiste (Phase 6, AP-1, TC-184). */
test.use({ serviceWorkers: 'block' });

const GROUP = 'g-1';
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

test('Tab-Leiste: alle Bereiche mit einem Tipp, im Match ohne Leiste (TC-184)', async ({ page }) => {
  await page.route('**/api/v1/me', (route) =>
    json(route, {
      id: 'u1',
      email: 'anna@example.org',
      display_name: 'Anna',
      favorite_colors: '',
      locale: 'de',
      has_passkey: true,
      groups: [{ id: GROUP, name: 'Draft-Runde', role: 'member', player_id: 'p-anna' }],
    }),
  );
  await page.route('**/api/v1/groups/*/tournaments', (route) => json(route, []));
  await page.route('**/api/v1/groups/*/seasons', (route) => json(route, []));
  await page.route('**/api/v1/groups/*/leaderboard*', (route) => json(route, { tournaments: 0, rows: [] }));
  await page.route('**/api/v1/groups/*/players**', (route) => json(route, []));
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(tabs.getByRole('button')).toHaveText(['Start', 'Termine', 'Turnier', 'Rangliste', 'Profil']);
  await expect(tabs.getByRole('button', { name: 'Start' })).toHaveAttribute('aria-current', 'page');

  await tabs.getByRole('button', { name: 'Termine' }).click();
  await expect(page).toHaveURL(/\/termine$/);
  await expect(page.getByRole('heading', { name: 'Termine' })).toBeVisible();
  await tabs.getByRole('button', { name: 'Turnier' }).click();
  await expect(page).toHaveURL(/\/turnier$/);
  await tabs.getByRole('button', { name: 'Rangliste' }).click();
  await expect(page).toHaveURL(/\/rangliste$/);
  await expect(tabs.getByRole('button', { name: 'Rangliste' })).toHaveAttribute('aria-current', 'page');
  await tabs.getByRole('button', { name: 'Profil' }).click();
  await expect(page.getByRole('heading', { name: 'Profil', exact: true })).toBeVisible();

  // Freies Match: Einrichten und Life-Tracker ohne Leiste
  await tabs.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Freies Match' }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toHaveCount(0);
});

test('Ohne Anmeldung keine Tab-Leiste', async ({ page }) => {
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, contentType: 'application/problem+json', body: '{"status":401}' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toHaveCount(0);
});
