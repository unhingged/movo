import AVFoundation
import ExpoModulesCore
import UIKit

/// How bright the screen is while a film plays. What somebody had before comes back when they leave the film or the app.
/// An iPhone doesn't let an app change its loudness: only its own keys and its own slider may. So there is nothing about sound here.
public final class LevelsModule: Module {
  /// What the screen had before the film. nil: movo changed nothing
  private var before: CGFloat?
  private var mine: CGFloat = 0

  public func definition() -> ModuleDefinition {
    Name("Levels")

    /// Whether this screen shows HDR. Some iPads don't, and there AVPlayer refuses an HDR film
    Function("hdr") { AVPlayer.eligibleForHDRPlayback }

    AsyncFunction("light") { () -> Double in
      Double(self.screen?.brightness ?? 1)
    }.runOnQueue(.main)

    AsyncFunction("setLight") { (to: Double) in
      guard let screen = self.screen else { return }
      if self.before == nil { self.before = screen.brightness }
      self.mine = CGFloat(min(1, max(0, to)))
      screen.brightness = self.mine
    }.runOnQueue(.main)

    AsyncFunction("giveBack") {
      self.giveBack()
      self.before = nil
    }.runOnQueue(.main)

    // Another app gets the screen as it was, and the film gets its own again
    OnAppEntersBackground { DispatchQueue.main.async { self.giveBack() } }
    OnAppEntersForeground { DispatchQueue.main.async { if self.before != nil { self.screen?.brightness = self.mine } } }
    OnDestroy { DispatchQueue.main.async { self.giveBack() } }
  }

  private var screen: UIScreen? {
    UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen }.first
  }

  private func giveBack() {
    if let before { screen?.brightness = before }
  }
}
