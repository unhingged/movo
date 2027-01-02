import ExpoModulesCore
import UIKit

/// The menu of iOS behind something that movo draws itself. The button lies over it and can't be seen.
public final class MenusModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Menus")

    View(MenuHolder.self) {
      Events("onPick", "onHeld")
      Prop("groups") { (view: MenuHolder, groups: [[MenuLine]]) in view.show(groups) }
      Prop("label") { (view: MenuHolder, label: String) in view.button.accessibilityLabel = label }
      Prop("dark") { (view: MenuHolder, dark: Bool) in view.overrideUserInterfaceStyle = dark ? .dark : .light }
    }
  }
}

struct MenuLine: Record {
  @Field var key = ""
  @Field var title = ""
  @Field var sub: String?
  @Field var sign: String?
  @Field var on: Bool?
  @Field var danger = false
  @Field var off = false
}

final class MenuHolder: ExpoView {
  let onPick = EventDispatcher()
  let onHeld = EventDispatcher()
  let button = MenuOpener(type: .custom)

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    button.showsMenuAsPrimaryAction = true
    // Otherwise a menu that opens upwards turns its lines around
    button.preferredMenuElementOrder = .fixed
    button.accessibilityHint = "Opens a menu"
    button.onTouch = { [weak self] on in self?.onHeld(["on": on]) }
    addSubview(button)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    button.frame = bounds
    bringSubviewToFront(button)
  }

  func show(_ groups: [[MenuLine]]) {
    let parts = groups.map { lines in
      UIMenu(options: .displayInline, children: lines.map { line in
        var how: UIMenuElement.Attributes = []
        if line.danger { how.insert(.destructive) }
        if line.off { how.insert(.disabled) }
        let row = UIAction(title: line.title, image: line.sign.flatMap { UIImage(systemName: $0) }, attributes: how, state: line.on == true ? .on : .off) { [weak self] _ in self?.onPick(["key": line.key]) }
        row.subtitle = line.sub
        return row
      })
    }
    button.menu = UIMenu(children: parts)
  }
}

/// Says when a finger lies on it and as long as its menu is open.
final class MenuOpener: UIButton {
  var onTouch: ((Bool) -> Void)?
  private var open = false { didSet { tell() } }
  private var told = false

  override var isHighlighted: Bool { didSet { tell() } }

  override func contextMenuInteraction(_ interaction: UIContextMenuInteraction, willDisplayMenuFor configuration: UIContextMenuConfiguration, animator: UIContextMenuInteractionAnimating?) {
    super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator)
    open = true
  }

  override func contextMenuInteraction(_ interaction: UIContextMenuInteraction, willEndFor configuration: UIContextMenuConfiguration, animator: UIContextMenuInteractionAnimating?) {
    super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
    open = false
  }

  private func tell() {
    let now = isHighlighted || open
    if now != told { told = now; onTouch?(now) }
  }
}
