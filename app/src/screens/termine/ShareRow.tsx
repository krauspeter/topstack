import { useState } from 'react';
import { whatsappUrl } from '../../domain/share';

/**
 * Teilen in WhatsApp (Phase 6, AP-4, T11): WhatsApp direkt mit fertigem Text, dazu das
 * Teilen-Menü des Handys und „Text kopieren“. Keine Kopplung, der Text geht über wa.me.
 */
export function ShareRow({ text, label = 'In WhatsApp teilen' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="share-row">
      <a className="btn whatsapp" href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
      <div className="row">
        {canShare && (
          <button type="button" className="btn ghost" onClick={() => void navigator.share({ text }).catch(() => undefined)}>
            Andere App …
          </button>
        )}
        <button type="button" className="btn ghost" onClick={() => void copy()}>
          {copied ? 'Kopiert' : 'Text kopieren'}
        </button>
      </div>
    </div>
  );
}
