/* The twelve pictures somebody can choose for themselves: the regulars, who are there on a film evening. They all have the same eyes, and all
   look up to the right, where the screen is. So the light comes from there: a round brighter place in the ground, and a darker side on the left.
   Every picture is a full square of 120 by 120, made for the circle in it, from plain shapes: no typeface, no bitmap, nothing from anywhere else.
   The apps, the browser and the server use the same ids. An id that isn't here has no picture, and the letter of the name is shown (Movo.face in core.js).
     MovoFaces.list         the twelve, in their order: { id, name, ground, art, defs }. name is what a screen reader says
     MovoFaces.get('cat')   one of them, or undefined
     MovoFaces.svg('cat')   the whole drawing, to stand alone
     MovoFaces.use('cat')   the same as one node that points at the sheet this file puts at the top of the page */
(function () {
  const n = (x) => +(+x).toFixed(2), BY = new Map(), F = window.MovoFaces = { list: [] };
  const tag = (t, o, inner) => `<${t}${Object.entries(o).map(([k, v]) => (v === undefined || v === '' ? '' : ` ${k}="${typeof v === 'number' ? n(v) : v}"`)).join('')}${inner === undefined ? '/>' : `>${inner}</${t}>`}`;
  const pens = (id) => {
    let c = 0; const defs = [], name = () => `av-${id}-${++c}`, stops = (l) => l.map((s, i) => { const [col, at, a] = [].concat(s); return tag('stop', { offset: at ?? n(i / (l.length - 1)), 'stop-color': col, 'stop-opacity': a }); }).join('');
    const p = {
      defs, P: (d, fill, o = {}) => tag('path', { d, fill, ...o }), C: (x, y, r, fill, o = {}) => tag('circle', { cx: x, cy: y, r, fill, ...o }), E: (x, y, rx, ry, fill, o = {}) => tag('ellipse', { cx: x, cy: y, rx, ry, fill, ...o }), R: (x, y, w, h, fill, r = 0, o = {}) => tag('rect', { x, y, width: w, height: h, rx: r || undefined, fill, ...o }),
      L: (d, stroke, w, o = {}) => tag('path', { d, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...o }), g: (inner, o = {}) => tag('g', o, [].concat(inner).join('')), turn: (a, inner, x = 60, y = 60) => tag('g', { transform: `rotate(${n(a)} ${n(x)} ${n(y)})` }, [].concat(inner).join('')), move: (x, y, inner, s = 1) => tag('g', { transform: `translate(${n(x)} ${n(y)})${s === 1 ? '' : ` scale(${n(s)})`}` }, [].concat(inner).join('')),
      /* A colour that changes: from the top down, or from x1 y1 to x2 y2 */
      G: (l, x1 = 0, y1 = 0, x2 = 0, y2 = 120) => { const k = name(); defs.push(tag('linearGradient', { id: k, gradientUnits: 'userSpaceOnUse', x1, y1, x2, y2 }, stops(l))); return `url(#${k})`; },
      O: (l, x, y, r) => { const k = name(); defs.push(tag('radialGradient', { id: k, gradientUnits: 'userSpaceOnUse', cx: x, cy: y, r }, stops(l))); return `url(#${k})`; },
      /* Only what lies inside of a shape */
      in: (shape, inner) => { const k = name(); defs.push(tag('clipPath', { id: k }, shape)); return tag('g', { 'clip-path': `url(#${k})` }, [].concat(inner).join('')); },
      /* Everybody has the same eyes: a disc, and the pupil bites through its edge up on the right. skin is the colour around it */
      eye: (x, y, r, skin, white = '#fffaf0') => p.C(x, y, r, white) + p.C(x + r * .518, y - r * .355, r * .477, skin),
      eyes: (x, y, skin, o = {}) => { const r = o.r || 13.5, d = o.d || 18; return p.eye(x - d, y, r, skin, o.white) + p.eye(x + d, y, r, skin, o.white); }
    }; return p; };
  F.make = (id, name, ground, draw) => { const p = pens(id), art = [].concat(draw(p)).join(''); return { id, name, ground, art: `<rect width="120" height="120" fill="${ground.startsWith('#') ? ground : '#000'}"/>${art}`, defs: p.defs.join('') }; };
  F.get = (id) => BY.get(id);
  F.svg = (id, o = '') => `<svg viewBox="0 0 120 120" aria-hidden="true" ${o}><defs>${BY.get(id).defs}</defs>${BY.get(id).art}</svg>`;
  F.use = (id) => `<svg viewBox="0 0 120 120" aria-hidden="true"><use href="#av-${id}"/></svg>`;
  F.sheet = (l, id) => { const s = document.createElement('div'); s.id = id; s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; s.innerHTML = `<svg width="0" height="0"><defs>${l.map((a) => a.defs).join('')}${l.map((a) => `<symbol id="av-${a.id}" viewBox="0 0 120 120">${a.art}</symbol>`).join('')}</defs></svg>`; document.body.prepend(s); };
  const add = (...a) => { const one = F.make(...a); BY.set(one.id, one); F.list.push(one); };

  const glow = (p, c) => p.C(98, 14, 58, c);

  add('cat', 'Cat', '#ff6b3d', (p) => {
    const D = '#22110c', head = 'M20 29.5C20 24 24.8 21.6 29 24.8L45 37C49.6 35.7 54.6 35 60 35S70.4 35.7 75 37L91 24.8C95.2 21.6 100 24 100 29.5V72C100 88 108 100 112 122H8C12 100 20 88 20 72Z';
    return [glow(p, '#ff8458'), p.P(head, D), p.in(p.P(head, '#000'), [p.P('M0 0H30C22 40 30 90 48 122H0Z', '#120706')]), p.P('M27 34.5L39 43.5C33.5 46.5 29.5 50 27 54Z', '#a8431f', { 'stroke-linejoin': 'round', stroke: '#a8431f', 'stroke-width': 2 }), p.P('M93 34.5L81 43.5C86.5 46.5 90.5 50 93 54Z', '#a8431f', { 'stroke-linejoin': 'round', stroke: '#a8431f', 'stroke-width': 2 }),
      p.eyes(60, 63, D), p.P('M54.8 80.5H65.2C66.6 80.5 67.2 82.2 66.1 83.2L61.3 87.3C60.5 88 59.5 88 58.7 87.3L53.9 83.2C52.8 82.2 53.4 80.5 54.8 80.5Z', '#ff9d7d'),
      p.L('M29 84L15 81M30 91.5L17 94M91 84L105 81M90 91.5L103 94', '#ff9d7d', 2.4)];
  });

  add('owl', 'Owl', '#12503f', (p) => {
    const B = '#f0a93b', S = '#c97c22', body = 'M25 21C24.5 17.8 28 15.7 30.7 17.6C38.5 23 48.5 25.5 60 25.5S81.5 23 89.3 17.6C92 15.7 95.5 17.8 95 21C94 27 95.5 34 98 42C101.5 54 103 66 103 80V122H17V80C17 66 18.5 54 22 42C24.5 34 26 27 25 21Z';
    const row = (y, l) => l.map((x) => p.P(`M${x - 7} ${y}A7 7 0 0 0 ${x + 7} ${y}Z`, S)).join('');
    return [glow(p, '#1c6652'), p.P(body, B), p.in(p.P(body, '#000'), [p.P('M0 0H28C24 34 26 60 32 122H0Z', S), p.P('M120 58C104 66 92 86 94 122H120Z', S), p.P('M0 58C16 66 28 86 26 122H0Z', '#a8611a')]),
      p.C(41, 52, 21.5, '#ffe3ad'), p.C(79, 52, 21.5, '#ffe3ad'), p.C(41, 52, 16.5, '#3a1c0c'), p.C(79, 52, 16.5, '#3a1c0c'), p.eyes(60, 52, '#3a1c0c', { d: 19 }),
      p.P('M60 57.5C64.5 57.5 67 61 65.5 65L61.8 74.5C61.2 76.2 58.8 76.2 58.2 74.5L54.5 65C53 61 55.5 57.5 60 57.5Z', '#12503f'), row(88, [45, 60, 75]), row(99, [52.5, 67.5]), row(110, [45, 60, 75])];
  });

  add('ghost', 'Ghost', '#5a54e6', (p) => {
    const W = '#f7f5ff', K = '#2a2470', body = 'M96 50C96 30.5 81 16 62.5 16S29 30.5 29 50C29 67 26.5 77 16.5 85.5C12.5 89 14 94 19 95C28 96.8 36.5 95.8 43 91.5C48.5 101.5 60 103.5 68 96.5C74 103 85 104.5 93 98.5C95.5 96.5 96.5 94 96.5 90.5Z';
    return [glow(p, '#726cf3'), p.P(body, W), p.in(p.P(body, '#000'), [p.P('M54 10C36 26 38 58 41 74C43.5 86 40 94 34 100H0V0Z', '#cfcaf6')]), p.C(45.5, 51, 15.1, K), p.C(78.5, 51, 15.1, K), p.eyes(62, 51, K, { d: 16.5 }), p.E(62, 77, 4.6, 5.8, K),
      p.C(17, 44, 2.4, '#a9a4ff'), p.C(107, 76, 2.8, '#a9a4ff'), p.C(80, 110, 1.8, '#a9a4ff')];
  });

  add('dog', 'Dog', '#8fd0f5', (p) => {
    const B = '#c9773a', D = '#6b3517', head = 'M30 58C30 38 43 26 60 26S90 38 90 58V76C90 92 100 100 104 122H16C20 100 30 92 30 76Z';
    return [glow(p, '#b2e1fb'), p.P(head, B), p.in(p.P(head, '#000'), [p.P('M0 0H40C32 40 34 80 46 122H0Z', '#a85c27'), p.P('M60 20H100V62C100 74 88 80 77 78C64 76 58 66 58 54Z', D)]),
      p.P('M41 29C30 21 16 27 13 45C11 59 12 73 17 81C21 87 29 85 31 77C33 67 33 49 41 41C44 37 45 32 41 29Z', D), p.P('M79 29C90 21 104 27 107 45C109 59 108 73 103 81C99 87 91 85 89 77C87 67 87 49 79 41C76 37 75 32 79 29Z', D),
      p.C(43.5, 57, 13, '#fffaf0'), p.in(p.C(43.5, 57, 13, '#000'), p.C(43.5 + 13 * .518, 57 - 13 * .355, 13 * .477, D)), p.eye(76.5, 57, 13, D), p.E(60, 82, 19, 14, '#fbe3c6'), p.P('M52 73.5C52 70.8 55.5 69.5 60 69.5S68 70.8 68 73.5C68 77.5 63.5 81 60 81S52 77.5 52 73.5Z', '#2a140a'), p.L('M60 81V87', '#2a140a', 2.6),
      p.P('M27 104C38 110 82 110 93 104L96 113C84 119.5 36 119.5 24 113Z', '#e23d3d'), p.C(60, 115.5, 5.5, '#ffd65c')];
  });

  add('popcorn', 'Popcorn', '#0d7a84', (p) => {
    const cup = 'M27 60H93L85.5 122H34.5Z', corn = (x, y, s, r, c = '#ffe6a0', d = '#f3c257') => p.g([p.C(-7, 3, 8, d), p.C(6.5, 4.5, 7.5, d), p.C(-3.5, -5, 8.5, c), p.C(6, -3.5, 7.5, c), p.C(0, 4, 7, c), p.C(2, -1, 2.2, d)], { transform: `translate(${x} ${y}) rotate(${r}) scale(${s})` });
    return [glow(p, '#1a919b'), corn(98, 24, .82, 30), corn(37, 45, 1.05, -20), corn(83, 47, 1.05, 60), corn(52, 35, 1.15, 10), corn(71, 36, 1.1, 100), corn(60, 50, 1.2, 40), corn(30, 57, .85, 80), corn(90, 58, .85, 10),
      p.P(cup, '#fff6e6'), p.in(p.P(cup, '#000'), [p.P('M27 58H38L43 122H32Z', '#1b2a56'), p.P('M52 58H68L66 122H54Z', '#1b2a56'), p.P('M82 58H94L87 122H77Z', '#1b2a56'), p.R(20, 58, 80, 9, '#fff6e6'), p.R(20, 66, 80, 2.5, '#d9cdb8')]),
      p.C(42, 87, 16.5, '#1b2a56'), p.C(78, 87, 16.5, '#1b2a56'), p.eyes(60, 87, '#1b2a56')];
  });

  add('moon', 'Moon', '#141c46', (p) => {
    const at = [60, 61, 41], K = '#141c46';
    return [glow(p, '#1f2a62'), p.C(60, 61, 47, '#2a3675'), p.C(...at, '#ffe08a'), p.in(p.C(...at, '#000'), [p.P('M46 10C24 34 24 90 58 110H0V10Z', '#e9b54a'), p.C(82, 88, 7, '#e9b54a'), p.C(63, 95, 4, '#e9b54a'), p.C(91, 74, 3.5, '#e9b54a'), p.C(52, 29, 5, '#d49c33')]), p.C(44, 58, 15.1, K), p.C(80, 58, 15.1, K), p.eyes(62, 58, K),
      p.P('M17 24L18.8 29.2L24 31L18.8 32.8L17 38L15.2 32.8L10 31L15.2 29.2Z', '#ffe08a'), p.C(104, 98, 2.2, '#ffe08a'), p.C(101, 20, 1.8, '#ffe08a'), p.C(14, 82, 1.8, '#ffe08a'), p.C(34, 9, 1.6, '#ffe08a')];
  });

  add('ticket', 'Ticket', '#ffa3c4', (p) => {
    const W = '#93164a', t = 'M14 37A6 6 0 0 1 20 31H100A6 6 0 0 1 106 37V50A10.5 10.5 0 0 0 106 71V84A6 6 0 0 1 100 90H20A6 6 0 0 1 14 84V71A10.5 10.5 0 0 0 14 50Z';
    return [glow(p, '#ffbdd5'), p.turn(8, p.P(t, '#d8427f')), p.turn(-12, [p.P(t, W), p.in(p.P(t, '#000'), [p.P('M0 20H34L22 100H0Z', '#6f0c36')]), p.L('M85.5 37V84', '#ffa3c4', 2.6, { 'stroke-dasharray': '.1 6.6' }), p.eyes(50, 61, W, { d: 17.5 })])];
  });

  add('curtain', 'Behind the curtain', '#16060a', (p) => {
    const D = '#a81428', side = (f) => p.g([p.P('M0 0H50C49.5 36 42 64 21 85C24 97 27 110 27 122H0Z', '#d8283c'), p.P('M16 0H27C27 38 23 66 12 84L6 82C13 60 16 34 16 0Z', D), p.P('M38.5 0H50C49.5 36 42 64 21 85L17 83C31 65 38 38 38.5 0Z', D), p.P('M8 90C11 101 12 111 12 122H20C20 110 18 98 15 89Z', D), p.P('M0 78C9 80 17 79.5 24 76.5L26.5 85.5C18 90.5 9 91 0 89Z', '#ffc14d')], f ? { transform: 'matrix(-1 0 0 1 120 0)' } : {});
    return [p.C(60, 66, 46, '#2c0d15'), p.eyes(60, 64, '#2c0d15', { d: 14.5, r: 12.5 }), side(0), side(1), p.P('M0 0H120V15C112 26 100 26 92 16C84 27 68 27 60 16C52 27 36 27 28 16C20 26 8 26 0 15Z', '#ef4153'), p.P('M0 0H120V8H0Z', D)];
  });

  add('sofa', 'Sofa', '#f5dfba', (p) => {
    const B = '#2c58b4', D = '#1d3f8a', L = '#4a77d6';
    return [glow(p, '#fdedd0'), p.R(0, 98, 120, 24, '#e3bf8a'), p.R(27, 98, 6, 12, '#7a4a1e', 2), p.R(87, 98, 6, 12, '#7a4a1e', 2), p.P('M24 46A15 15 0 0 1 39 31H81A15 15 0 0 1 96 46V88H24Z', B), p.P('M24 46A15 15 0 0 1 39 31H46C36 36 34 60 36 88H24Z', D),
      p.eyes(60, 50.5, B, { d: 17 }), p.P('M30 80A6 6 0 0 1 36 74H84A6 6 0 0 1 90 80V94H30Z', L), p.L('M60 75V93', B, 2.4), p.P('M13 69A10.5 10.5 0 0 1 34 69V92H86V69A10.5 10.5 0 0 1 107 69V95A6 6 0 0 1 101 101H19A6 6 0 0 1 13 95Z', B), p.P('M13 69A10.5 10.5 0 0 1 23.5 58.5C18 66 18 84 21 101H19A6 6 0 0 1 13 95Z', D), p.L('M34 92H86', D, 2.4)];
  });

  add('mug', 'Mug', '#a9dec3', (p) => {
    const T = '#e34b34', D = '#b5301e', cup = 'M21 48H87V86A20 20 0 0 1 67 106H41A20 20 0 0 1 21 86Z';
    return [glow(p, '#c5ecd8'), p.R(0, 100, 120, 22, '#7fc4a3'), p.L('M86 59H91A13 13 0 0 1 91 86H85', D, 8.5), p.P(cup, T), p.in(p.P(cup, '#000'), [p.P('M17 40H33C28 66 32 92 47 108H17Z', D)]), p.E(54, 48, 33, 7.8, '#fff2dc'), p.E(54, 49.4, 27.5, 5.2, '#7a3516'), p.eyes(54, 76, T, { d: 15.5 }),
      p.L('M44 34C38 27 50 22 44 13', '#fffaf0', 5), p.L('M62 34C56 27 68 20 62 9', '#fffaf0', 5)];
  });

  add('reel', 'Film reel', '#ffd23f', (p) => {
    const K = '#262841', hole = (a, r = 24.5) => [60 + r * Math.sin((a * Math.PI) / 180), 60 - r * Math.cos((a * Math.PI) / 180)];
    return [glow(p, '#ffe07a'), p.P('M60 104C84 104 96 108 122 122V104C106 96 92 90 76 84Z', '#8a3b12'), p.L('M76 97.5L122 113', '#ffd23f', 3.4, { 'stroke-dasharray': '.1 8' }), p.C(60, 60, 45, K), p.in(p.C(60, 60, 45, '#000'), [p.P('M52 10C28 34 30 86 58 110H0V10Z', '#16172b')]), p.C(60, 60, 41, 'none', { stroke: '#4a4d75', 'stroke-width': 1.8 }), [108, 180, 252].map((a) => p.C(...hole(a), 10.5, '#ffd23f')).join(''), p.C(60, 62, 4.2, '#4a4d75'), p.eye(43, 44.5, 13.5, K), p.eye(77, 44.5, 13.5, K)];
  });

  add('lolly', 'Ice lolly', '#c3e64d', (p) => {
    const K = '#ee3d7c', D = '#c01f5b', bar = 'M29 47A31 31 0 0 1 60 16C64.5 16 68.5 16.9 72.3 18.6A8.5 8.5 0 0 0 80.5 30.5A8.5 8.5 0 0 0 91 43.5V84A7 7 0 0 1 84 91H36A7 7 0 0 1 29 84Z';
    return [glow(p, '#d8f27c'), p.turn(8, [p.R(53, 86, 14, 40, '#e2b06a', 6.5), p.R(53, 86, 5.5, 40, '#c48f49', 2.5), p.P(bar, K), p.in(p.P(bar, '#000'), [p.P('M24 10H46C36 34 36 66 42 96H24Z', D), p.P('M24 71C33 65 40 79 49 73S64 65 72 72S86 75 96 67V96H24Z', '#fff2dc'), p.P('M24 71C31 67 36 73.5 41.3 74.8C40.3 82 40.7 90 42 96H24Z', '#e8d3b4')]), p.eyes(59, 53.5, K, { d: 16.5 })])];
  });

  const begin = () => F.sheet(F.list, 'av-sheet'); if (document.body) begin(); else document.addEventListener('DOMContentLoaded', begin);
})();
