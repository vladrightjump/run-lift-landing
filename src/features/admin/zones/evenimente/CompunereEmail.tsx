import shared1 from './EvenimenteStyles.module.css';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../../../../shared/ui/Button';
import type { Recipient } from './emailAudience';

type Props = {
  subiect: string;
  onSubiect: (subiect: string) => void;
  text: string;
  onText: (text: string) => void;
  /** Câmpurile pe care le completează trimiterea din ecranul ăsta. */
  variabile: readonly string[];
  exempluSubiect: string;
  exempluText: string;
  /** Cine primește, în ordinea paginării. */
  destinatari: readonly Recipient[];
  previewIdx: number;
  onPreviewIdx: (idx: number) => void;
  /** Aceeași substituție ca la trimitere, altfel ai verifica alt text decât cel care pleacă. */
  completeaza: (text: string, destinatar: Recipient) => string;
  faraDestinatar: string;
  /** Deasupra subiectului: alegerea șablonului. */
  inainte?: ReactNode;
  /** Sub mesaj: ce se adaugă singur și ce nu se completează. */
  subMesaj?: ReactNode;
};

/**
 * Subiectul, mesajul cu câmpuri inserabile și previzualizarea pe destinatar.
 *
 * Doar compunerea. Cine primește, zăvorul și confirmarea diferă între difuzare
 * și anunț, deci rămân în ecranele lor. Indexul previzualizării vine din afară
 * pentru că se întoarce la primul destinatar când se schimbă selecția.
 */
export const CompunereEmail = ({
  subiect, onSubiect, text, onText, variabile, exempluSubiect, exempluText,
  destinatari, previewIdx, onPreviewIdx, completeaza, faraDestinatar, inainte, subMesaj,
}: Props) => {
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const ultimul = Math.max(0, destinatari.length - 1);
  const pvIdx = Math.min(previewIdx, ultimul);
  const pv = destinatari.length ? destinatari[pvIdx] : null;

  const insereaza = (v: string) => {
    const el = textRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const s = el.selectionStart;
      onText(text.slice(0, s) + v + text.slice(el.selectionEnd));
      window.setTimeout(() => {
        el.focus();
        el.selectionStart = el.selectionEnd = s + v.length;
      }, 0);
    } else {
      onText(text + v);
    }
  };

  return (
    <>
      <div className={shared1['admin-email-compose']} data-css="admin-email-compose">
        {inainte}

        <label className={shared1['admin-email-field']} data-css="admin-email-field">
          <span className={shared1['admin-email-label']} data-css="admin-email-label">Subiect</span>
          <input
            type="text"
            placeholder={exempluSubiect}
            value={subiect}
            onChange={(e) => onSubiect(e.target.value)}
          />
        </label>

        <div className={shared1['admin-email-field']} data-css="admin-email-field">
          <div className={shared1['admin-email-body-head']} data-css="admin-email-body-head">
            <span className={shared1['admin-email-label']} data-css="admin-email-label">Mesaj</span>
            <div className={shared1['admin-email-vars']} data-css="admin-email-vars">
              <span>Inserează câmp:</span>
              {variabile.map((v) => (
                <button key={v} type="button" onClick={() => insereaza(v)}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          <textarea
            ref={textRef}
            rows={12}
            placeholder={exempluText}
            value={text}
            onChange={(e) => onText(e.target.value)}
          />
          {subMesaj}
        </div>
      </div>

      <div className={shared1['admin-email-preview']} data-css="admin-email-preview">
        <div className={shared1['admin-email-preview-head']} data-css="admin-email-preview-head">
          <span className={shared1['admin-email-label']} data-css="admin-email-label">Previzualizare cu datele destinatarului</span>
          <div className={shared1['admin-email-pager']} data-css="admin-email-pager">
            <Button compact variant="secondary" size="small" onClick={() => onPreviewIdx(Math.max(0, pvIdx - 1))}>
              ‹
            </Button>
            <span>{pv ? `${pvIdx + 1} / ${destinatari.length}` : '0 / 0'}</span>
            <Button compact variant="secondary" size="small" onClick={() => onPreviewIdx(Math.min(ultimul, pvIdx + 1))}>
              ›
            </Button>
          </div>
        </div>
        {pv ? (
          <div className={shared1['admin-email-preview-body']} data-css="admin-email-preview-body">
            <div className={shared1['admin-email-preview-meta']} data-css="admin-email-preview-meta">
              <span className="to">
                Către: {pv.nume} &lt;{pv.email}&gt;
              </span>
              <span className="subject">{completeaza(subiect, pv)}</span>
            </div>
            <div className={shared1['admin-email-preview-text']} data-css="admin-email-preview-text">{completeaza(text, pv)}</div>
          </div>
        ) : (
          <div className={shared1['admin-email-preview-empty']} data-css="admin-email-preview-empty">
            {faraDestinatar}
          </div>
        )}
      </div>
    </>
  );
};
