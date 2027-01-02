import AVFoundation
import ExpoModulesCore
import UIKit

public final class CouchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Couch")
    Events("onPreviews", "onNowhere", "onOthers")

    /// Whether HDR gets onto the screen right now: the box, the cable, the television and Settings, Video and Audio, Format all have a say. AVPlayer refuses an HDR film where this is false
    Function("hdr") { AVPlayer.eligibleForHDRPlayback }

    /// Settings, Accessibility, Motion, Auto-Play Video Previews
    Function("previews") { UIAccessibility.isVideoAutoplayEnabled }
    OnStartObserving("onPreviews") { NotificationCenter.default.addObserver(self, selector: #selector(self.turned), name: UIAccessibility.videoAutoplayStatusDidChangeNotification, object: nil) }
    OnStopObserving("onPreviews") { NotificationCenter.default.removeObserver(self, name: UIAccessibility.videoAutoplayStatusDidChangeNotification, object: nil) }

    /// Somebody listens to music from another app. movo's small pieces play beside it without a sound, and it goes on
    Function("others") { AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint }
    OnStartObserving("onOthers") { NotificationCenter.default.addObserver(self, selector: #selector(self.others), name: AVAudioSession.silenceSecondaryAudioHintNotification, object: nil) }
    OnStopObserving("onOthers") { NotificationCenter.default.removeObserver(self, name: AVAudioSession.silenceSecondaryAudioHintNotification, object: nil) }

    /// How loud a player of expo-video is, and how long it takes to get there
    Function("fade") { (player: SharedRef<AVPlayer>, to: Double, ms: Double) in DispatchQueue.main.async { Fade.to(Float(to), in: ms / 1000, of: player.ref) } }

    OnStartObserving("onNowhere") { DispatchQueue.main.async { Arrows.one.tell = { [weak self] x, y in self?.sendEvent("onNowhere", ["x": x, "y": y]) }; Arrows.one.begin() } }
    OnStopObserving("onNowhere") { DispatchQueue.main.async { Arrows.one.end() } }

    /// Says where the finger is on the glass of the remote, as long as somebody wants to know (Finger.swift)
    Function("finger") { (on: Bool) in DispatchQueue.main.async { if on { Finger.one.begin() } else { Finger.one.end() } } }

    View(BackView.self) {
      Events("onBack")
      Prop("on") { (view: BackView, on: Bool?) in view.on = on ?? false }
      AsyncFunction("heard") { (view: BackView) in view.heard() }.runOnQueue(.main)
    }

    /// So an app that was built before FlyView isn't asked for it
    Constant("flies") { true }
    View(FlyView.self) {
      Events("onLands")
      Prop("from") { (view: FlyView, from: [Double]) in view.from = from }
      Prop("curve") { (view: FlyView, curve: [Double]) in view.curve = curve }
      Prop("ms") { (view: FlyView, ms: Double) in view.ms = ms }
    }
  }

  @objc private func others(_ note: Notification) { sendEvent("onOthers", ["on": (note.userInfo?[AVAudioSessionSilenceSecondaryAudioHintTypeKey] as? UInt) == AVAudioSession.SilenceSecondaryAudioHintType.begin.rawValue]) }
  @objc private func turned() { sendEvent("onPreviews", ["on": UIAccessibility.isVideoAutoplayEnabled]) }
}
