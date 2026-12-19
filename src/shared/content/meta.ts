/**
 * Meta pentru share/SEO, injectată în `index.html` la build printr-un plugin Vite
 * (`transformIndexHtml` din `vite.config.ts`).
 *
 * De ce build-time și nu runtime: scraper-ele de share (Facebook/WhatsApp/X)
 * citesc HTML-ul STATIC, fără să ruleze JS. Deci Open Graph trebuie să fie deja
 * în HTML la momentul servirii — de asta injectăm la build, nu din React.
 *
 * De ce nu numește niciun eveniment: HTML-ul se schimbă doar la deploy, iar Google
 * îl recitește când vrea el. Titlul cu „19 septembrie 2026" a stat în rezultatele
 * căutării trei luni după cursă. Textul de aici descrie Run + Lift și rămâne adevărat
 * între evenimente; data și locul ediției publicate le arată pagina, la runtime.
 */
import { EDITION } from './edition';

export const META = {
  /** Și titlul tabului: pe homepage și pe paginile care nu-și pun unul al lor, ca `/admin`. */
  title: `${EDITION.brand} · Antrenamente în grup în Chișinău`,

  /** Sub 160 de caractere: atât încape în rezultatul Google. */
  description:
    'Comunitate din Chișinău care se antrenează împreună în stil HYROX: alergare, forță, ' +
    'evenimente și program online. Vino la un antrenament de probă.',

  /** URL canonic / og:url. */
  url: EDITION.urls.site,

  /** Imaginea de share, cu versiune (anti-cache). */
  ogImage: `${EDITION.urls.site}/og.png?v=${EDITION.ogImageVersion}`,

  /** Alt-textul imaginii de share. */
  ogImageAlt: `${EDITION.brand} — alergare și forță, Chișinău. Alergi. Ridici. Repeți.`,
} as const;

/**
 * Meta pentru `/antrenament`.
 *
 * Pagina are shell-ul ei de build tocmai ca să poată avea cardul ăsta: linkul
 * lipit în story sau în Telegram arăta altfel cardul paginii principale.
 *
 * Nu urmărește conținutul săptămânii, deliberat: asta ar fi cerut randare per
 * cerere, adică infrastructură nouă pentru un card. Meta rămâne injectată
 * static, cum o cer scraperele de share, care nu rulează JS.
 */
export const META_ANTRENAMENT = {
  title: `Antrenamentul săptămânii — ${EDITION.brand}`,
  description:
    'Antrenamentul de alergare al săptămânii, așa cum îl facem la Run + Lift. ' +
    'Se schimbă în fiecare săptămână, la aceeași adresă.',
  url: `${EDITION.urls.site}/antrenament`,
  // Aceeași imagine ca pagina principală: descrie Run + Lift, nu un eveniment.
  ogImage: `${EDITION.urls.site}/og.png?v=${EDITION.ogImageVersion}`,
  ogImageAlt: `${EDITION.brand} — antrenamentul săptămânii.`,
} as const;

/** Mapare placeholder → valoare, folosită de plugin-ul Vite din `vite.config.ts`. */
export const META_PLACEHOLDERS: Record<string, string> = {
  '%META_TITLE%': META.title,
  '%META_DESCRIPTION%': META.description,
  '%META_URL%': META.url,
  '%META_OG_IMAGE%': META.ogImage,
  '%META_OG_IMAGE_ALT%': META.ogImageAlt,
};

/** Aceleași placeholdere, valorile paginii de antrenament. */
const META_PLACEHOLDERS_ANTRENAMENT: Record<string, string> = {
  '%META_TITLE%': META_ANTRENAMENT.title,
  '%META_DESCRIPTION%': META_ANTRENAMENT.description,
  '%META_URL%': META_ANTRENAMENT.url,
  '%META_OG_IMAGE%': META_ANTRENAMENT.ogImage,
  '%META_OG_IMAGE_ALT%': META_ANTRENAMENT.ogImageAlt,
};

/**
 * Ce set de valori primește fiecare shell. Cheia e numele fișierului, pentru că
 * exact asta primește plugin-ul Vite.
 */
export const META_PER_SHELL: Record<string, Record<string, string>> = {
  'index.html': META_PLACEHOLDERS,
  'antrenament.html': META_PLACEHOLDERS_ANTRENAMENT,
};
