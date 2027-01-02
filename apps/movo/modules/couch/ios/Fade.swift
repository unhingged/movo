import AVFoundation

/// The sound of a player goes evenly to another loudness. It runs here and not in JavaScript, because JavaScript is busiest just when somebody goes from one card to the next, and a fade that stands still for a moment is heard.
enum Fade {
  private static let running = NSMapTable<AVPlayer, Timer>.weakToStrongObjects()

  static func to(_ loud: Float, in seconds: Double, of player: AVPlayer) {
    running.object(forKey: player)?.invalidate()
    let from = player.volume, began = CACurrentMediaTime()
    guard seconds > 0, from != loud else { player.volume = loud; return running.removeObject(forKey: player) }
    let timer = Timer(timeInterval: 0.01, repeats: true) { [weak player] timer in
      guard let player else { return timer.invalidate() }
      let k = Float(min(1, (CACurrentMediaTime() - began) / seconds))
      // Even for an ear, as in sound.ts
      let root = from.squareRoot() + (loud.squareRoot() - from.squareRoot()) * k
      player.volume = k < 1 ? root * root : loud
      if k >= 1 { timer.invalidate() }
    }
    running.setObject(timer, forKey: player)
    RunLoop.main.add(timer, forMode: .common)
  }
}
