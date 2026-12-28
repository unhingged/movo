// A name finds the person and what they are in, and Back returns to the search
export default async (t) => {
  await t.type('Search movies, series and people', 'ryan');
  await t.see('Known for');
  await t.see('With Ryan Gosling');
  await t.look('found');
  await t.press('Ryan Gosling');
  await t.see('2 titles');
  await t.see('La La Land');
  await t.look('person');
  await t.press('Back');
  await t.see('Known for');
  t.is(await t.page.inputValue(`${t.scope} [aria-label="Search movies, series and people"]`), 'ryan', 'the field');
};
