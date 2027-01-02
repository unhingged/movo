import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// A wide picture with the name of its title in the top left corner: in its own lettering, or written in movo's font.
/// tvOS draws only the picture there, so the name has to be a part of it. All sizes are those of a screen of 1920 by 1080, from the top left. src/shelf/cover.ts says which.
struct Cover {
  let back: URL
  /// nil: the name is written
  let letters: URL?
  /// Dark letters would drown, so they come in white
  let white: Bool
  let name: String
  /// Where the letters stand. A written name begins at its top left corner and is at most as wide
  let box: CGRect
  /// Of the written name
  let size: CGFloat, line: CGFloat

  enum Fault: Error { case noPicture, noLetters, noRoom }

  /// At least 3 to 1 between the letters and what is behind them, and some to spare: the shade sees the picture smaller than it is
  static let contrast = 3.6
  /// No smaller than a TV that isn't sharp, or the letters aren't either. And no larger than the sharpest one
  static let least = 1920, most = 3840

  func jpeg() throws -> Data {
    guard let picture = Self.image(back, most: Self.most) else { throw Fault.noPicture }
    let wide = min(max(picture.width, Self.least), Self.most), high = wide * 9 / 16, by = CGFloat(wide) / 1920
    let space = picture.colorSpace.flatMap { $0.model == .rgb && $0.supportsOutput ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)
    guard let space, let all = Self.canvas(wide, high, space) else { throw Fault.noRoom }
    all.scaleBy(x: by, y: by)
    all.interpolationQuality = .high
    all.draw(picture, in: Self.filling(picture))

    let name = try letters.map { try Drawn(letters: $0, white: white, box: box) } ?? Drawn(name: self.name, size: size, line: line, box: box)
    let shade = try Shade(behind: name, on: picture)
    if let mask = shade.mask {
      all.saveGState()
      all.clip(to: Self.screen, mask: mask)
      all.setFillColor(shade.colour)
      all.fill(Self.screen)
      all.restoreGState()
    }
    name.draw(all)

    let data = NSMutableData()
    guard let done = all.makeImage(), let file = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { throw Fault.noRoom }
    CGImageDestinationAddImage(file, done, [kCGImageDestinationLossyCompressionQuality: 0.82] as CFDictionary)
    guard CGImageDestinationFinalize(file) else { throw Fault.noRoom }
    return data as Data
  }

  static let screen = CGRect(x: 0, y: 0, width: 1920, height: 1080)

  static func image(_ file: URL, most: Int) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(file as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: most, kCGImageSourceCreateThumbnailWithTransform: true] as CFDictionary)
  }

  static func canvas(_ wide: Int, _ high: Int, _ space: CGColorSpace) -> CGContext? {
    CGContext(data: nil, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
  }

  /// The system fills its screen with the picture. A picture of another shape is cut here already, or the letters would move
  static func filling(_ picture: CGImage) -> CGRect {
    let by = max(screen.width / CGFloat(picture.width), screen.height / CGFloat(picture.height)), wide = CGFloat(picture.width) * by, high = CGFloat(picture.height) * by
    return CGRect(x: (screen.width - wide) / 2, y: (screen.height - high) / 2, width: wide, height: high)
  }

  /// Core Graphics counts from the bottom
  static func flipped(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: screen.height - r.maxY, width: r.width, height: r.height) }
}

/// The name, ready to be drawn
private struct Drawn {
  /// What it covers, from the top left
  let place: CGRect
  /// How light the letters are, from 0 to 1
  let light: Double
  let draw: (CGContext) -> Void

  init(letters file: URL, white: Bool, box: CGRect) throws {
    guard let whole = Cover.image(file, most: 2400), let ink = Ink(whole), let letters = whole.cropping(to: ink.place) else { throw Cover.Fault.noLetters }
    place = box
    light = white ? 1 : ink.light
    draw = { all in
      let at = Cover.flipped(box)
      all.beginTransparencyLayer(in: at, auxiliaryInfo: nil)
      all.draw(letters, in: at)
      if white {
        all.setBlendMode(.sourceIn)
        all.setFillColor(gray: 1, alpha: 1)
        all.fill(at)
      }
      all.endTransparencyLayer()
    }
  }

