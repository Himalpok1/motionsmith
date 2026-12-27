// Finds the person and their face in a stretch of video with the Vision
// framework that ships with macOS. Nothing is downloaded or sent anywhere.
//
//   subject VIDEO START DURATION
//
// Prints one JSON object: the frame rate, the source size, a small PNG mask per
// frame (white where the person is) and a smoothed face box per frame.
import AVFoundation
import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ text: String) { description = text }
}

let longEdge = 720.0
let maxRate = 30.0
let context = CIContext(options: [.workingColorSpace: NSNull(), .cacheIntermediates: false])
let gray = CGColorSpace(name: CGColorSpace.linearGray)!

// Lifts the main subject, whatever it is. Used when there is no person, such as
// a product on a table or an animated character.
final class Lifter {
  private var last: CGPoint?
  func mask(_ frame: CVPixelBuffer, near face: CGRect?) throws -> CVPixelBuffer? {
    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cvPixelBuffer: frame)
    try handler.perform([request])
    guard let result = request.results?.first else { return nil }
    let labels = result.instanceMask
    CVPixelBufferLockBaseAddress(labels, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(labels, .readOnly) }
    let width = CVPixelBufferGetWidth(labels), height = CVPixelBufferGetHeight(labels)
    let row = CVPixelBufferGetBytesPerRow(labels)
    let bytes = CVPixelBufferGetBaseAddress(labels)!.assumingMemoryBound(to: UInt8.self)
    var size: [Int: (n: Double, x: Double, y: Double)] = [:]
    for y in 0..<height {
      for x in 0..<width where bytes[y * row + x] > 0 {
        let sum = size[Int(bytes[y * row + x])] ?? (0, 0, 0)
        size[Int(bytes[y * row + x])] = (sum.n + 1, sum.x + Double(x), sum.y + Double(y))
      }
    }
    // Follow the subject from the frame before. Otherwise take the one with a
    // face, then the largest near the middle.
    let target = last ?? face.map { CGPoint(x: $0.midX, y: 1 - $0.midY) }
    let score = { (item: (n: Double, x: Double, y: Double)) -> Double in
      let x = item.x / item.n / Double(width), y = item.y / item.n / Double(height)
      let away = hypot(x - (target?.x ?? 0.5), y - (target?.y ?? 0.5))
      return item.n / Double(width * height) - away * (target == nil ? 0.3 : 1)
    }
    guard let best = size.max(by: { score($0.value) < score($1.value) }) else { return nil }
    last = CGPoint(
      x: best.value.x / best.value.n / Double(width),
      y: best.value.y / best.value.n / Double(height))
    return try result.generateScaledMaskForImage(
      forInstances: IndexSet(integer: best.key), from: handler)
  }
}

struct Cutout {
  let data: Data
  let share: Double
  let pixels: [UInt8]
}

// The whole head, hair included: from the highest part of the cutout above the
// face down to the chin, and as wide as the cutout is at eye level. Without a
// face, the top of the subject stands in for it. Fractions from the top left.
func head(_ cutout: Cutout, face: CGRect?, width: Int, height: Int) -> CGRect? {
  let solid = { (x: Int, y: Int) in cutout.pixels[y * width + x] > 127 }
  let run = { (y: Int, from: Int) -> (Int, Int)? in
    guard solid(from, y) else { return nil }
    var a = from, b = from
    while a > 0, solid(a - 1, y) { a -= 1 }
    while b < width - 1, solid(b + 1, y) { b += 1 }
    return (a, b)
  }
  if let face {
    let middle = min(width - 1, max(0, Int(face.midX * Double(width))))
    let eyes = min(height - 1, max(0, Int(face.midY * Double(height))))
    var top = eyes
    for x in stride(from: max(0, Int(face.minX * Double(width))), to: min(width, Int(face.maxX * Double(width))), by: 2) {
      var y = eyes
      while y > 0, solid(x, y - 1) { y -= 1 }
      top = min(top, y)
    }
    // Shoulders or a second person can join on. A head is never much wider
    // than its face.
    let spare = Int(face.width * Double(width) * 0.45)
    let edges = run(eyes, middle) ?? (Int(face.minX * Double(width)), Int(face.maxX * Double(width)))
    let left = max(edges.0, Int(face.minX * Double(width)) - spare)
    let right = min(edges.1, Int(face.maxX * Double(width)) + spare)
    let highest = max(0, Int((face.minY - face.height) * Double(height)))
    top = max(top, highest)
    return CGRect(
      x: Double(left) / Double(width), y: Double(top) / Double(height),
      width: Double(max(1, right - left)) / Double(width),
      height: face.maxY - Double(top) / Double(height))
  }
  guard let first = cutout.pixels.firstIndex(where: { $0 > 127 }),
    let last = cutout.pixels.lastIndex(where: { $0 > 127 })
  else { return nil }
  let top = first / width, tall = max(8, last / width - top)
  let row = top + tall / 6
  let across = (0..<width).filter { solid($0, row) }
  guard let a = across.first, let b = across.last, b > a else { return nil }
  let wide = Double(b - a) / Double(width)
  return CGRect(
    x: Double(a) / Double(width), y: Double(top) / Double(height), width: wide,
    height: min(Double(tall) / Double(height), wide * Double(width) / Double(height) * 1.25))
}

