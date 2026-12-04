import { type Page, expect, test } from '@playwright/test';
import { whatsNewEntries } from '../src/whatsNew';

async function startMatch(page: Page, options: { timeLimit?: string; colors?: [string[], string[]] } = {}) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Freies Match' }).click();
  await page.getByLabel('Spieler 1', { exact: true }).fill('Anna');
  await page.getByLabel('Spieler 2', { exact: true }).fill('Ben');
  for (const [i, names] of (options.colors ?? []).entries()) {
    const group = page.getByRole('group', { name: `Farben für Spieler ${i + 1}` });
    for (const name of names) await group.getByRole('button', { name, exact: true }).click();
  }
  if (options.timeLimit) await page.getByRole('button', { name: options.timeLimit, exact: true }).click();
  await page.getByRole('button', { name: 'Weiter zum W20-Wurf' }).click();

  const anna = page.getByRole('button', { name: 'Anna würfelt' });
  const ben = page.getByRole('button', { name: 'Ben würfelt' });
  const start = page.getByRole('button', { name: 'Ich beginne' });
  // Bei Gleichstand setzt die App die Würfel zurück, dann wird neu gewürfelt.
  await expect(async () => {
    if (await anna.isEnabled()) await anna.click();
    if (await ben.isEnabled()) await ben.click();
    await expect(start).toBeEnabled({ timeout: 2500 });
  }).toPass({ timeout: 30_000 });
  await start.click();
}

test('Lebenspunkte zählen, Rückgängig, Spielstand übersteht Neuladen', async ({ page }) => {
  // Anna: Blau (voreingestellt) plus Rot = mehrfarbig, Ben: farblos
  await startMatch(page, { colors: [['Rot'], ['Farblos']] });
  await expect(page.locator('section.half').nth(0)).toHaveCSS('background-color', 'rgb(214, 179, 90)');
  await expect(page.locator('section.half').nth(1)).toHaveCSS('background-color', 'rgb(75, 77, 85)');
  await expect(page.getByRole('img', { name: 'Blau-Rot (mehrfarbig)' })).toBeVisible();
  await expect(page.getByTestId('life-p1')).toHaveText('20');
  await expect(page.getByTestId('life-p2')).toHaveText('20');

  await page.getByRole('button', { name: 'Ben −1' }).click();
  await expect(page.getByTestId('life-p2')).toHaveText('19');

  // Langes Drücken zählt in Fünferschritten
  await page.getByRole('button', { name: 'Anna −1' }).hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId('life-p1')).toHaveText('15');

  await page.reload();
  await expect(page.getByTestId('life-p1')).toHaveText('15');
  await expect(page.getByTestId('life-p2')).toHaveText('19');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByTestId('life-p1')).toHaveText('20');
});

test('Best-of-3 bis zum Matchsieg', async ({ page }) => {
  await startMatch(page);

  const concede = async (who: string) => {
    await page.getByRole('button', { name: 'Menü' }).click();
    await page.getByRole('button', { name: `${who} gibt auf` }).click();
    await page.getByRole('button', { name: 'Ja, Spiel beenden' }).click();
  };

  await concede('Ben');
  await expect(page.getByRole('heading', { name: /Ben, wer beginnt Spiel 2/ })).toBeVisible();
  await page.getByRole('button', { name: 'Ich beginne' }).click();
  await expect(page.getByTestId('score')).toContainText('Spiel 2');
  await expect(page.getByTestId('life-p2')).toHaveText('20');

  await concede('Ben');
  await expect(page.getByTestId('match-winner')).toHaveText('Anna gewinnt');
  await expect(page.getByText('2:0')).toBeVisible();
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
});

test('Draftplätze auslosen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Draftplätze auslosen' }).click();
  for (const name of ['Anna', 'Ben', 'Chris', 'Dana', 'Eli']) {
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Name').press('Enter');
  }
  await page.getByRole('button', { name: 'Plätze auslosen' }).click();
  await expect(page.getByTestId('seats').locator('li')).toHaveCount(5, { timeout: 5000 });
  await expect(page.getByRole('button', { name: /Booster 1, nach links/ })).toBeVisible();
  await page.getByRole('button', { name: /Booster 1, nach links/ }).click();
  await expect(page.getByRole('button', { name: /Booster 2, nach rechts/ })).toBeVisible();
  // Umschalter unter dem Tisch wählt den Booster direkt
  const pick = page.getByRole('group', { name: 'Booster wählen' });
  await expect(pick.getByRole('button', { name: /Booster 2/ })).toHaveAttribute('aria-pressed', 'true');
  await pick.getByRole('button', { name: /Booster 3/ }).click();
  await expect(page.getByRole('button', { name: /Booster 3, nach links/ })).toBeVisible();
});

test('Zeitlimit: nach Ablauf Hinweis, Unentschieden beendet das Match', async ({ page }) => {
  await page.clock.install();
  await startMatch(page, { timeLimit: '40 min' });
  await expect(page.getByLabel('Restzeit')).toContainText(/(40:00|39:[0-5]\d)/);

  await page.clock.fastForward('40:05');
  await expect(page.getByRole('dialog', { name: 'Zeit abgelaufen' })).toBeVisible();
  await page.getByRole('button', { name: 'Verstanden' }).click();
  await expect(page.getByTestId('score')).toContainText('Zeit!');

  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Spiel unentschieden beenden' }).click();
  await page.getByRole('button', { name: 'Ja, unentschieden' }).click();
  await expect(page.getByTestId('match-winner')).toHaveText('Unentschieden');
  await expect(page.getByText('nach Zeitablauf')).toBeVisible();
});

test('Startbildschirm zeigt, welches Update läuft', async ({ page }) => {
  await page.route('**/api/v1/health', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'ok', build: { pr: '999', sha: 'abcdef1', time: '' } }),
    }),
  );
  await page.goto('/');
  const build = page.getByTestId('build');
  // Die E2E-Builds tragen Update #100 (vite --mode e2e); der Server meldet ein anderes Update
  await expect(build).toContainText('Update #100');
  await expect(build).toContainText(/v\d+\.\d+\.\d+/);
  await expect(build).toContainText('Server #999');
});

test('Was ist neu erscheint nach einem Update einmal', async ({ page }) => {
  // Beim ersten Start nichts, die Version wird nur gemerkt
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Was ist neu' })).toHaveCount(0);
  const version = await page.evaluate(() => localStorage.getItem('topstack.seenVersion'));
  expect(version).toMatch(/^\d+\.\d+\.\d+/);

  // Als käme man von einer älteren Version: Hinweis nur, wenn es Einträge zur Version gibt
  await page.evaluate(() => localStorage.setItem('topstack.seenVersion', '0.0.1'));
  await page.reload();
  const entries = whatsNewEntries(version!);
  const dialog = page.getByRole('dialog', { name: 'Was ist neu' });
  if (entries.length === 0) {
    await expect(dialog).toHaveCount(0);
    return;
  }
  await expect(dialog).toContainText(entries[0]);
  await dialog.getByRole('button', { name: 'Alles klar' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('Staging zeigt das Beta-Band, Produktion nicht', async ({ page }) => {
  let env = 'staging';
  await page.route('**/api/v1/health', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'ok', environment: env, build: { pr: '', sha: '', time: '' } }),
    }),
  );
  await page.goto('/');
  const band = page.getByRole('note', { name: 'Testumgebung' });
  await expect(band).toBeVisible();
  await expect(page).toHaveTitle('TopStack Beta');

  env = 'prod';
  await page.reload();
  await expect(page.getByRole('button', { name: 'Freies Match' })).toBeVisible();
  await expect(band).toHaveCount(0);
});
