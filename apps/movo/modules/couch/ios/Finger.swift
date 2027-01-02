import UIKit

/// Where the finger is on the glass of the remote: for the menu at the side and for the titles at the top of Home.
/// It only listens. It keeps nothing from the TV's own focus and from nobody else, and nobody keeps anything from it. React Native's recogniser for the same is made so that it takes the finger away from everybody, so it isn't used.
/// Everybody hears it the way they hear the keys (`useTVEventHandler`): `pan` with where it is, and `finger` when the TV itself has something to say about it.
final class Finger: NSObject, UIGestureRecognizerDelegate {
  static let one = Finger()
  private let path = Path(target: nil, action: nil)
  /// The TV's own idea of a quick swipe, for its own remote
  private let quick: [(UISwipeGestureRecognizer, String)] = {
    let ways: [(UISwipeGestureRecognizer.Direction, String)] = [(.left, "left"), (.right, "right"), (.up, "up"), (.down, "down")]
    return ways.map { to, name in let g = UISwipeGestureRecognizer(); g.direction = to; return (g, name) }
  }()
  /// React Native's. They would say the same slide once more, so they rest as long as this listens
  private let theirs = NSHashTable<UISwipeGestureRecognizer>.weakObjects()
  private var wanted = false
  /// So many times the focus went somewhere so far. What the app gives it to doesn't count
  private var n = 0
  private var lifted: TimeInterval = 0
  /// A flick runs on for so long after the finger has left
  private static let late = 0.4

  override init() {
    super.init()
    path.tell = { [weak self] in self?.goes($0, $1) }
    for g in [path] + quick.map(\.0) as [UIGestureRecognizer] {
      g.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.indirect.rawValue)]
      g.allowedPressTypes = []
      g.cancelsTouchesInView = false
      g.delaysTouchesBegan = false
      g.delaysTouchesEnded = false
      g.delegate = self
    }
    for (g, _) in quick { g.addTarget(self, action: #selector(swiped)) }
  }

  func begin() {
    wanted = true
    guard path.view == nil else { return }
    // Right after the start there may be no window yet
    guard let window = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in if let self, self.wanted { self.begin() } }
      return
    }
    window.addGestureRecognizer(path)
    for (g, _) in quick { window.addGestureRecognizer(g) }
    NotificationCenter.default.addObserver(self, selector: #selector(moved), name: UIFocusSystem.didUpdateNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(stays), name: UIFocusSystem.movementDidFailNotification, object: nil)
  }
  func end() {
    wanted = false
    guard let window = path.view else { return }
    window.removeGestureRecognizer(path)
    for (g, _) in quick { window.removeGestureRecognizer(g) }
    NotificationCenter.default.removeObserver(self)
    for g in theirs.allObjects { g.isEnabled = true }
    theirs.removeAllObjects()
  }

  private func say(_ type: String, _ body: [String: Any]) { NotificationCenter.default.post(name: Notification.Name("RCTTVNavigationEventNotification"), object: ["eventType": type, "body": body]) }

  private func goes(_ state: String, _ to: CGPoint) {
    if state == "Began" { for g in path.others where g is UISwipeGestureRecognizer && !quick.contains(where: { $0.0 === g }) && g.isEnabled { g.isEnabled = false; theirs.add(g as? UISwipeGestureRecognizer) } }
    if state == "Ended" || state == "Cancelled" { lifted = CACurrentMediaTime() }
    say("pan", ["state": state, "x": to.x, "y": to.y, "n": n])
  }
  @objc private func swiped(_ g: UISwipeGestureRecognizer) { if let way = quick.first(where: { $0.0 === g })?.1 { say("finger", ["says": "swipe", "way": way, "n": n]) } }

  private func way(_ note: Notification) -> String? {
    guard let to = (note.userInfo?[UIFocusSystem.focusUpdateContextUserInfoKey] as? UIFocusUpdateContext)?.focusHeading else { return nil }
    return to.contains(.left) ? "left" : to.contains(.right) ? "right" : to.contains(.up) ? "up" : to.contains(.down) ? "down" : nil
  }
  @objc private func moved(_ note: Notification) { if way(note) != nil { n += 1 } }
  /// There is nothing further that way. How far a finger has to go for that only the TV knows: it is as far as to the next thing, if there were one
  @objc private func stays(_ note: Notification) {
    guard let way = way(note), !Arrows.one.down, path.down || CACurrentMediaTime() - lifted < Self.late else { return }
    say("finger", ["says": "nowhere", "way": way, "n": n])
  }

  func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
}

/// Follows one finger from where it comes down until it is lifted, and never wants it for itself
private final class Path: UIGestureRecognizer {
  var tell: ((_ state: String, _ to: CGPoint) -> Void)?
  var down: Bool { finger != nil }
  /// Everybody else who hears this finger
  private(set) var others: [UIGestureRecognizer] = []
  private weak var finger: UITouch?
  private var from = CGPoint.zero, last = CGPoint.zero

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    guard finger == nil, let one = touches.first else { return }
    finger = one
    others = one.gestureRecognizers ?? []
    from = one.location(in: view)
    last = .zero
    tell?("Began", .zero)
  }
  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let finger, touches.contains(finger) else { return }
    let to = place(finger)
    guard hypot(to.x - last.x, to.y - last.y) >= 1 else { return }
    last = to
    tell?("Changed", to)
  }
  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { leaves(touches, "Ended") }
  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { leaves(touches, "Cancelled") }
  override func reset() { if finger != nil { finger = nil; tell?("Cancelled", last) } }

  private func place(_ one: UITouch) -> CGPoint { let p = one.location(in: view); return CGPoint(x: p.x - from.x, y: p.y - from.y) }
  private func leaves(_ touches: Set<UITouch>, _ state: String) {
    guard let one = finger, touches.contains(one) else { return }
    let to = place(one)
    finger = nil
    tell?(state, to)
    self.state = .failed
  }
  override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
  override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
}
