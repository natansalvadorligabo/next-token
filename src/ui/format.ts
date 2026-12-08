import type { Lang } from '../i18n/strings';

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

const locale = (lang: Lang) => (lang === 'pt' ? 'pt-BR' : 'en');

export function pct(p: number, lang: Lang): string {
  const v = p * 100;
  const digits = v !== 0 && Math.abs(v) < 1 ? 2 : 1;
  return `${v.toLocaleString(locale(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

/** A signed percentage-point change, e.g. "−12.3 pts". */
export function points(delta: number, lang: Lang): string {
  const v = delta * 100;
  const s = Math.abs(v).toLocaleString(locale(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const sign = v > 0.05 ? '−' : v < -0.05 ? '+' : '±';
  return `${sign}${s} ${lang === 'pt' ? 'p.p.' : 'pts'}`;
}

export function int(n: number, lang: Lang): string {
  return n.toLocaleString(locale(lang));
}

export function megabytes(mb: number, lang: Lang): string {
  return mb >= 1000
    ? `${(mb / 1000).toLocaleString(locale(lang), { maximumFractionDigits: 1 })} GB`
    : `${Math.round(mb)} MB`;
}

export function bytes(n: number, lang: Lang): string {
  return megabytes(n / 1e6, lang);
}

/** Make a Token's whitespace visible in a Candidate pill. */
export function showWhitespace(text: string): string {
  return text.replace(/ /g, '␣').replace(/\n/g, '↵').replace(/\t/g, '⇥') || '∅';
}
