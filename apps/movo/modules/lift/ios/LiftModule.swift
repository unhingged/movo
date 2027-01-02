import ExpoModulesCore
import UIKit

public final class LiftModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Lift")

    // The focus is asked for right after this, and that too goes over the main thread, so this comes first
    Function("waits") { (ms: Double) in DispatchQueue.main.async { Focus.one.quiet = CACurrentMediaTime() + ms / 1000 } }

    View(LiftHolder.self) {
      Prop("more") { (view: LiftHolder, more: Double?) in view.lift.more = more ?? 0 }
      Prop("grow") { (view: LiftHolder, grow: Double?) in view.lift.grow = grow ?? 1 }
      Prop("less") { (view: LiftHolder, less: Double?) in view.lift.less = less ?? 0 }
      Prop("x") { (view: LiftHolder, x: Double?) in view.lift.shift.x = x ?? 0 }
      Prop("y") { (view: LiftHolder, y: Double?) in view.lift.shift.y = y ?? 0 }
      Prop("round") { (view: LiftHolder, round: Double?) in view.lift.round = round ?? 0 }
      Prop("lit") { (view: LiftHolder, lit: Bool?) in view.lift.lit = lit ?? false }
      Prop("still") { (view: LiftHolder, still: Bool?) in view.lift.still = still ?? false }
      Prop("pressed") { (view: LiftHolder, pressed: Bool?) in view.presses(pressed ?? false) }
    }
  }
}

/// Something of React Native's that Lifted moves. React Native never gives it a transform of its own
final class LiftHolder: ExpoView {
  private(set) lazy var lift = Lifted(self)
  private var later: DispatchWorkItem?

  override func layoutSubviews() {
    super.layoutSubviews()
    lift.fit()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    Focus.one.know(self, window != nil)
    if window == nil { stops(); lift.rest() }
    // It came to a place that has the focus already
    else if chosen { if let turning { waits(turning) } else { lift.choose(true, with: nil) } }
  }

  private var chosen: Bool { (UIFocusSystem.focusSystem(for: self)?.focusedItem as? UIView).map { isDescendant(of: $0) } ?? false }
  /// The page it lies in is just coming or going
  fileprivate var turning: UIViewControllerTransitionCoordinator? {
    var at: UIResponder? = self
    while let next = at?.next { if let page = next as? UIViewController { return page.transitionCoordinator }; at = next }
    return nil
  }
  /// First the page is there, then what is chosen on it comes up
  fileprivate func waits(_ seconds: TimeInterval) {
    stops()
    let up = DispatchWorkItem { [weak self] in guard let self else { return }; self.later = nil; if self.chosen { self.lift.arrive() } }
    later = up; DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: up)
  }
  fileprivate func stops() { later?.cancel(); later = nil }
  /// Whoever presses it doesn't wait for it to come up
  fileprivate func presses(_ down: Bool) { if down, later != nil { stops(); lift.arrive() }; lift.pressed = down }
  fileprivate func waits(_ turning: UIViewControllerTransitionCoordinator) { turning.animate(alongsideTransition: nil) { [weak self] _ in if let self, self.chosen { self.lift.arrive() } } }
}

/// UIKit tells the view that has the focus and those around it, but not those in it. So one listens for all
private final class Focus: NSObject {
  static let one = Focus()
  private let all = NSHashTable<LiftHolder>.weakObjects()
  /// What gets the focus before this stays down until then: the menu over the page goes first
  var quiet: CFTimeInterval = 0

  override init() {
    super.init()
    NotificationCenter.default.addObserver(self, selector: #selector(moved), name: UIFocusSystem.didUpdateNotification, object: nil)
  }

  func know(_ view: LiftHolder, _ here: Bool) { if here { all.add(view) } else { all.remove(view) } }

  @objc private func moved(_ n: Notification) {
    guard let context = n.userInfo?[UIFocusSystem.focusUpdateContextUserInfoKey] as? UIFocusUpdateContext else { return }
    let how = n.userInfo?[UIFocusSystem.animationCoordinatorUserInfoKey] as? UIFocusAnimationCoordinator, next = context.nextFocusedItem as? UIView
    let wait = quiet - CACurrentMediaTime()
    quiet = 0
    for view in all.allObjects {
      let to = next.map { view.isDescendant(of: $0) } ?? false
      view.stops()
      if to, let turning = view.turning { view.waits(turning) } else if to, wait > 0 { view.waits(wait) } else { view.lift.choose(to, with: how) }
    }
  }
}
