import UIKit

/// Says when an arrow of the remote leads nowhere, in the moment it goes down. React Native tells of an arrow only when it is let go, about 0.1 s later.
/// It only listens: the TV moves the focus as always. A swipe says nothing, because one swipe can end at the edge many times.
final class Arrows: NSObject {
  static let one = Arrows()
  /// Which way, once for every press
  var tell: ((_ x: Int, _ y: Int) -> Void)?
  private let presses = Presses(target: nil, action: nil)
  /// The TV says that the focus stays where it is. That may come just before word of the key does
  private var failed: (x: Int, y: Int, at: TimeInterval)?
  private static let together = 0.05
  /// One is held down, so what the TV says now is about that and not about a finger (Finger.swift)
  var down: Bool { presses.down }

  func begin() {
    guard presses.view == nil else { return }
    // Right after the start there may be no window yet
    guard let window = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in if let self, self.tell != nil { self.begin() } }
      return
    }
    presses.began = { [weak self] in if let self, let f = self.failed, CACurrentMediaTime() - f.at < Self.together { self.say(f.x, f.y) } }
    window.addGestureRecognizer(presses)
    NotificationCenter.default.addObserver(self, selector: #selector(stays), name: UIFocusSystem.movementDidFailNotification, object: nil)
  }
  func end() {
    presses.view?.removeGestureRecognizer(presses)
    NotificationCenter.default.removeObserver(self)
    tell = nil
  }

  @objc private func stays(_ n: Notification) {
    guard let way = (n.userInfo?[UIFocusSystem.focusUpdateContextUserInfoKey] as? UIFocusUpdateContext)?.focusHeading else { return }
    let x = way.contains(.right) ? 1 : way.contains(.left) ? -1 : 0, y = way.contains(.down) ? 1 : way.contains(.up) ? -1 : 0
    guard x != 0 || y != 0 else { return }
    if presses.fresh { say(x, y) } else { failed = (x, y, CACurrentMediaTime()) }
  }
  /// Only what the key itself says: a finger that slides on the ring before it presses can fail another way
  private func say(_ x: Int, _ y: Int) {
    failed = nil
    guard presses.way == (x, y) else { return }
    presses.fresh = false
    tell?(x, y)
  }
}

/// Knows whether an arrow is down, and never keeps it from anybody else
private final class Presses: UIGestureRecognizer, UIGestureRecognizerDelegate {
  /// It is down and nothing has been said about it yet
  var fresh = false
  private(set) var way = (0, 0)
  private(set) var down = false
  var began: (() -> Void)?

  private static let ways: [UIPress.PressType: (Int, Int)] = [.upArrow: (0, -1), .downArrow: (0, 1), .leftArrow: (-1, 0), .rightArrow: (1, 0)]

  override init(target: Any?, action: Selector?) {
    super.init(target: target, action: action)
    allowedPressTypes = [UIPress.PressType.upArrow, .downArrow, .leftArrow, .rightArrow].map { NSNumber(value: $0.rawValue) }
    allowedTouchTypes = []
    cancelsTouchesInView = false
    delegate = self
  }
  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent) {
    guard let type = presses.first(where: { Self.ways[$0.type] != nil })?.type, let to = Self.ways[type] else { return }
    way = to
    fresh = true
    down = true
    began?()
  }
  override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent) { fresh = false; down = false; state = .failed }
  override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent) { fresh = false; down = false; state = .failed }
  override func reset() { down = false }
  override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
  override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
  func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
}
