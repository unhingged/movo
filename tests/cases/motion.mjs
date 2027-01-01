// See how movo moves. The screen itself says it isn't part of movo, so this goes over real pages: a poster out and home again, the menu,
// a sheet, a question's answer and a message. What moves, how long and on which curve has to be the same. The screen's own moments,
// with less movement and in a narrow window too, are played by `npm run motion` in web/.
const RECORD = () => {
  // The runner opens the prototype without movement
  window.MovoCheck = undefined; document.documentElement.dataset.motion = 'on'; window.moved = [];
  if (window.recording) return; window.recording = true;
  const play = Element.prototype.animate, curve = (e) => ['glide', 'snap', 'pop', 'soft', 'leave'].find((n) => getComputedStyle(document.documentElement).getPropertyValue(`--mo-${n}`).replace(/\s+/g, '') === String(e).replace(/\s+/g, '')) ?? e;
  Element.prototype.animate = function (frames, o) {
    const own = ['mo-fly', 'mo-old', 'mo-done', 'mo-gone', 'light', 'sheet', 'dim', 'alert', 'toast', 'side', 'poster'].find((c) => this.classList.contains(c)) ?? (this.tagName === 'MAIN' ? 'page' : this.closest('.side') ? 'menu' : null), props = [...new Set(frames.flatMap((f) => Object.keys(f)))].filter((k) => k !== 'offset').sort().join('+');
    if (own && o.duration !== 1) window.moved.push(`moves: ${own} ${o.duration} ms${o.delay && own !== 'poster' ? ` after ${o.delay}` : ''} ${curve(o.easing)} ${props}${own === 'page' ? ` from ${frames[0].translate} ${frames[0].scale}` : ''}`);
    return play.call(this, frames, o);
  };
};

// A poster that leaned towards the mouse settles again. Safari's engine notices at another moment that a page moved under a mouse that stands
// still, so there the lists leave this one out. That it leans and settles is looked at below, in both engines
const TILT = 'moves: poster 420 ms glide transform';
// Over when nothing is about to move or still moves, and three pictures in a row brought nothing new. How long that takes is up to the computer
const rest = (t) => t.page.evaluate(() => new Promise((ok, no) => {
  const until = performance.now() + 15_000; let calm = 0, n = -1;
  const look = () => {
    const moves = document.getAnimations().some((a) => a.timeline === document.timeline && (a.pending || a.playState === 'running') && a.effect.getComputedTiming().endTime !== Infinity);
    calm = moves || window.moved.length !== n ? 0 : calm + 1; n = window.moved.length;
    if (calm > 2) ok(); else if (performance.now() > until) no(new Error('it never came to rest')); else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}));
const leans = (n) => !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(getComputedStyle(n).transform);

export default async (t) => {
  // Each thing once and in order of its name: how many posters there are is data. `there`: what shows that the way is over
  const moves = async (name, run, there) => { await t.page.evaluate(RECORD); await run(); await there(); t.step = name; await t.page.waitForTimeout(700); await rest(t); t.looks[name] = [...new Set(await t.page.evaluate(() => window.moved))].filter((m) => !t.safari || m !== TILT).sort(); };
  await t.go('discover');
  await t.see('Popular this week');
  // Chosen by hand, so the featured titles don't move on by themselves in between
  await t.press('Show Shōgun');
  await t.page.evaluate(RECORD);
  const poster = t.page.locator(`${t.scope} .card .poster`).first();
  await poster.hover();
  await t.comes(() => poster.evaluate(leans), true, 'a poster under the mouse leans');
  await t.page.mouse.move(2, 2, { steps: 4 });
  await t.comes(() => poster.evaluate(leans), false, 'it still leans after the mouse has left');
  await moves('a poster flies to its page', () => t.press('Paddington 2'), () => t.see('More like this'));
  await moves('and home again', () => t.press('Back'), () => t.see('Popular this week'));
  await moves('another section', () => t.press('Library'), () => t.gone('Popular this week'));
  await moves('back to one that was seen', () => t.press('Discover'), () => t.see('Popular this week'));
  await t.press('Paddington 2');
  await moves('a sheet comes', () => t.press('Get it'), () => t.see('Cancel'));
  await moves('and goes', () => t.press('Cancel'), () => t.gone('Cancel'));
  await t.press('Get it');
  await moves('done, with a message', () => t.press('Get it'), () => t.gone('Cancel'));
};
