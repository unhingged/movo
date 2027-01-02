import ExpoModulesCore
import TVServices
import UIKit

/// The folder that movo shares with its part on the Home Screen (plugins/top-shelf). Only the app writes there, the extension only reads.
/// It lies in Library/Caches of the app group: an Apple TV lets nobody write elsewhere in it, and empties it when it needs room.
public final class HomeShelfModule: Module {
  private var task = UIBackgroundTaskIdentifier.invalid
  /// Pictures are drawn one after the other, behind everything that somebody sees
  private let easel = DispatchQueue(label: "movo.shelf", qos: .utility)

  public func definition() -> ModuleDefinition {
    Name("HomeShelf")

    /// Where the pictures go. nil: this app was built without the extension
    Constant("folder") { () -> String? in
      self.folder?.absoluteString
    }

    /// The list that stands there now
    Function("list") { () -> String? in
      guard let list = self.folder?.appendingPathComponent("list.json") else { return nil }
      return try? String(contentsOf: list, encoding: .utf8)
    }

    /// Makes room for new pictures. What stands there stays until show()
    Function("open") {
      guard let folder = self.folder else { return }
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    /// How large the letters of a lettering are, without the empty room around them. nil: there are none
    AsyncFunction("letters") { (file: URL) -> [String: Double]? in
      autoreleasepool {
        Cover.image(file, most: 2400).flatMap(Ink.init).map { ["width": $0.place.width, "height": $0.place.height] }
      }
    }.runOnQueue(easel)

    /// Puts a picture with its name into the folder, in one piece. open() comes first: when the folder is gone, it stays gone
    AsyncFunction("cover") { (picture: String, cover: CoverRecord) in
      guard let folder = self.folder else { return }
      try autoreleasepool { try cover.cover.jpeg().write(to: folder.appendingPathComponent(picture), options: .atomic) }
    }.runOnQueue(easel)

    /// The pictures are there already. The list is written in one go, so nobody ever reads half of it, and then what it doesn't name goes
    Function("show") { (list: String, pictures: [String]) in
      guard let folder = self.folder else { return }
      try Data(list.utf8).write(to: folder.appendingPathComponent("list.json"), options: .atomic)
      let keep = Set(pictures + ["list.json"])
      for name in try FileManager.default.contentsOfDirectory(atPath: folder.path) where !keep.contains(name) {
        try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
      }
      TVTopShelfContentProvider.topShelfContentDidChange()
    }

    /// Everything at once, before the next line of the app runs
    Function("clear") {
      guard let folder = self.folder, FileManager.default.fileExists(atPath: folder.path) else { return }
      // The list first: without it nothing is shown, even when a picture can't be removed
      try? FileManager.default.removeItem(at: folder.appendingPathComponent("list.json"))
      try? FileManager.default.removeItem(at: folder)
      TVTopShelfContentProvider.topShelfContentDidChange()
    }

    /// The system stops an app soon after somebody leaves it. This asks for the moment that the list needs
    AsyncFunction("stay") {
      guard self.task == .invalid else { return }
      self.task = UIApplication.shared.beginBackgroundTask(withName: "movo Top Shelf") { self.leave() }
    }.runOnQueue(.main)

    AsyncFunction("leave") {
      self.leave()
    }.runOnQueue(.main)
  }

  private func leave() {
    guard task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
    task = .invalid
  }

  private var folder: URL? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "MovoAppGroup") as? String else { return nil }
    return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("Library/Caches/TopShelf", isDirectory: true)
  }
}

/// A Cover as src/shelf/cover.ts sends it
struct CoverRecord: Record {
  @Field var back = URL(fileURLWithPath: "/")
  @Field var letters: URL?
  @Field var white = false
  @Field var name = ""
  @Field var x = 0.0
  @Field var y = 0.0
  @Field var width = 0.0
  @Field var height = 0.0
  @Field var size = 0.0
  @Field var line = 0.0

  var cover: Cover { Cover(back: back, letters: letters, white: white, name: name, box: CGRect(x: x, y: y, width: width, height: height), size: size, line: line) }
}