  /// Two lines at most, as on movo's pages. The tops of the capitals stand where a lettering would begin
  init(name: String, size: CGFloat, line: CGFloat, box: CGRect) {
    let font = CTFontCreateWithName("MovoSans-Heavy" as CFString, size, nil), high = CTFontGetCapHeight(font)
    let text = NSAttributedString(string: name, attributes: [
      kCTFontAttributeName as NSAttributedString.Key: font,
      kCTKernAttributeName as NSAttributedString.Key: -0.036 * size,
      kCTForegroundColorAttributeName as NSAttributedString.Key: CGColor(gray: 1, alpha: 1),
    ])
    let breaks = CTTypesetterCreateWithAttributedString(text), first = CTTypesetterSuggestLineBreak(breaks, 0, box.width)
    var lines = [CTTypesetterCreateLine(breaks, CFRange(location: 0, length: first))]
    if first < text.length {
      let rest = CTTypesetterCreateLine(breaks, CFRange(location: first, length: text.length - first))
      let dots = CTLineCreateWithAttributedString(NSAttributedString(string: "…", attributes: text.attributes(at: 0, effectiveRange: nil)))
      lines.append(CTLineCreateTruncatedLine(rest, box.width, .end, dots) ?? rest)
    }
    let ink = lines.map { CTLineGetBoundsWithOptions($0, .useGlyphPathBounds) }, wide = zip(ink, lines).map { $0.0.width }.max() ?? 0
    place = CGRect(x: box.minX, y: box.minY, width: wide, height: high + line * CGFloat(lines.count - 1))
    light = 1
    draw = { all in
      for (n, one) in lines.enumerated() {
        all.textPosition = CGPoint(x: box.minX - ink[n].minX, y: Cover.screen.height - box.minY - high - line * CGFloat(n))
        CTLineDraw(one, all)
      }
    }
  }
}

/// Where the letters are in their picture, and how light they are
struct Ink {
  let place: CGRect
  let light: Double

  init?(_ letters: CGImage) {
    let wide = min(480, letters.width), high = max(1, letters.height * wide / max(1, letters.width))
    guard let space = CGColorSpace(name: CGColorSpace.sRGB), let small = Cover.canvas(wide, high, space) else { return nil }
    small.interpolationQuality = .high
    small.draw(letters, in: CGRect(x: 0, y: 0, width: wide, height: high))
    guard let data = small.data else { return nil }
    let row = small.bytesPerRow, at = data.bindMemory(to: UInt8.self, capacity: row * high)
    var rows = [Int](repeating: 0, count: high), columns = [Int](repeating: 0, count: wide), lights: [Double] = []
    for y in 0..<high {
      for x in 0..<wide {
        let p = at + y * row + x * 4, a = Int(p[3])
        rows[y] += a
        columns[x] += a
        if a > 160 { lights.append(luminance(Double(p[0]) / Double(a), Double(p[1]) / Double(a), Double(p[2]) / Double(a))) }
      }
    }
    // A speck beside the letters doesn't count: some letterings have one
    guard let y = Self.span(rows), let x = Self.span(columns), !lights.isEmpty else { return nil }
    let by = CGFloat(letters.width) / CGFloat(wide)
    place = CGRect(x: CGFloat(x.lowerBound) * by, y: CGFloat(y.lowerBound) * by, width: CGFloat(x.count) * by, height: CGFloat(y.count) * by).intersection(CGRect(x: 0, y: 0, width: letters.width, height: letters.height))
    // Half of them are lighter. A shadow or an edge in another colour is less than half
    lights.sort()
    light = lights[lights.count / 2]
  }

  private static func span(_ sums: [Int]) -> ClosedRange<Int>? {
    let enough = (sums.max() ?? 0) / 40
    guard let first = sums.firstIndex(where: { $0 > enough }), let last = sums.lastIndex(where: { $0 > enough }) else { return nil }
    return first...last
  }
}

/// The dark behind the letters. It follows them closely and gets less over half of the screen, so it has no edge. Its colour is the picture's own, only deeper.
/// It is as strong as the letters need on this picture, and not there at all when they can be read as it is
private struct Shade {
  /// One point of it is four of the screen
  private static let wide = 480, high = 270, point = 4.0
  let mask: CGImage?
  let colour: CGColor

