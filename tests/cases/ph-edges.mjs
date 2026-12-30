// Lying across, the left edge makes the picture brighter or darker and the right one the film louder or quieter
import { plays, shape } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  t.is(await shape(t), 'wide', 'how it lies'); await plays(t);
  const b = await t.page.locator(`${t.scope} .wp-touch`).boundingBox(), v = (f) => t.proto(f), dim = () => v(() => window.screens[0].wp.light), vol = () => v(() => window.screens[0].wp.like.vol);
  // The phone stands in the test: its left edge is at the top of the page, and "up" is to the right
  const pull = async (at, by) => { const x = b.x + b.width / 2, y = b.y + b.height * at; await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.page.mouse.move(x + by / 2, y, { steps: 4 }); await t.page.mouse.move(x + by, y, { steps: 4 }); await t.page.mouse.up(); };
  t.step = 'pull down at the left edge'; await pull(.1, -100); const a = await dim(); if (a > .8) throw new Error(`it is still ${a} bright`);
  t.step = 'pull up at the left edge'; await pull(.1, 100); if (await dim() <= a) throw new Error('it did not get brighter');
  t.step = 'pull down at the right edge'; const was = await vol(); await pull(.9, -100); if (await vol() >= was) throw new Error('it did not get quieter');
  t.is(await shape(t), 'wide', 'still lying across');
};
