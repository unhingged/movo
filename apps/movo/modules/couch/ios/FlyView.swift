import ExpoModulesCore
import UIKit

/// What lies in it comes from another place on the screen and settles where it belongs. tvOS moves it all by itself (Core Animation). It flies just while a whole page is being built behind it, and the app
/// has no time then to put it a little further sixty times a second: it would stand still and jump.
final class FlyView: ExpoView, CAAnimationDelegate {
  /// It is there. A clock in JavaScript would say so too early when the way began late
  let onLands = EventDispatcher()
  /// How far from its place it begins, to the right and down, and how large it is there
  var from = [0.0, 0.0, 1.0]
  /// How much of the way is done, in even steps of time
  var curve = [0.0, 1.0]
  var ms = 900.0
  private var left = false

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil, !left, from.count == 3, curve.count > 1 else { return }
    left = true
    let way = CAKeyframeAnimation(keyPath: "transform")
    way.values = curve.map { done in
      let rest = 1 - done, size = 1 + (from[2] - 1) * rest
      return NSValue(caTransform3D: CATransform3DScale(CATransform3DMakeTranslation(from[0] * rest, from[1] * rest, 0), size, size, 1))
    }
    way.calculationMode = .linear
    way.duration = ms / 1000
    way.delegate = self
    layer.add(way, forKey: "flies")
  }

  /// Also when the TV goes to its Home Screen on the way: then it is over at once
  func animationDidStop(_ animation: CAAnimation, finished: Bool) { onLands() }
}
