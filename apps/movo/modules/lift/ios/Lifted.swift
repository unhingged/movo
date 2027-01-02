import UIKit

/// What is chosen on an Apple TV, as the TV shows it itself: it grows a little, gets one thin edge of light and a soft shadow, leans towards the finger on the remote, and a soft light moves over it with the finger.
/// The TV moves all of it. Nothing here runs picture by picture, so a row that scrolls at the same time stays even. Sizes are in units of the TV (1920 x 1080).
final class Lifted {
  /// Measured on tvOS 27, on a picture that the TV moves itself: how white the light is in its middle, how it fades (from the middle to its rim), and how large it is against the longer side of the picture
  private static let light = 0.2, fades: [(at: Double, much: Double)] = [(0, 1), (0.25, 0.95), (0.41, 0.8), (0.57, 0.5), (0.73, 0.2), (0.89, 0.05), (1, 0)], reach = 0.945

  /// How much longer its longer side gets. The TV does it like that, so a small picture grows by the same step as a large one
  var more: CGFloat = 0 { didSet { if on, more != oldValue { place() } } }
  /// Or how large it gets, where that is fixed
  var grow: CGFloat = 1 { didSet { if on, grow != oldValue { place() } } }
  /// So much shorter what it lifts is at rest. Its edge of light gets longer and shorter with it, or it would stay around nothing for a moment
  var less: CGFloat = 0
  /// How far it goes, for what stands under something that grows
  var shift = CGPoint.zero { didSet { if on, shift != oldValue { place() } } }
  var round: CGFloat = 0 { didSet { if round != oldValue { fit() } } }
  /// Edge, shadow, lean and light. Without it, it only grows or makes room
  var lit = true
  /// Less motion: it doesn't lean, nothing moves over it, and it is large at once
  var still = false
  /// OK is held down
  var pressed = false { didSet { if pressed != oldValue { UIView.animate(withDuration: still ? 0 : 0.09, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) { self.place() } } } }

  /// Weak: a movement can end after the picture is gone
  private weak var card: UIView?
  private(set) var on = false
  private var glass: UIView?, shade: CALayer?, veil: UIView?, edge: CAGradientLayer?

  init(_ card: UIView) { self.card = card }

  /// `with`: the TV's own movement of the focus. Without it, it is there at once
  func choose(_ to: Bool, with coordinator: UIFocusAnimationCoordinator?) {
    guard to != on else { return }
    on = to
    if to { dress() }
    let change: (TimeInterval) -> Void = { self.shows($0); self.grows() }
    guard let coordinator else { change(0); if !to { undress() }; return }
    if to { coordinator.addCoordinatedFocusingAnimations({ change($0.duration) }, completion: nil) }
    else { coordinator.addCoordinatedUnfocusingAnimations({ change($0.duration) }, completion: { if !self.on { self.undress() } }) }
  }

  /// It had the focus before its page was there
  func arrive() {
    guard !on else { return }
    on = true; dress()
    UIView.animate(withDuration: 0.3, delay: 0, options: [.curveEaseOut, .allowUserInteraction, .beginFromCurrentState]) { self.shows(0.3) }
    // The picture opens in a tenth of a second here too (GETS in Long.tsx), and its edge of light with it, or the edge would stand inside the picture for a moment
    UIView.animate(withDuration: 0.1, delay: 0, options: [.curveEaseOut, .allowUserInteraction, .beginFromCurrentState]) { self.grows() }
  }
  private func grows() { glass?.transform = on ? .identity : short }
  private func shows(_ time: TimeInterval) {
    if still { UIView.performWithoutAnimation { place() } } else { place() }
    glass?.alpha = on ? 1 : 0
    shadow(on ? 0.55 : 0, time)
    if on { follow() } else { card?.motionEffects = []; veil?.motionEffects = [] }
  }

  func fit() {
    guard let glass, let card else { return }
    let b = card.bounds, reach = max(b.width, b.height) * Lifted.reach
    CATransaction.begin(); CATransaction.setDisableActions(true)
    glass.bounds = b; glass.center = CGPoint(x: b.midX, y: b.midY); glass.layer.cornerRadius = round
    edge?.frame = b
    if let ring = edge?.mask { ring.frame = b; ring.cornerRadius = round }
    // Without a finger only its lower part shows, at the top: light falls from above
    if let veil { veil.bounds = CGRect(x: 0, y: 0, width: reach * 2, height: reach * 2); veil.center = CGPoint(x: b.midX, y: b.height * -0.34); veil.layer.sublayers?.first?.frame = veil.bounds }
    if let shade { shade.frame = b; shade.shadowPath = UIBezierPath(roundedRect: b.insetBy(dx: 20, dy: 20), cornerRadius: max(0, round - 20)).cgPath }
    CATransaction.commit()
  }

