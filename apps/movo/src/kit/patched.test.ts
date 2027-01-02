import { expect, test } from 'bun:test';
import { join } from 'node:path';

/** What we changed in a package of somebody else's, in patches/. It holds for one version only, so it has to be made again with a new one. */
test('expo-router still has our lines about the finger that closes a page', async () => {
  const read = (file: string) => Bun.file(join(import.meta.dir, '../../node_modules/expo-router/ios/LinkPreview', file)).text(), [moves, takes] = [await read('LinkZoomTransition.swift'), await read('LinkPreviewNativeModule.swift')];
  const has = [
    // At its top a quick finger, one that rested first, or one that begins in the bar closes the page. Any other one that moves down is for the picture
    moves.includes('guard context.willBegin, PullSense.isAtTop(self?.pulled?.view) else { return false }') && moves.includes('return self?.sense.closes ?? (context.velocity.dy >= rect.quick ?? 0)') && ['quick', 'rests', 'still', 'within'].every((one) => takes.includes(`@Field var ${one}: Double?`)),
    // It is asked in the first 10 points of a finger, when even a quick one is still speeding up, so this one watches a moment longer. What it goes by is tried in pull.test.ts
    moves.includes('final class PullSense: UIGestureRecognizer') && moves.includes('page.view.addGestureRecognizer(sense)'),
    // The left edge goes by where the finger began, not by where it is when the system asks
    moves.includes('let x = self?.sense.from?.x ?? location.x') && moves.includes('if let maxX = rect.maxX, x > maxX { return false }'),
    // A row that was moved along goes back first, except from the very edge
    moves.includes('if let rim = rect.rim, x > rim, self?.sense.isAlong == true { return false }') && takes.includes('@Field var rim: Double?'),
    // The system gives up without asking when the first step from the edge is a long one
    moves.includes('guard !isAskedAside, !isCovered, page?.view.window != nil else { return }'),
    // On an iPhone the bar isn't in the page, so it's heard there too: UIKit's own pull gives up when a finger is very quick
    moves.includes('if sense.view != nil { nav.view.addGestureRecognizer(sense) }'),
    // One that moves up or to the left never does
    moves.includes('if context.velocity.dx <= abs(context.velocity.dy) { return false }'),
    // The bar's own fingers are heard, and only while the page is in front
    moves.includes('nav.view.addGestureRecognizer(found)') && moves.includes('if window == nil { takePullBack() }'),
  ];
  expect(has.every(Boolean) ? 'it has' : 'expo-router lost our lines: pulling a title down at its top would close it at every speed, and not at all from the bar. Make patches/expo-router@….patch again for this version, see README, and build the app anew').toBe('it has');
});
