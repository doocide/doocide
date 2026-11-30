import { useEffect, useState, type ReactNode } from 'react';
import { loadTemplateIndexText } from '@packs';
import { appBase, readFragment } from '../format/codec';
import { formatDate, t, useLang } from '../i18n';
import { nativeName } from '../i18n/languages';
import { Dialog, Icon, REPO_URL } from './ui';

export function SafetyDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title={t('safety.title')} onClose={onClose}>
      <ul className="safety">
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n}>
            <Icon name="shield" size={18} />
            <span>{t(`safety.${n}`)}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function AboutDialog({ onClose, onLegal }: { onClose: () => void; onLegal: () => void }) {
  return (
    <Dialog title={t('about.title')} onClose={onClose}>
      <p>{t('about.body')}</p>
      <p>{t('about.method')}</p>
      <p className="muted">{t('about.license')}</p>
      <p>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          {REPO_URL.replace('https://', '')}
        </a>
      </p>
      <p>
        <button className="link-button" onClick={onLegal}>
          {t('legal.title')}
        </button>
      </p>
      <p className="muted small">{t('about.version', { version: __VERSION__ })}</p>
    </Dialog>
  );
}

/** When the privacy and terms text last changed: the date of the release that ships the change. */
const LEGAL_UPDATED = '2026-11-30';
const HOST_PRIVACY_URL = 'https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement';
const CONTACT = 'open@doocide.com';

/** A translated line with a link where its {name} placeholder is, so each language puts it where it reads best. */
function withLink(key: string, name: string, link: ReactNode) {
  const [before, after] = t(key, { [name]: '\n' }).split('\n');
  return (
    <>
      {before}
      {link}
      {after}
    </>
  );
}

const outside = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {text}
  </a>
);

export function LegalDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title={t('legal.title')} onClose={onClose}>
      <div className="legal">
        <p className="muted small">{t('legal.updated', { date: formatDate(LEGAL_UPDATED, true) })}</p>
        <h3>{t('legal.privacy')}</h3>
        <p>{t('legal.intro')}</p>
        <ul>
          <li>{t('legal.device')}</li>
          <li>{t('legal.links')}</li>
          <li>{withLink('legal.hosting', 'statement', outside(HOST_PRIVACY_URL, t('legal.statement')))}</li>
          <li>{t('legal.backups')}</li>
          <li>{t('legal.children')}</li>
        </ul>
        <h3>{t('legal.terms')}</h3>
        <ul>
          <li>{withLink('legal.free', 'repo', outside(REPO_URL, REPO_URL.replace('https://', '')))}</li>
          <li>{t('legal.warranty')}</li>
          <li>{t('legal.yours')}</li>
          <li>{t('legal.liability')}</li>
          <li>{t('legal.changes')}</li>
        </ul>
        <h3>{t('legal.contact')}</h3>
        <p>{withLink('legal.questions', 'email', <a href={`mailto:${CONTACT}`}>{CONTACT}</a>)}</p>
      </div>
    </Dialog>
  );
}

/**
 * "#privacy" opens the privacy and terms page over whatever is showing, the lock screen included. It
 * only shows fixed text: closing it takes the "#privacy" out of the address.
 */
export function LegalFromLink() {
  useLang();
  const asked = () => readFragment(location.hash).type === 'privacy';
  const [open, setOpen] = useState(asked);
  useEffect(() => {
    const check = () => setOpen(asked());
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);
  if (!open) return null;
  return (
    <LegalDialog
      onClose={() => {
        history.replaceState(history.state, '', appBase(location.href));
        setOpen(false);
      }}
    />
  );
}

interface TemplateInfo {
  name: string;
  title: string;
  lang: string;
  options: number;
  factors: number;
}

function readIndex(text: string | null): TemplateInfo[] | null {
  if (!text) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw)) return null;
    return raw.flatMap((x) =>
      x && typeof x.name === 'string' && /^[a-z0-9-]{1,64}$/.test(x.name)
        ? [{ name: x.name, title: String(x.title).slice(0, 200), lang: String(x.lang).slice(0, 35), options: Number(x.options) || 0, factors: Number(x.factors) || 0 }]
        : [],
    );
  } catch {
    return null;
  }
}

export function TemplatesDialog({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const [templates, setTemplates] = useState<TemplateInfo[] | null | 'loading'>('loading');
  useEffect(() => {
    loadTemplateIndexText().then((text) => setTemplates(readIndex(text)));
  }, []);
  return (
    <Dialog title={t('templates.title')} onClose={onClose}>
      {templates === 'loading' && <p className="muted">{t('common.loading')}</p>}
      {templates === null && <p className="callout warn">{t('templates.unavailable')}</p>}
      {Array.isArray(templates) && (
        <ul className="template-list">
          {templates.map((tpl) => (
            <li key={tpl.name}>
              <button className="template-card" onClick={() => onPick(tpl.name)}>
                <span className="dc-title" dir="auto" lang={tpl.lang}>
                  {tpl.title}
                </span>
                <span className="dc-meta">
                  {t('library.counts', { options: tpl.options, factors: tpl.factors })} · {nativeName(tpl.lang)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