  private var short: CGAffineTransform { let high = card?.bounds.height ?? 0; return still || less <= 0 || high <= less ? .identity : CGAffineTransform(scaleX: 1, y: 1 - less / high) }

  private func place() {
    let long = card.map { max($0.bounds.width, $0.bounds.height) } ?? 0, large = more > 0 && long > 0 ? 1 + more / long : grow
    let s = (on ? large : 1) * (pressed ? 0.96 : 1), by = on ? shift : .zero
    card?.transform = CGAffineTransform(translationX: by.x, y: by.y).scaledBy(x: s, y: s)
  }

  /// Only what is chosen has them: a page of covers would carry a lot of layers around for nothing
  private func dress() {
    guard lit, glass == nil, let card else { return }
    let shade = CALayer()
    shade.zPosition = -1; shade.shadowColor = UIColor.black.cgColor; shade.shadowOffset = CGSize(width: 0, height: 36); shade.shadowRadius = 30; shade.shadowOpacity = 0
    card.layer.insertSublayer(shade, at: 0)
    let glass = UIView(); glass.isUserInteractionEnabled = false; glass.clipsToBounds = true; glass.layer.cornerCurve = .continuous; glass.alpha = 0
    let veil = UIView(), light = CAGradientLayer()
    light.type = .radial; light.startPoint = CGPoint(x: 0.5, y: 0.5); light.endPoint = CGPoint(x: 1, y: 1)
    light.colors = Lifted.fades.map { UIColor(white: 1, alpha: Lifted.light * $0.much).cgColor }; light.locations = Lifted.fades.map { NSNumber(value: $0.at) }
    veil.layer.addSublayer(light)
    glass.addSubview(veil)
    let edge = CAGradientLayer(), ring = CALayer()
    edge.colors = (UIAccessibility.isDarkerSystemColorsEnabled ? [1, 1, 1] : [0.7, 0.3, 0.3]).map { UIColor(white: 1, alpha: $0).cgColor }; edge.locations = [0, 0.3, 1]
    ring.borderWidth = UIAccessibility.isDarkerSystemColorsEnabled ? 5 : 2; ring.borderColor = UIColor.black.cgColor; ring.cornerCurve = .continuous
    edge.mask = ring; glass.layer.addSublayer(edge)
    card.addSubview(glass)
    (self.shade, self.glass, self.veil, self.edge) = (shade, glass, veil, edge)
    UIView.performWithoutAnimation { fit(); glass.transform = short }
  }
  func undress() { glass?.removeFromSuperview(); shade?.removeFromSuperlayer(); glass = nil; shade = nil; veil = nil; edge = nil; card?.motionEffects = [] }

  /// At once back to rest, for a view that is taken away or used again
  func rest() { on = false; pressed = false; undress(); UIView.performWithoutAnimation { card?.transform = .identity } }

  private func shadow(_ to: Float, _ time: TimeInterval) {
    guard let shade else { return }
    let a = CABasicAnimation(keyPath: "shadowOpacity"); a.fromValue = (shade.presentation() ?? shade).shadowOpacity; a.toValue = to; a.duration = time
    CATransaction.begin(); CATransaction.setDisableActions(true); shade.shadowOpacity = to; CATransaction.commit()
    if time > 0 { shade.add(a, forKey: "shadow") }
  }

  /// The TV tells these where the finger is, from -1 to 1 each way, follows it softly and lets them go back to 0 without it
  private func follow() {
    guard lit, !still, !UIAccessibility.isReduceMotionEnabled, let card else { return }
    let size = card.bounds.size
    card.motionEffects = [Finger { ["layer.transform": NSValue(caTransform3D: Lifted.lean($0, size))] }]
    veil?.motionEffects = [Finger { ["center.x": 1.5 * $0.horizontal * size.width, "center.y": 1.2 * $0.vertical * size.height] }]
  }
  /// The same numbers as the TV's own covers (UIFocusMovementHint says them): the side where the finger is comes closer, and all of it goes a little with the finger. What is larger leans less
  static func lean(_ o: UIOffset, _ size: CGSize) -> CATransform3D {
    let angle = max(0.025, 0.12 - 0.00013 * max(size.width, size.height))
    var t = CATransform3DIdentity; t.m34 = -1 / 900
    t = CATransform3DTranslate(t, 10 * o.horizontal, 10 * o.vertical, 0)
    t = CATransform3DRotate(t, -angle * o.horizontal, 0, 1, 0)
    return CATransform3DRotate(t, angle * o.vertical, 1, 0, 0)
  }
}

final class Finger: UIMotionEffect {
  private let values: (UIOffset) -> [String: Any]
  init(_ values: @escaping (UIOffset) -> [String: Any]) { self.values = values; super.init() }
  required init?(coder: NSCoder) { nil }
  override func copy(with zone: NSZone? = nil) -> Any { Finger(values) }
  override func keyPathsAndRelativeValues(forViewerOffset o: UIOffset) -> [String: Any]? { values(o) }
}
