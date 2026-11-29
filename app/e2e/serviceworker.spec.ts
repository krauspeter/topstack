import { expect, test } from '@playwright/test';

/**
 * Service Worker und Cloudflare Access (ADR-0021): Der Rückweg von der Access-Anmeldung
 * (/cdn-cgi/access/authorized) und alles unter /api/ muss ans Netz gehen. Lieferte der Service
 * Worker dort die App aus dem Zwischenspeicher, setzte Cloudflare nie das Anmelde-Cookie und
 * man blieb auf Beta abgemeldet (gefunden am 29.11.2026 in Chrome am PC).
 */
test.use({ serviceWorkers: 'allow' });

test('Cloudflare-Rückweg und API gehen am Service Worker vorbei', async ({ page }) => {
  await page.goto('/');
  // Warten, bis der Service Worker die Seite kontrolliert (nach dem ersten Laden einmal neu laden)
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready) !== undefined);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  // Gegenprobe: eine normale App-Seite kommt aus dem Service Worker
  const app = await page.goto('/profil');
  expect(app?.fromServiceWorker()).toBe(true);

  for (const path of ['/cdn-cgi/access/authorized?nonce=x&state=y', '/api/v1/return?next=%2F']) {
    const response = await page.goto(path);
    expect(response?.fromServiceWorker(), path).toBe(false);
  }
});
