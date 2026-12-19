/**
 * Regulile de igienă ale repo-ului, ca funcții pure. Le folosesc `curatenie.ts`
 * (raportul) și `tests/unit/igiena.test.ts` (garda din CI).
 */

/** Se scrie imediat după calea unui document șters, ca mențiunea să rămână validă. */
const NOTA_ISTORIC = '(în istoricul git)';

const CALE_DOC = /docs\/(?:plans|ideation|reviews|features)\/[\w.-]+\.(?:md|html)/g;

/** Documentele pe care un text le dă drept existente în repo. */
export const referinteDocs = (text: string): string[] => [
  ...new Set(
    [...text.matchAll(CALE_DOC)]
      .filter((m) => !text.slice(m.index + m[0].length).replace(/^[`)\]]*\s*/, '').startsWith(NOTA_ISTORIC))
      .map((m) => m[0])
  ),
];

/** După atâtea zile, un plan necitat e fie livrat și uitat, fie abandonat. */
const ZILE_PLAN = 30;

/** Planurile vechi pe care nu le citează nimic din afara dosarului de planuri. */
export const planuriDeVerificat = (
  planuri: readonly string[],
  citate: ReadonlySet<string>,
  acum: Date
): string[] =>
  planuri.filter((cale) => {
    const data = /\/(\d{4}-\d{2}-\d{2})-/.exec(cale)?.[1];
    if (!data || citate.has(cale)) return false;
    return (acum.getTime() - new Date(`${data}T00:00:00Z`).getTime()) / 86_400_000 > ZILE_PLAN;
  });

/** Ce se reface singur la `npm ci`, la build sau la teste. Restul nu se șterge. */
const REGENERABIL =
  /(^|\/)(node_modules|dist|coverage|test-results|playwright-report|\.vercel|\.DS_Store|supabase\/\.temp)(\/|$)|\.tsbuildinfo$/;

/** Din `git status --porcelain --ignored`: ce s-ar pierde odată cu worktree-ul. */
export const fisiereDePastrat = (status: string): string[] =>
  status
    .split('\n')
    .filter(Boolean)
    .map((linie) => linie.slice(3))
    .filter((cale) => !REGENERABIL.test(cale));