func png(_ mask: CVPixelBuffer, width: Int, height: Int) throws -> Cutout {
  let image = CIImage(cvPixelBuffer: mask)
  let scaled = image.transformed(
    by: CGAffineTransform(
      scaleX: Double(width) / image.extent.width,
      y: Double(height) / image.extent.height))
  var pixels = [UInt8](repeating: 0, count: width * height)
  context.render(
    scaled, toBitmap: &pixels, rowBytes: width,
    bounds: CGRect(x: 0, y: 0, width: width, height: height), format: .R8, colorSpace: nil)
  // Firm up the edge so a soft halo of the background doesn't come along, and
  // round to 16 levels, which makes the files about half the size.
  var covered = 0
  for i in pixels.indices {
    let v = min(1, max(0, (Double(pixels[i]) / 255 - 0.4) / 0.45))
    pixels[i] = UInt8((v * v * (3 - 2 * v) * 15).rounded()) * 17
    if pixels[i] > 127 { covered += 1 }
  }
  guard
    let provider = CGDataProvider(data: Data(pixels) as CFData),
    let picture = CGImage(
      width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: width,
      space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0),
      provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
  else { throw Failure("Couldn’t draw the mask.") }
  let data = NSMutableData()
  guard
    let file = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
  else { throw Failure("Couldn’t save the mask.") }
  CGImageDestinationAddImage(file, picture, nil)
  guard CGImageDestinationFinalize(file) else { throw Failure("Couldn’t save the mask.") }
  return Cutout(
    data: data as Data, share: Double(covered) / Double(width * height), pixels: pixels)
}

// Fill gaps from their neighbours, then average over about a third of a second
// so graphics glide with the head instead of jittering.
func steady(_ boxes: [CGRect?], rate: Double) -> [[Double]] {
  let known = boxes.indices.filter { boxes[$0] != nil }
  guard !known.isEmpty else { return [] }
  let filled: [CGRect] = boxes.indices.map { i in
    if let box = boxes[i] { return box }
    guard let before = known.last(where: { $0 < i }) else { return boxes[known[0]]! }
    guard let after = known.first(where: { $0 > i }) else { return boxes[before]! }
    let t = Double(i - before) / Double(after - before)
    let a = boxes[before]!, b = boxes[after]!
    let mix = { (x: Double, y: Double) in x + (y - x) * t }
    return CGRect(
      x: mix(a.minX, b.minX), y: mix(a.minY, b.minY),
      width: mix(a.width, b.width), height: mix(a.height, b.height))
  }
  let radius = max(1, Int(rate / 6))
  return filled.indices.map { i in
    var sum = [0.0, 0.0, 0.0, 0.0], total = 0.0
    for j in max(0, i - radius)...min(filled.count - 1, i + radius) {
      let weight = 1 - Double(abs(j - i)) / Double(radius + 1)
      let box = filled[j]
      for (k, v) in [box.minX, box.minY, box.width, box.height].enumerated() { sum[k] += v * weight }
      total += weight
    }
    return sum.map { ($0 / total * 10000).rounded() / 10000 }
  }
}

