// Covers show what is begun and what is watched, and the library ends with what isn't here yet
export const phone = true;
export default async (t) => {
  const on = (what) => t.page.locator(`${t.scope} .ph-grid [aria-label${what}]`).count();
  t.is(await on('="Watched"'), 2, 'ticks'); if (await on('$="% watched"') < 3) throw new Error('bars are missing');
  await t.see('Not here yet'); await t.see('Ask, and Nóra decides.');
  await t.press('Ask for Dune'); await t.press('Ask'); await t.see('Nóra hears about Dune');
  await t.as('nora', 'library'); await t.see('Press Get, and movo looks for it right away.'); await t.gone('Ask, and Nóra decides.');
  await t.as('mate', 'library'); await t.see('Tell Nóra if you want one of them.');
};
