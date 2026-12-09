import { useState } from 'react';
import type { Standing, Tournament } from '../../api/types';
import sprite from '../../avatars/sprite.svg?raw';
import { AWARD_NAMES, coinColor } from '../../domain/awards';
import { avatarView, initials } from '../../domain/avatars';
import { tournamentTitle } from '../../domain/format';
import { MANA_HEX, SHARE_HEIGHT, SHARE_WIDTH, fileName, pickAwards, presetSvg, subtitle } from '../../domain/shareImage';
import { AWARD_PATHS } from './Awards';

const W = SHARE_WIDTH;
const H = SHARE_HEIGHT;
const DISPLAY = '"Big Shoulders Display", "Arial Narrow", sans-serif';
const TEXT = 'Inter, system-ui, sans-serif';
const INK = '#f2f0ea';
const MUTED = '#a6a3b3';
const GOLD = '#e8c26a';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Profilbild als Bild: Wesen aus dem Sprite, hochgeladenes Foto, sonst `null` (Initialen). */
async function avatarImage(s: Standing): Promise<HTMLImageElement | null> {
  const view = avatarView(s.avatar, s.display_name);
  try {
    if (view.kind === 'preset') {
      const svg = presetSvg(sprite, view.preset.key, MANA_HEX[view.preset.mana] ?? GOLD);
      return svg ? await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`) : null;
    }
    if (view.kind === 'image') return await loadImage(view.url);
  } catch {
    // Bild nicht ladbar: Initialen
  }
  return null;
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** Höchstens zwei Zeilen; die zweite wird bei Bedarf gekürzt. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const words = text.split(' ');
  let first = '';
  let i = 0;
  while (i < words.length && ctx.measureText(first ? `${first} ${words[i]}` : words[i]).width <= maxWidth) {
    first = first ? `${first} ${words[i]}` : words[i];
    i++;
  }
  if (!first) return [fitText(ctx, text, maxWidth)];
  return [first, fitText(ctx, words.slice(i).join(' '), maxWidth)];
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

async function drawAvatar(ctx: CanvasRenderingContext2D, s: Standing, colors: string | null, x: number, y: number, r: number) {
  ctx.save();
  circle(ctx, x, y, r);
  ctx.fillStyle = '#262632';
  ctx.fill();
  ctx.clip();
  const img = await avatarImage(s);
  if (img) {
    ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  } else {
    const c = coinColor(colors);
    ctx.fillStyle = MANA_HEX[c] ?? GOLD;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = '#121218';
    ctx.font = `700 ${Math.round(r * 0.72)}px ${TEXT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials(s.display_name), x, y + 2);
  }
  ctx.restore();
}

function drawCoin(ctx: CanvasRenderingContext2D, kind: string, color: string, x: number, y: number, r: number) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#3a3324');
  g.addColorStop(0.7, '#1d1a14');
  ctx.save();
  circle(ctx, x, y, r);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = color === GOLD ? '#8a7440' : color;
  ctx.globalAlpha = color === GOLD ? 1 : 0.7;
  ctx.stroke();
  ctx.globalAlpha = 1;
  const size = r * 1.12;
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 32, size / 32);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of AWARD_PATHS[kind] ?? AWARD_PATHS.player_of_the_night) ctx.stroke(new Path2D(d));
  ctx.restore();
}

