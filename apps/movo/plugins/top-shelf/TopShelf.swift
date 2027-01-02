import Foundation
import TVServices

/// What the Home Screen shows while movo's icon has the focus there. movo itself leaves a small list and the pictures
/// in the folder that both share (src/shelf). Nothing is asked for here: no network and no sign-in.
/// Whatever is missing or makes no sense gives nil, and then the system shows movo's own picture.
final class TopShelf: TVTopShelfContentProvider {
  override func loadTopShelfContent(completionHandler: @escaping @Sendable ((any TVTopShelfContent)?) -> Void) {
    completionHandler(content())
  }

  private func content() -> TVTopShelfCarouselContent? {
    guard let folder = Folder(), let list = folder.list(), list.until > .now else { return nil }
    let items = list.items.compactMap { item in folder.picture(item.picture).map { item.shown(with: $0) } }
    return items.isEmpty ? nil : TVTopShelfCarouselContent(style: .details, items: items)
  }
}

/// The folder in the app group. An Apple TV may empty it whenever it needs room, while movo isn't running.
private struct Folder {
  let url: URL

  init?() {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "MovoAppGroup") as? String,
          let shared = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
    url = shared.appendingPathComponent("Library/Caches/TopShelf", isDirectory: true)
  }

  func list() -> List? {
    guard let data = try? Data(contentsOf: url.appendingPathComponent("list.json")) else { return nil }
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .secondsSince1970
    return try? decoder.decode(List.self, from: data)
  }

  func picture(_ name: String) -> URL? {
    let file = url.appendingPathComponent(name)
    return FileManager.default.isReadableFile(atPath: file.path) ? file : nil
  }
}

/// As src/shelf/pick.ts writes it
private struct List: Decodable {
  let until: Date
  let items: [Item]
}

private struct Item: Decodable {
  let id: String
  let title: String
  /// Why it stands here: "Carry on watching"
  let above: String
  let text: String?
  let genre: String?
  let year: Int?
  let seconds: Double?
  let marks: [String]
  let picture: String
  let play: URL
  let more: URL

  func shown(with picture: URL) -> TVTopShelfCarouselItem {
    let item = TVTopShelfCarouselItem(identifier: id)
    item.title = title
    item.contextTitle = above
    // tvOS 27 only reads these two aloud and never draws them. The name is in the picture already, so the text begins with the other one
    item.summary = [above, text].compactMap { $0 }.joined(separator: "\n")
    item.genre = genre
    if let seconds { item.duration = seconds }
    // The middle of the year, so that no time zone moves it into another one
    if let year { item.creationDate = Calendar(identifier: .gregorian).date(from: DateComponents(year: year, month: 7, day: 1)) }
    item.mediaOptions = marks.reduce(into: []) { options, mark in options.formUnion(Self.options[mark] ?? []) }
    item.setImageURL(picture, for: .screenScale1x)
    item.setImageURL(picture, for: .screenScale2x)
    item.playAction = TVTopShelfAction(url: play)
    item.displayAction = TVTopShelfAction(url: more)
    return item
  }

  private static let options: [String: TVTopShelfCarouselItem.MediaOptions] = [
    "hd": .videoResolutionHD, "4k": .videoResolution4K, "hdr": .videoColorSpaceHDR,
    "dolbyVision": .videoColorSpaceDolbyVision, "atmos": .audioDolbyAtmos,
  ]
}
