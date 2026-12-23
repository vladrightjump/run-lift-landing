import type { EventConfig } from '../../../../../../shared/content/eventConfig';
import { MAX_HERO_TITLE, type EventTexts, type FormatStep } from '../../../../../../shared/content/eventTexts';
import { areEroareIndexata } from '../ajutoare';
import { Camp, Grup } from '../primitive';

type Props = {
  ciorna: EventConfig;
  seteaza: <K extends keyof EventConfig>(cheie: K, valoare: EventConfig[K]) => void;
  erori: Map<string, string>;
};

type PropsText = {
  eticheta: string;
  cheie: string;
  valoare: string;
  ajutor?: string;
  randuri: number;
  erori: Map<string, string>;
  onSchimba: (valoare: string) => void;
};

const CampText = ({ eticheta, cheie, valoare, ajutor, randuri, erori, onSchimba }: PropsText) => (
  <Camp eticheta={eticheta} cheie={cheie} ajutor={ajutor} eroare={erori.get(cheie)}>
    {(p) => <textarea {...p} rows={randuri} value={valoare} onChange={(e) => onSchimba(e.target.value)} />}
  </Camp>
);

/** „Textele paginii”: titlul mare, descrierea, etapele formatului și rezumatul de la înscriere. */
export const GrupTexte = ({ ciorna, seteaza, erori }: Props) => {
  const { texts } = ciorna;
  const schimba = (nou: Partial<EventTexts>) => seteaza('texts', { ...texts, ...nou });
  const schimbaEtapa = (i: number, nou: Partial<FormatStep>) =>
    schimba({ steps: texts.steps.map((e, j) => (j === i ? { ...e, ...nou } : e)) as EventTexts['steps'] });

  return (
    <Grup
      titlu="Textele paginii"
      ajutor="Ce scrie pe landing și lângă formularul de înscriere. O ediție nouă pornește cu textele celei dinainte."
      areEroare={areEroareIndexata(erori, 'texts')}
      rezumat={texts.heroTitle}
    >
      <Camp
        eticheta="Titlul mare"
        cheie="texts.heroTitle"
        ajutor={`Ultimul cuvânt e colorat. Cel mult ${MAX_HERO_TITLE} de caractere.`}
        eroare={erori.get('texts.heroTitle')}
      >
        {(p) => <input {...p} value={texts.heroTitle} onChange={(e) => schimba({ heroTitle: e.target.value })} />}
      </Camp>
      <CampText eticheta="Textul de sub titlu" cheie="texts.heroDescription" randuri={3} erori={erori}
        valoare={texts.heroDescription} onSchimba={(heroDescription) => schimba({ heroDescription })} />
      <CampText eticheta="Introducerea formatului" cheie="texts.formatIntro" randuri={4} erori={erori}
        valoare={texts.formatIntro} onSchimba={(formatIntro) => schimba({ formatIntro })} />
      {texts.steps.map((etapa, i) => {
        const cheie = `texts.steps.${i}`;
        return [
          <Camp key={`${cheie}.name`} eticheta={`Etapa ${i + 1}: numele`} cheie={`${cheie}.name`} eroare={erori.get(`${cheie}.name`)}>
            {(p) => <input {...p} value={etapa.name} onChange={(e) => schimbaEtapa(i, { name: e.target.value })} />}
          </Camp>,
          <CampText key={`${cheie}.intro`} eticheta={`Etapa ${i + 1}: fraza de început`} cheie={`${cheie}.intro`} randuri={2} erori={erori}
            valoare={etapa.intro} onSchimba={(intro) => schimbaEtapa(i, { intro })} />,
          <CampText key={`${cheie}.details`} eticheta={`Etapa ${i + 1}: detaliile`} cheie={`${cheie}.details`} randuri={4} erori={erori}
            ajutor="Câte un detaliu pe rând."
            valoare={etapa.details.join('\n')} onSchimba={(v) => schimbaEtapa(i, { details: v.split('\n') })} />,
        ];
      })}
      <CampText eticheta="Pe scurt" cheie="texts.summary" randuri={4} erori={erori}
        ajutor="Lângă formular și pe /inscriere. Câte un punct pe rând; data și locul se adaugă singure pe landing."
        valoare={texts.summary.join('\n')} onSchimba={(v) => schimba({ summary: v.split('\n') })} />
    </Grup>
  );
};