// Decide once per stretch, so the cutout never switches method. A cutout of a
// person has to cover their whole face, and most of the main subject if that
// subject has the face. Some drawn characters pass for a person in one frame
// and lose their head in the next, so several frames get a vote.
func trustsPerson(_ asset: AVAsset, from start: Double, length: Double, width: Int, height: Int)
  async -> Bool
{
  let generator = AVAssetImageGenerator(asset: asset)
  generator.appliesPreferredTrackTransform = true
  generator.maximumSize = CGSize(width: width * 2, height: height * 2)
  var votes = 0, total = 0
  for i in 0..<5 {
    let time = CMTime(seconds: start + length * (Double(i) + 0.5) / 5, preferredTimescale: 60000)
    guard let image = try? await generator.image(at: time).image else { continue }
    let ballot: Bool? = autoreleasepool {
      let person = VNGeneratePersonSegmentationRequest()
      person.qualityLevel = .accurate
      person.outputPixelFormat = kCVPixelFormatType_OneComponent8
      let faces = VNDetectFaceRectanglesRequest()
      var buffer: CVPixelBuffer?
      CVPixelBufferCreate(
        nil, image.width, image.height, kCVPixelFormatType_32BGRA,
        [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &buffer)
      guard let buffer else { return nil }
      context.render(CIImage(cgImage: image), to: buffer)
      guard (try? VNImageRequestHandler(cvPixelBuffer: buffer).perform([person, faces])) != nil,
        let mask = person.results?.first?.pixelBuffer,
        let picture = try? png(mask, width: width, height: height)
      else { return nil }
      let face = (faces.results ?? []).map(\.boundingBox).max { $0.width < $1.width }
      let lifted = (try? Lifter().mask(buffer, near: face)).flatMap { $0 }
        .flatMap { try? png($0, width: width, height: height) }
      // How much of the face box a cutout covers.
      let covers = { (cutout: Cutout, box: CGRect) -> Double in
        var inside = 0, all = 0
        for y in stride(from: max(0, Int((1 - box.maxY) * Double(height))), to: min(height, Int((1 - box.minY) * Double(height))), by: 2) {
          for x in stride(from: max(0, Int(box.minX * Double(width))), to: min(width, Int(box.maxX * Double(width))), by: 2) {
            all += 1
            if cutout.pixels[y * width + x] > 127 { inside += 1 }
          }
        }
        return all > 0 ? Double(inside) / Double(all) : 0
      }
      if let face {
        guard covers(picture, face) > 0.7 else { return false }
        guard let lifted, covers(lifted, face) > 0.7 else { return true }
        return picture.share >= 0.5 * lifted.share
      }
      return picture.share >= 0.02 && picture.share >= 0.6 * (lifted?.share ?? 0)
    }
    if let ballot {
      total += 1
      if ballot { votes += 1 }
    }
  }
  // Unsure means the lift, which finds people too.
  return total > 0 && Double(votes) >= 0.7 * Double(total)
}

func run() async throws {
  let args = CommandLine.arguments
  guard args.count == 4, let start = Double(args[2]), let duration = Double(args[3]),
    start >= 0, duration > 0
  else { throw Failure("Usage: subject VIDEO START DURATION") }
  let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
  guard let track = try? await asset.loadTracks(withMediaType: .video).first else {
    throw Failure("macOS can’t read this video. Convert it to MP4 or MOV first.")
  }
  let sourceRate = Double(try await track.load(.nominalFrameRate))
  let rate = min(maxRate, sourceRate > 1 ? sourceRate : maxRate)
  // The composition applies the rotation that phones store beside the picture.
  let composition = try await AVMutableVideoComposition.videoComposition(
    withPropertiesOf: asset)
  composition.frameDuration = CMTime(seconds: 1 / rate, preferredTimescale: 60000)
  let size = composition.renderSize
  guard size.width > 0, size.height > 0 else { throw Failure("This video has no picture.") }

  let reader = try AVAssetReader(asset: asset)
  let output = AVAssetReaderVideoCompositionOutput(
    videoTracks: [track],
    videoSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
  output.videoComposition = composition
  output.alwaysCopiesSampleData = false
  reader.add(output)
  let length = try await track.load(.timeRange).end.seconds
  guard start < length else { throw Failure("There are no frames at that time.") }
  reader.timeRange = CMTimeRange(
    start: CMTime(seconds: start, preferredTimescale: 60000),
    duration: CMTime(seconds: min(duration, length - start), preferredTimescale: 60000))
  guard reader.startReading() else {
    throw Failure(reader.error?.localizedDescription ?? "Couldn’t read this video.")
  }

  let person = VNGeneratePersonSegmentationRequest()
  person.qualityLevel = .accurate
  person.outputPixelFormat = kCVPixelFormatType_OneComponent8
  let faces = VNDetectFaceRectanglesRequest()
  let handler = VNSequenceRequestHandler()
  let scale = min(1, longEdge / max(size.width, size.height))
  let width = Int((size.width * scale).rounded())
  let height = Int((size.height * scale).rounded())
  let lifter =
    await trustsPerson(
      asset, from: start, length: min(duration, length - start), width: width, height: height)
    ? nil : Lifter()
  var masks: [String] = []
  var boxes: [CGRect?] = []
  var previous: CGRect?
  var coverage = 0.0
  var cutouts: [Cutout?] = []
  while let sample = output.copyNextSampleBuffer() {
    guard let frame = CMSampleBufferGetImageBuffer(sample) else { continue }
    try autoreleasepool {
      try handler.perform(lifter == nil ? [person, faces] : [faces], on: frame)
      let nearest = (faces.results ?? []).map(\.boundingBox).max { $0.width < $1.width }
      var picture: Cutout?
      if let lifter {
        picture = try lifter.mask(frame, near: nearest).map {
          try png($0, width: width, height: height)
        }
      } else if let mask = person.results?.first?.pixelBuffer {
        picture = try png(mask, width: width, height: height)
      }
      if let picture {
        masks.append(picture.data.base64EncodedString())
        coverage += picture.share
        cutouts.append(picture)
      } else {
        // Nothing found in this frame. Hold the last cutout, if there is one.
        masks.append(masks.last ?? "")
        cutouts.append(nil)
      }
      // Stay with the same person when several are in frame.
      let found = (faces.results ?? []).map(\.boundingBox)
      let score = { (box: CGRect) -> Double in
        guard let last = previous else { return box.width * box.height }
        return -hypot(box.midX - last.midX, box.midY - last.midY)
      }
      let box = found.max { score($0) < score($1) }
      previous = box ?? previous
      // Vision measures from the bottom left. Pages measure from the top left.
      boxes.append(
        box.map { CGRect(x: $0.minX, y: 1 - $0.maxY, width: $0.width, height: $0.height) })
    }
  }
  if reader.status == .failed {
    throw Failure(reader.error?.localizedDescription ?? "Couldn’t read this video.")
  }
  guard !masks.isEmpty else { throw Failure("There are no frames at that time.") }
  // Fill in missing faces first, so every frame measures the same way.
  let faceBoxes = steady(boxes, rate: rate)
  let heads = cutouts.indices.map { i -> CGRect? in
    guard let cutout = cutouts[i] else { return nil }
    let f = faceBoxes.isEmpty ? nil : faceBoxes[i]
    return head(
      cutout, face: f.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) },
      width: width, height: height)
  }
  let result: [String: Any] = [
    "start": start,
    "rate": rate,
    "subject": lifter == nil ? "person" : "object",
    "size": [Int(size.width), Int(size.height)],
    "coverage": (coverage / Double(masks.count) * 1000).rounded() / 1000,
    "faces": boxes.filter { $0 != nil }.count,
    "head": steady(heads, rate: rate),
    "masks": masks,
  ]
  FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
}

let done = DispatchSemaphore(value: 0)
var status: Int32 = 0
Task {
  do { try await run() } catch {
    let text = (error as? Failure)?.description ?? error.localizedDescription
    FileHandle.standardError.write((text + "\n").data(using: .utf8)!)
    status = 1
  }
  done.signal()
}
done.wait()
exit(status)