/** Teilen-Bild 1080 × 1350 (Format A „Podest“, Entwurf vom 29.11.2026). */
export async function renderShareImage(t: Tournament): Promise<Blob> {
  await Promise.all([document.fonts.load(`800 120px ${DISPLAY}`), document.fonts.load(`700 40px ${TEXT}`), document.fonts.load(`400 30px ${TEXT}`)]).catch(
    () => undefined,
  );
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kein Canvas');
  const colorsOf = (id: string) => t.entries.find((e) => e.player_id === id)?.colors ?? null;

  // Hintergrund
  const bg = ctx.createRadialGradient(W / 2, 0, 40, W / 2, 200, H);
  bg.addColorStop(0, '#2a2418');
  bg.addColorStop(0.55, '#15151c');
  bg.addColorStop(1, '#101016');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const M = 76;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = `800 54px ${DISPLAY}`;
  ctx.fillText('TOPSTACK', M, 110);
  ctx.textAlign = 'right';
  ctx.fillStyle = MUTED;
  ctx.font = `400 34px ${TEXT}`;
  ctx.fillText(fitText(ctx, t.group_name, 520), W - M, 108);

  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `800 170px ${DISPLAY}`;
  ctx.fillText(fitText(ctx, tournamentTitle(t).toUpperCase(), W - 2 * M), M, 300);
  ctx.fillStyle = MUTED;
  ctx.font = `400 38px ${TEXT}`;
  ctx.fillText(subtitle(t), M, 362);

  // Podest 2 – 1 – 3
  const place = (s: Standing) => s.final_place ?? s.rank;
  const podium = [...t.standings].filter((s) => place(s) <= 3).sort((a, b) => place(a) - place(b));
  const slots: Record<number, { x: number; r: number; block: number }> = {
    1: { x: W / 2, r: 104, block: 170 },
    2: { x: W / 2 - 320, r: 82, block: 120 },
    3: { x: W / 2 + 320, r: 82, block: 90 },
  };
  const base = 960;
  for (const s of podium) {
    const p = place(s);
    const slot = slots[Math.min(p, 3)];
    const top = base - slot.block;
    const bw = 280;
    ctx.fillStyle = p === 1 ? '#4a3d1f' : '#262632';
    ctx.beginPath();
    ctx.roundRect(slot.x - bw / 2, top, bw, slot.block, [18, 18, 0, 0]);
    ctx.fill();
    ctx.fillStyle = p === 1 ? GOLD : MUTED;
    ctx.font = `800 ${p === 1 ? 96 : 76}px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(p), slot.x, top + slot.block / 2 + 30);
    ctx.fillStyle = MUTED;
    ctx.font = `400 30px ${TEXT}`;
    ctx.fillText(`${s.match_points} Pkt`, slot.x, top - 22);
    ctx.fillStyle = INK;
    ctx.font = `700 40px ${TEXT}`;
    ctx.fillText(fitText(ctx, s.display_name, 300), slot.x, top - 66);
    const cy = top - 110 - slot.r;
    if (p === 1) {
      ctx.save();
      circle(ctx, slot.x, cy, slot.r + 10);
      ctx.fillStyle = GOLD;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      const cw = 84;
      const ch = 52;
      const cx0 = slot.x - cw / 2;
      const cyTop = cy - slot.r - 26 - ch;
      ctx.moveTo(cx0, cyTop + ch);
      ctx.lineTo(cx0 + cw * 0.08, cyTop + ch * 0.25);
      ctx.lineTo(cx0 + cw * 0.3, cyTop + ch * 0.55);
      ctx.lineTo(cx0 + cw * 0.5, cyTop);
      ctx.lineTo(cx0 + cw * 0.7, cyTop + ch * 0.55);
      ctx.lineTo(cx0 + cw * 0.92, cyTop + ch * 0.25);
      ctx.lineTo(cx0 + cw, cyTop + ch);
      ctx.closePath();
      ctx.fill();
    }
    await drawAvatar(ctx, s, colorsOf(s.player_id), slot.x, cy, slot.r);
  }

  // Awards
  const picked = pickAwards(t.awards ?? []);
  if (picked.length) {
    const colW = (W - 2 * M) / picked.length;
    picked.forEach((a, i) => {
      const x = M + colW * i + colW / 2;
      const color = MANA_HEX[coinColor(a.first ? colorsOf(a.first.player_id) : null)] ?? GOLD;
      drawCoin(ctx, a.kind, a.who.includes(' und ') ? GOLD : color, x, 1066, 54);
      ctx.textAlign = 'center';
      ctx.fillStyle = INK;
      ctx.font = `700 29px ${TEXT}`;
      const lines = wrapText(ctx, AWARD_NAMES[a.kind] ?? a.kind, colW - 16);
      lines.forEach((line, n) => ctx.fillText(line, x, 1160 + n * 34));
      ctx.fillStyle = MUTED;
      ctx.font = `400 27px ${TEXT}`;
      ctx.fillText(fitText(ctx, a.who, colW - 16), x, 1160 + lines.length * 34 + 4);
    });
  }

  // Fuß
  ctx.textAlign = 'left';
  ctx.fillStyle = MUTED;
  ctx.font = `400 28px ${TEXT}`;
  ctx.fillText('topstack.win', M, H - 64);
  const winnerColors = podium[0] ? (colorsOf(podium[0].player_id) ?? '') : '';
  [...winnerColors.toLowerCase()]
    .filter((c) => 'wubrg'.includes(c))
    .forEach((c, i, all) => {
      circle(ctx, W - M - 14 - (all.length - 1 - i) * 38, H - 74, 14);
      ctx.fillStyle = MANA_HEX[c];
      ctx.fill();
    });

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Kein Bild'))), 'image/png'));
}

/** „Bild teilen“ unter der Siegerehrung: Teilen-Menü des Handys, sonst Herunterladen. */
export function ShareImageButton({ t }: { t: Tournament }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const share = async () => {
    setBusy(true);
    setNote(null);
    try {
      const blob = await renderShareImage(t);
      const file = new File([blob], fileName(t), { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `TopStack: ${tournamentTitle(t)}` });
        } catch {
          // abgebrochen
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setNote('Bild heruntergeladen.');
      }
    } catch {
      setNote('Das Bild ließ sich nicht erstellen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <button className="btn big" onClick={() => void share()} disabled={busy} data-testid="share-image">
        {busy ? 'Bild wird erstellt …' : 'Bild teilen'}
      </button>
      {note && (
        <p className="muted small" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
