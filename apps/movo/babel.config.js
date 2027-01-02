const path = require('node:path');

/**
 * Apple rounds every corner with a continuous curve: it begins earlier and runs softly into the straight side. React Native draws a quarter of a circle until it is told `borderCurve: 'continuous'`.
 * This says it beside every radius in src/, for the iPhone, the iPad and the Apple TV only, so nobody writes it by hand. Circles stay circles, and a capsule gets the curve that Apple gives its own.
 * It has to stand in this file: Metro notices a change here, but not one in a file that this one reads.
 */
const RADIUS = /^border(?:(?:Top|Bottom)(?:Left|Right|Start|End)|(?:Start|End)(?:Start|End))?Radius$/, WIDTH = /^borderWidth$/, SIDES = /^border(?:Top|Bottom|Left|Right|Start|End)(?:Width|Color)$/;
function corners({ types: t }) {
  const named = (p) => (t.isObjectProperty(p) && !p.computed ? String(p.key.name ?? p.key.value) : ''), has = (o, what) => o.properties.some((p) => what.test(named(p)));
  const says = (k, v) => t.objectProperty(t.identifier(k), t.stringLiteral(v)), curve = () => says('borderCurve', 'continuous');
  const moving = (p) => p.isCallExpression() && p.get('callee').isIdentifier() && /^useAnimated(?:Style|Props)$/.test(p.node.callee.name);
  const rounds = (at) => { let yes = false; at.traverse({ ObjectExpression(o) { if (has(o.node, RADIUS)) yes = true; } }); return yes; };
  return {
    name: 'movo-corners',
    visitor: {
      // Before anything else, because Reanimated's own step takes whole functions away
      Program(all) {
        all.traverse({
          ObjectExpression(at) { if (has(at.node, RADIUS) && !has(at.node, /^borderCurve$/) && !at.findParent(moving)) at.node.properties.push(curve()); },
          JSXAttribute(at) {
            if (at.node.name.name !== 'style') return;
            const moved = [], lines = []; let said = false;
            at.get('value').traverse({
              // A line all around: React Native draws it as a quarter of a circle, unless the box cuts what is in it. Then Core Animation draws it, with the curve. Whoever wants something to stand out of such a box says `overflow: 'visible'`
              ObjectExpression(o) { said ||= has(o.node, /^overflow$/); if (has(o.node, WIDTH) && !has(o.node, SIDES)) lines.push(o.node); },
              // Reanimated only takes what moves, so the curve stands in a style of its own before it
              Identifier(x) {
                const from = x.isReferencedIdentifier() && x.scope.getBinding(x.node.name)?.path;
                if (from && from.isVariableDeclarator() && moving(from.get('init')) && rounds(from.get('init'))) moved.push(x);
              },
            });
            if (!said) for (const o of lines) o.properties.push(says('overflow', 'hidden'));
            for (const { node, parent } of moved) {
              if (t.isArrayExpression(parent)) parent.elements.splice(parent.elements.indexOf(node), 0, t.objectExpression([curve()]));
              else if (t.isJSXExpressionContainer(parent)) parent.expression = t.arrayExpression([t.objectExpression([curve()]), node]);
            }
          },
        });
      },
    },
  };
}

module.exports = (api) => {
  const apple = api.caller((c) => c?.platform === 'ios' || c?.platform === 'tvos');
  // Only for our own files: Expo keeps its faster way for all the others
  return { presets: ['babel-preset-expo'], overrides: apple ? [{ test: (file) => !!file && file.startsWith(path.join(__dirname, 'src') + path.sep), plugins: [corners] }] : [] };
};
module.exports.corners = corners;
