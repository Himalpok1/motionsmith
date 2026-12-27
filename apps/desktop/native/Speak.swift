// Reads text aloud into a WAV file with the voices on this Mac, and reports
// when each word is spoken. Nothing is downloaded or sent anywhere.
//
//   speak voices
//   speak VOICE RATE FILE.wav < text
//
// RATE is 1 for the voice's normal speed. Prints one JSON object.
import AVFoundation
import Foundation

struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ text: String) { description = text }
}

func show(_ value: Any) throws {
  FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: value))
}

func voices() throws {
  let list = AVSpeechSynthesisVoice.speechVoices().compactMap { voice -> [String: Any]? in
    // Leave out the joke voices.
    if voice.voiceTraits.contains(.isNoveltyVoice) { return nil }
    return [
      "id": voice.identifier, "name": voice.name, "language": voice.language,
      "quality": voice.quality.rawValue,
    ]
  }
  try show(["voices": list, "language": AVSpeechSynthesisVoice.currentLanguageCode()])
}

final class Recorder {
  private let synthesizer = AVSpeechSynthesizer()
  private var file: AVAudioFile?
  private var frames: AVAudioFramePosition = 0
  private var rate = 22050.0
  private var marks: [(range: NSRange, offset: Int)] = []
  private var problem: Error?
  private var bytesPerFrame = 2

  func record(_ text: String, voice: AVSpeechSynthesisVoice, speed: Double, to url: URL) throws
    -> [String: Any]
  {
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = voice
    utterance.rate = min(
      AVSpeechUtteranceMaximumSpeechRate,
      max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * Float(speed)))
    var done = false
    synthesizer.write(utterance) { [self] buffer in
      guard let buffer = buffer as? AVAudioPCMBuffer else { return }
      if buffer.frameLength == 0 {
        done = true
        return
      }
      do {
        if file == nil {
          rate = buffer.format.sampleRate
          bytesPerFrame = Int(buffer.format.streamDescription.pointee.mBytesPerFrame)
          file = try AVAudioFile(
            forWriting: url,
            settings: [
              AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate,
              AVNumberOfChannelsKey: buffer.format.channelCount, AVLinearPCMBitDepthKey: 16,
              AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
            ],
            commonFormat: buffer.format.commonFormat, interleaved: buffer.format.isInterleaved)
        }
        try file?.write(from: buffer)
        frames += AVAudioFramePosition(buffer.frameLength)
      } catch { problem = error }
    } toMarkerCallback: { [self] list in
      for mark in list where mark.mark == .word {
        marks.append((mark.textRange, Int(mark.byteSampleOffset)))
      }
    }
    let limit = Date().addingTimeInterval(120)
    // A sandbox can cut off the speech service. It never answers, so don't wait.
    let first = Date().addingTimeInterval(15)
    while !done, problem == nil, Date() < limit {
      RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.02))
      if frames == 0, Date() > first {
        throw Failure(
          "The Mac’s voices didn’t answer. They can’t be used inside a sandbox. Run this command again with permission to run outside it, or ask the user to press Make video on the storyboard."
        )
      }
    }
    // The word times can arrive just after the last of the sound.
    let late = Date().addingTimeInterval(1.5)
    while marks.isEmpty, problem == nil, Date() < late {
      RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.02))
    }
    if let problem { throw problem }
    guard done, frames > 0 else { throw Failure("This voice didn’t say anything. Try another one.") }
    file = nil
    let source = text as NSString
    return [
      "duration": Double(frames) / rate,
      "rate": rate,
      "bytesPerFrame": bytesPerFrame,
      "marks": marks.map { mark -> [String: Any] in
        ["text": NSMaxRange(mark.range) <= source.length ? source.substring(with: mark.range) : "",
         "at": mark.range.location, "length": mark.range.length, "offset": mark.offset]
      },
    ]
  }
}

do {
  let args = CommandLine.arguments
  if args.count == 2, args[1] == "voices" {
    try voices()
  } else if args.count == 4, let speed = Double(args[2]) {
    guard let voice = AVSpeechSynthesisVoice(identifier: args[1]) else {
      throw Failure("That voice isn’t on this Mac.")
    }
    let input = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
    try show(Recorder().record(input, voice: voice, speed: speed, to: URL(fileURLWithPath: args[3])))
  } else {
    throw Failure("Usage: speak voices | speak VOICE RATE FILE.wav < text")
  }
} catch {
  let text = (error as? Failure)?.description ?? error.localizedDescription
  FileHandle.standardError.write((text + "\n").data(using: .utf8)!)
  exit(1)
}
