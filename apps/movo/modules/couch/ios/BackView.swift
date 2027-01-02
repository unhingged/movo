import ExpoModulesCore
import UIKit

/// Lies in a page and shows nothing. An Apple TV closes a page that was pushed as soon as the Menu key is pressed, before JavaScript hears of it. While this is `on`, the page itself gets one press first: to go back to its start.
/// Every other press stays with the TV: the second one, one that is held, and all that happens in something over the page.
final class BackView: ExpoView, UIGestureRecognizerDelegate {
  /// So long JavaScript may take to say that it has heard it. After that the page closes, as it does without this
  private static let patience = 0.5

  let onBack = EventDispatcher()
  var on = false { didSet { if on != oldValue { used = false; key.isEnabled = on } } }
  /// It had its press. The next one closes the page, also when the way to its start isn't over yet
  private var used = false
  private weak var page: UIViewController?
  private var closes: DispatchWorkItem?
  private lazy var key: UITapGestureRecognizer = {
    let k = UITapGestureRecognizer(target: self, action: #selector(pressed))
    k.allowedPressTypes = [NSNumber(value: UIPress.PressType.menu.rawValue)]
    k.delegate = self
    k.isEnabled = false
    return k
  }()

  override func didMoveToWindow() {
    super.didMoveToWindow()
    key.view?.removeGestureRecognizer(key)
    heard()
    page = nil
    guard window != nil else { return }
    var at: UIResponder? = self
    while let next = at?.next { at = next; if let found = next as? UIViewController { page = found; break } }
    page?.view.addGestureRecognizer(key)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive press: UIPress) -> Bool {
    guard on, !used, let page, let pages = page.navigationController else { return false }
    return pages.topViewController === page && pages.transitionCoordinator == nil && page.presentedViewController == nil
  }

  @objc private func pressed() {
    used = true
    onBack()
    let work = DispatchWorkItem { [weak self] in
      guard let page = self?.page, let pages = page.navigationController, pages.topViewController === page else { return }
      pages.popViewController(animated: true)
    }
    closes = work
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.patience, execute: work)
  }

  /// JavaScript does something about it
  func heard() { closes?.cancel(); closes = nil }
}
