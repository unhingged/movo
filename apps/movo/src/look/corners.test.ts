import { transformSync, traverse, types as t, type NodePath } from '@babel/core';
import generate from '@babel/generator';
import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'node:path';

/* Every corner on an iPhone, an iPad and an Apple TV has Apple's curve. babel.config.js says it beside every radius, so here stands only what it can't see. */

const ROOT = join(import.meta.dir, '../..'), config = require(join(ROOT, 'babel.config.js')) as { corners: object };
const RADIUS = /^border\w*Radius$/, bare = { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx', 'typescript'] as const } };
const through = (code: string) => transformSync(code, { ...bare, filename: 'x.tsx', plugins: [config.corners], retainLines: true } as object)!.code!.replace(/\s+/g, ' ').replaceAll('"', "'").trim();
/** The way Metro does it */
const built = (file: string, platform: string) => transformSync("export const a = { borderRadius: 12 };", { filename: join(ROOT, file), cwd: ROOT, root: ROOT, configFile: join(ROOT, 'babel.config.js'), babelrc: false, caller: { name: 'metro', bundler: 'metro', platform, engine: 'hermes', isDev: false, projectRoot: ROOT } } as object)!.code!;

test('a radius gets the curve, wherever it stands', () => {
  expect(through('const a = StyleSheet.create({ x: { borderRadius: 3 } })')).toContain("{ borderRadius: 3, borderCurve: 'continuous' }");
  expect(through('const a = <View style={[x, on && { borderTopLeftRadius: r }]} />')).toContain("{ borderTopLeftRadius: r, borderCurve: 'continuous' }");
  expect(through('const a = { ...(i ? {} : { borderBottomEndRadius: 4 }) }')).toContain("{ borderBottomEndRadius: 4, borderCurve: 'continuous' }");
  expect(through('const f = ({ borderRadius }) => borderRadius')).not.toContain('borderCurve');
});
test('a line all around is drawn with the curve too, because the box cuts what is in it', () => {
  expect(through('const a = <View style={[fill, { borderRadius: r, borderWidth: 1 }]} />')).toContain("borderWidth: 1, overflow: 'hidden', borderCurve: 'continuous'");
  expect(through('const a = <View style={[{ borderRadius: r, borderWidth: 1 }, on && { overflow: "visible" }]}><B /></View>')).not.toContain('hidden');
  // A ring that turns has one side in another colour, which Core Animation can't draw
  expect(through("const a = <View style={{ borderRadius: r, borderWidth: 1, borderTopColor: 'red' }} />")).not.toContain('overflow');
});
test('a radius that moves has the curve beside it, not in what Reanimated moves', () => {
  const said = through('function A() { const cut = useAnimatedStyle(() => ({ borderRadius: 16 * t.value })); return <B><C style={[x, cut]}><D /></C><E style={cut} /></B>; }');
  expect(said).toContain('({ borderRadius: 16 * t.value })');
  expect(said).toContain("style={[x, { borderCurve: 'continuous' }, cut]}");
  expect(said).toContain("style={[{ borderCurve: 'continuous' }, cut]}");
});
test('only our own files, and only for Apple', () => {
  expect(built('src/kit/x.tsx', 'ios')).toContain('continuous');
  expect(built('src/kit/x.tsx', 'android')).not.toContain('continuous');
  expect(built('src/kit/x.tsx', 'web')).not.toContain('continuous');
  expect(built('node_modules/x/x.js', 'ios')).not.toContain('continuous');
});

test('nothing in the app goes around it', async () => {
  const around: string[] = [];
  let curves = 0;
  for await (const file of new Glob('{src,modules}/**/*.{ts,tsx}').scan(ROOT)) {
    if (/\.test\.tsx?$|\.d\.ts$/.test(file)) continue;
    const code = await Bun.file(join(ROOT, file)).text();
    if (!/Radius|borderCurve|CORNER|\brx\b/.test(code)) continue;
    const say = (at: NodePath, why: string) => { around.push(`${file}:${at.node.loc?.start.line} ${why}`); };
    if (/borderCurve/.test(code)) around.push(`${file} says borderCurve by hand. Leave it out, babel.config.js does it`);
    const { ast } = transformSync(code, { ...bare, filename: join(ROOT, file), ast: true, code: false, plugins: [config.corners] } as object)!;
    traverse(ast!, {
      JSXElement(at) {
        const style = at.node.openingElement.attributes.find((a) => t.isJSXAttribute(a) && a.name.name === 'style'), said = style && generate(style).code;
        if (!said || !/borderWidth/.test(said) || !/overflow: ['"]hidden/.test(said) || /overflow/.test(code.slice(style.start!, style.end!))) return;
        const out = code.slice(at.node.openingElement.end!, at.node.end!).match(/(left|right|top|bottom|inset|margin\w*): ?(pt\(|px\()?-[^,}]*/);
        if (out) say(at, `has a line around it, so it cuts what is in it, and something stands out (${out[0]}). Say overflow: 'visible'`);
      },
      ObjectProperty(at) {
        const { key, computed } = at.node, name = t.isIdentifier(key) ? key.name : t.isStringLiteral(key) ? key.value : '';
        if (name === 'borderCurve') curves++;
        if (!RADIUS.test(name) || !at.parentPath.isObjectExpression()) return;
        if (computed) return say(at, 'has a radius under a computed name');
        const moves = at.findParent((p) => p.isCallExpression() && t.isIdentifier(p.node.callee) && p.node.callee.name.startsWith('useAnimated'));
        if (!moves) { if (file.startsWith('modules')) say(at, 'has a radius outside of src'); return; }
        const kept = moves.parentPath, name_ = kept?.isVariableDeclarator() && t.isIdentifier(kept.node.id) ? kept.node.id.name : '';
        // Beside every use of it in a style stands the curve
        const uses = moves.scope.getBinding(name_)?.referencePaths ?? [];
        if (!uses.length || !uses.every((u) => t.isArrayExpression(u.parent) && JSON.stringify(u.parent.elements[u.parent.elements.indexOf(u.node as t.Identifier) - 1] ?? 0).includes('borderCurve'))) say(at, 'moves a radius, and the curve isn\'t beside it: give what useAnimatedStyle makes straight to `style`, with a name of its own');
      },
      CallExpression(at) {
        // It isn't there on the thread where Reanimated works, and the app would close
        if (t.isMemberExpression(at.node.callee) && t.isIdentifier(at.node.callee.object, { name: 'CORNER' }) && at.findParent((p) => p.isCallExpression() && t.isIdentifier(p.node.callee) && p.node.callee.name.startsWith('useAnimated'))) say(at, 'asks CORNER while something moves: ask before, and take the number');
      },
      AssignmentExpression(at) { if (t.isMemberExpression(at.node.left) && RADIUS.test(t.isIdentifier(at.node.left.property) ? at.node.left.property.name : t.isStringLiteral(at.node.left.property) ? at.node.left.property.value : '')) say(at, 'sets a radius later'); },
      JSXAttribute(at) { if (/^r[xy]$/.test(String(at.node.name.name)) && t.isJSXIdentifier((at.parent as t.JSXOpeningElement).name, { name: 'Rect' })) say(at, 'draws a round corner as SVG, which has no curve: use a View'); },
    });
  }
  expect(around).toEqual([]);
  // So that this test isn't empty itself
  expect(curves).toBeGreaterThan(250);
}, 30000);