  init(behind name: Drawn, on picture: CGImage) throws {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB), let small = Cover.canvas(Self.wide, Self.high, space), let glow = Cover.canvas(Self.wide, Self.high, space) else { throw Cover.Fault.noRoom }
    for one in [small, glow] {
      one.scaleBy(x: 1 / Self.point, y: 1 / Self.point)
      one.interpolationQuality = .high
    }
    small.draw(picture, in: Cover.filling(picture))
    glow.setShadow(offset: .zero, blur: 16, color: CGColor(gray: 0, alpha: 1))
    name.draw(glow)
    guard let seen = small.data, let close = glow.data else { throw Cover.Fault.noRoom }
    let row = small.bytesPerRow, picture = seen.bindMemory(to: UInt8.self, capacity: row * Self.high), letters = close.bindMemory(to: UInt8.self, capacity: glow.bytesPerRow * Self.high)
    let place = name.place, near = place.insetBy(dx: -10, dy: -10)

    var amount = [Double](repeating: 0, count: Self.wide * Self.high), behind: [(RGB, Double)] = []
    for y in 0..<Self.high {
      for x in 0..<Self.wide {
        let at = CGPoint(x: (Double(x) + 0.5) * Self.point, y: (Double(y) + 0.5) * Self.point), n = y * Self.wide + x
        let far = pow(at.x / place.maxX * 0.45, 2) + pow(at.y / place.maxY * 0.45, 2)
        amount[n] = 1 - (1 - 0.7 * exp(-far)) * (1 - min(1, 1.6 * Double(letters[y * glow.bytesPerRow + x * 4 + 3]) / 255))
        if near.contains(at) { behind.append((RGB(picture + y * row + x * 4), amount[n])) }
      }
    }
    let deep = behind.reduce(RGB(0, 0, 0)) { $0 + $1.0 * (1 / Double(max(1, behind.count))) }.deep
    colour = CGColor(srgbRed: deep.r, green: deep.g, blue: deep.b, alpha: 1)

    let most = max(0.004, (name.light + 0.05) / Cover.contrast - 0.05)
    // All but the lightest hundredth, which is a star or a lamp
    func fits(_ strength: Double) -> Bool { behind.filter { let k = min(1, strength * $0.1); return ($0.0 * (1 - k) + deep * k).light > most }.count * 100 <= behind.count }
    guard !fits(0) else { mask = nil; return }
    var low = 0.0, top = 1.3
    for _ in 0..<9 { let middle = (low + top) / 2; if fits(middle) { top = middle } else { low = middle } }
    guard let data = CGDataProvider(data: Data(amount.map { UInt8((min(1, $0 * top) * 255).rounded()) }) as CFData) else { throw Cover.Fault.noRoom }
    mask = CGImage(width: Self.wide, height: Self.high, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: Self.wide, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: [], provider: data, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
  }
}

private struct RGB {
  let r, g, b: Double
  init(_ r: Double, _ g: Double, _ b: Double) { (self.r, self.g, self.b) = (r, g, b) }
  init(_ p: UnsafePointer<UInt8>) { self.init(Double(p[0]) / 255, Double(p[1]) / 255, Double(p[2]) / 255) }
  static func + (a: RGB, b: RGB) -> RGB { RGB(a.r + b.r, a.g + b.g, a.b + b.b) }
  static func * (a: RGB, k: Double) -> RGB { RGB(a.r * k, a.g * k, a.b * k) }
  var light: Double { luminance(r, g, b) }
  /// The same colour, nearly black and three times as full
  var deep: RGB {
    let middle = (r + g + b) / 3, k = 0.16 / max(0.16, middle)
    func one(_ v: Double) -> Double { min(1, max(0, middle + (v - middle) * 3) * k) }
    return RGB(one(r), one(g), one(b))
  }
}

/// As WCAG counts it
private func luminance(_ r: Double, _ g: Double, _ b: Double) -> Double {
  func open(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * open(r) + 0.7152 * open(g) + 0.0722 * open(b)
}
