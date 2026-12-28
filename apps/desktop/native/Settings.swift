import AppKit
import SwiftUI
import CoreImage.CIFilterBuiltins

func icon(_ name: String, size: CGFloat = 17) -> NSImage {
  let image = NSImage(data: Data(base64Encoded: iconData[name]!)!)!
  image.size = NSSize(width: size, height: size)
  image.isTemplate = true
  return image
}

private struct Shortcut: Codable, Identifiable {
  let id, label, keys, standard: String
  let playback: Bool
  var modified: Bool { keys != standard }
}

// Match the physical KeyboardEvent.code used by the editor, even with
// Shift, Option or a non-Latin input source active.
enum ShortcutKeys {
  static var workspace = Set<String>()
  static let names: [UInt16: String] = [
    0: "A", 1: "S", 2: "D", 3: "F", 4: "H", 5: "G", 6: "Z", 7: "X", 8: "C", 9: "V",
    11: "B", 12: "Q", 13: "W", 14: "E", 15: "R", 16: "Y", 17: "T",
    18: "1", 19: "2", 20: "3", 21: "4", 22: "6", 23: "5", 24: "=", 25: "9",
    26: "7", 27: "-", 28: "8", 29: "0", 30: "]", 31: "O", 32: "U", 33: "[",
    34: "I", 35: "P", 36: "Return", 37: "L", 38: "J", 39: "'", 40: "K", 41: ";",
    42: "\\", 43: ",", 44: "/", 45: "N", 46: "M", 47: ".", 49: "Space", 50: "`",
    123: "←", 124: "→", 125: "↓", 126: "↑",
  ]
  static func chord(_ event: NSEvent) -> String? {
    guard let key = names[event.keyCode] else { return nil }
    let flags = event.modifierFlags
    var value = ""
    if flags.contains(.control) { value += "⌃" }
    if flags.contains(.option) { value += "⌥" }
    if flags.contains(.shift) { value += "⇧" }
    if flags.contains(.command) { value += "⌘" }
    return value + key
  }
}

private struct DownloadItem: Codable, Identifiable {
  let id, name, url: String
  let size: Int64
  let inUse, keep, present: Bool
}
private struct Storage: Codable {
  let days, message, pending: String
  let items: [DownloadItem]
}
private struct Phone: Codable {
  struct Device: Codable, Identifiable {
    let id, name: String
    let seen: Double
  }
  let enabled: Bool
  let problem, link: String
  let devices: [Device]
}
private struct Preferences: Codable {
  var phone: Phone
  var storage: Storage
  struct Reasoning: Codable {
    var automatic, defaultModel, defaultEffort, effort: String
    var options: [String]
  }
  var theme, provider, permissions, model, root, folderError: String
  var choices, older: [String]
  var labels: [String: String]
  var shortcuts: [Shortcut]
  var tools: [String: Bool]
  var reasoning: Reasoning
}

private struct Request: Decodable {
  let action: String
  let state: Preferences
  let testing: Bool
  let test: [String]
}

private let pages = ["General", "Agents", "Library", "Storage", "Tools", "iPhone", "Shortcuts"]

private final class SettingsModel: ObservableObject {
  @Published var state: Preferences
  @Published var recording: String?
  @Published var warning = ""
  func record(_ id: String? = nil) {
    warning = ""
    recording = id
  }
  func reset(_ id: String) {
    if let item = state.shortcuts.first(where: { $0.id == id }),
      let other = state.shortcuts.first(where: { $0.id != id && $0.keys == item.standard })
    {
      record(id)
      warning = "Change “" + other.label + "” first to free up " + item.standard + "."
      return
    }
    record()
    send("shortcut." + id, "")
  }
  func handle(_ event: NSEvent) -> Bool {
    guard let item = state.shortcuts.first(where: { $0.id == recording }) else { return false }
    if event.isARepeat { return true }
    if event.keyCode == 53 {
      record()
      return true
    }
    guard let value = ShortcutKeys.chord(event) else {
      warning = "Choose a letter, number, arrow or punctuation key."
      return true
    }
    let reserved: Set<String> = [
      "⌘Q", "⌘W", "⌘H", "⌥⌘H", "⌘M", "⌘,", "⌘`", "⌘A", "⌘C", "⌘V",
      "⌘X", "⌘Z", "⇧⌘Z", "⌥⇧⌘V", "⌘R", "⇧⌘R", "⌥⌘I", "⌃⌘F",
      "⌘0", "⌘=", "⇧⌘=", "⌘-", "⌘Space", "⌘Return", "⌘←", "⌘→", "⌘↑", "⌘↓",
    ]
    if reserved.contains(value) {
      warning = "That shortcut is reserved for macOS or editing."
    } else if !event.modifierFlags.contains(.command) && !(item.id == "quote" && value == "⌥Return")
      && !(item.playback && event.modifierFlags.intersection([.option, .control]).isEmpty
        && event.keyCode != 36)
    {
      warning = "Include Command (⌘) in this shortcut."
    } else if let other = state.shortcuts.first(where: { $0.id != item.id && $0.keys == value }) {
      warning = "Already assigned to “" + other.label + "”."
    } else {
      record()
      send("shortcut." + item.id, value)
    }
    return true
  }
  @Published var history = ["General"]
  @Published var index = 0
  var page: String { history[index] }
  let send: (String, String) -> Void
  init(_ initial: Preferences, send: @escaping (String, String) -> Void) {
    state = initial
    self.send = send
  }
  func visit(_ section: String?) {
    guard let section, section != page, pages.contains(section) else { return }
    record()
    history = Array(history.prefix(index + 1)) + [section]
    index += 1
  }
  func step(_ delta: Int) {
    record()
    if history.indices.contains(index + delta) { index += delta }
  }
  func choice(_ key: String, _ path: KeyPath<Preferences, String>) -> Binding<String> {
    Binding(get: { self.state[keyPath: path] }, set: { self.send(key, $0) })
  }
}

// The same ink, candy colours and type as the workspace in candy.css.
private enum Studio {
  private static func color(_ light: UInt32, _ dark: UInt32) -> Color {
    func make(_ v: UInt32) -> NSColor {
      NSColor(
        srgbRed: CGFloat(v >> 24 & 255) / 255, green: CGFloat(v >> 16 & 255) / 255,
        blue: CGFloat(v >> 8 & 255) / 255, alpha: CGFloat(v & 255) / 255)
    }
    return Color(
      nsColor: NSColor(name: nil) {
        make($0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light)
      })
  }
  static let ink = color(0x1618_1dff, 0xf1f3_f7ff)
  static let muted = color(0x565b_67ff, 0xa3a9_b7ff)
  static let frame = color(0xf4f2_f8ff, 0x1011_17ff)
  static let base = color(0xffff_ffff, 0x1416_1bff)
  static let panel = color(0xffff_ffff, 0x1a1d_24ff)
  static let hover = color(0x1618_1d0d, 0xffff_ff0f)
  static let edge = color(0x1618_1d1f, 0xffff_ff1f)
  static let stroke = color(0x1618_1d33, 0xffff_ff38)
  static let cobalt = color(0x2558_eaff, 0x3d6d_ffff)
  static let link = color(0x2150_d6ff, 0x8fad_ffff)
  static let danger = color(0xc036_1aff, 0xff8d_72ff)
  static let glass = color(0xffff_ff99, 0xffff_ff14)
  static let rim = color(0xffff_ffcc, 0xffff_ff1c)
  static let picked = color(0xffff_ffe6, 0xffff_ff26)
  static let sky = color(0x5cb3_ffff, 0x5cb3_ffff)
  static let pink = color(0xff8d_bdff, 0xff8d_bdff)
  static let grape = color(0x9e80_ffff, 0x9e80_ffff)
  static let mint = color(0x4dd1_a1ff, 0x4dd1_a1ff)
  static let coral = color(0xff7a_5cff, 0xff7a_5cff)
  /// Readable shades of the candy colours, for symbols in the rail.
  static func hue(_ page: String) -> Color {
    switch page {
    case "General": color(0x6b4b_d6ff, 0xbda8_ffff)
    case "Agents": color(0xcc3a_7dff, 0xff9d_c7ff)
    case "Library": color(0x1673_c9ff, 0x7cc4_ffff)
    case "Storage": color(0x0f81_59ff, 0x6fe0_b8ff)
    case "Tools": color(0xa864_00ff, 0xffd0_6bff)
    case "iPhone": color(0xc244_24ff, 0xffa4_8dff)
    default: color(0x2150_d6ff, 0x8fad_ffff)
    }
  }
  static func glow(_ page: String) -> [Color] {
    switch page {
    case "Agents": [grape, pink, amber]
    case "Library": [mint, sky, grape]
    case "Storage": [sky, mint, amber]
    case "Tools": [mint, amber, coral]
    case "iPhone": [amber, coral, pink]
    default: [pink, grape, sky]
    }
  }
  static let amber = color(0xffc5_3dff, 0xffc5_3dff)
  static let onAmber = color(0x1618_1dff, 0x1618_1dff)
  static let railWidth: CGFloat = 104
  static let bar: CGFloat = 46

  private static let families: [CTFontDescriptor] = {
    var info = Dl_info()
    guard dladdr(#dsohandle, &info) != 0, let path = info.dli_fname else { return [] }
    let folder = URL(fileURLWithPath: String(cString: path)).deletingLastPathComponent()
    return ["figtree.woff2", "figtree-ext.woff2"].compactMap {
      let list = CTFontManagerCreateFontDescriptorsFromURL(
        folder.appendingPathComponent($0) as CFURL)
      return (list as? [CTFontDescriptor])?.first
    }
  }()
  static var loaded: Bool { !families.isEmpty }
  static func font(_ size: CGFloat, _ weight: Int = 450) -> Font {
    guard let first = families.first else {
      return .system(size: size, weight: weight >= 600 ? .semibold : .regular)
    }
    let axis = [0x7767_6874: weight]
    let rest = families.dropFirst().map {
      CTFontDescriptorCreateCopyWithAttributes(
        $0, [kCTFontVariationAttribute: axis] as CFDictionary)
    }
    let described = CTFontDescriptorCreateCopyWithAttributes(
      first,
      [kCTFontVariationAttribute: axis, kCTFontCascadeListAttribute: rest] as CFDictionary)
    return Font(CTFontCreateWithFontDescriptor(described, size, nil))
  }
}

// Soft colour behind the window, one mix for each page.
private struct Glow: View {
  let page: String
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    let colors = Studio.glow(page)
    let places: [UnitPoint] = [.topLeading, .top, .topTrailing]
    GeometryReader { g in
      ZStack {
        Studio.frame
        ForEach(0..<3, id: \.self) { n in
          RadialGradient(
            colors: [colors[n].opacity(scheme == .dark ? 0.24 : 0.46), colors[n].opacity(0)],
            center: places[n], startRadius: 0, endRadius: g.size.width * 0.6)
        }
      }
    }
    .animation(still ? nil : .easeOut(duration: 0.5), value: page)
    .accessibilityHidden(true)
  }
}

private struct Diamond: Shape {
  func path(in rect: CGRect) -> Path {
    Path { p in
      p.move(to: CGPoint(x: rect.midX, y: rect.minY))
      p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
      p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
      p.addLine(to: CGPoint(x: rect.minX, y: rect.midY))
      p.closeSubpath()
    }
  }
}

private struct StudioButton: ButtonStyle {
  enum Kind { case plain, primary, danger, link }
  var kind = Kind.plain
  @Environment(\.isEnabled) private var enabled
  func makeBody(configuration: Configuration) -> some View {
    let ink: Color =
      switch kind {
      case .plain: Studio.ink
      case .primary: .white
      case .danger: Studio.danger
      case .link: Studio.link
      }
    configuration.label
      .font(Studio.font(13, 550)).foregroundStyle(ink).lineLimit(1)
      .padding(.horizontal, kind == .link ? 0 : 12).frame(height: kind == .link ? 20 : 28)
      .background(
        kind == .primary ? Studio.cobalt : kind == .link ? .clear : Studio.panel,
        in: Capsule()
      )
      .overlay {
        if kind == .plain || kind == .danger {
          RoundedRectangle(cornerRadius: 14, style: .circular).strokeBorder(Studio.stroke, lineWidth: 1)
        }
      }
      .contentShape(Rectangle())
      .opacity(!enabled ? 0.45 : configuration.isPressed ? 0.7 : 1)
      .fixedSize()
  }
}

// One card of rows. Each row draws the line under it, and the card hides the last.
private struct Card<Content: View, Footer: View>: View {
  var title: String?
  @ViewBuilder var content: Content
  @ViewBuilder var footer: Footer
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let title {
        Text(title).font(Studio.font(13, 650)).foregroundStyle(Studio.ink)
          .accessibilityAddTraits(.isHeader)
      }
      VStack(spacing: 0) { content }
        .padding(.bottom, -1)
        .background(Studio.panel)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: .black.opacity(0.06), radius: 10, y: 4)
      VStack(alignment: .leading, spacing: 6) { footer }
        .font(Studio.font(12)).foregroundStyle(Studio.muted)
        .fixedSize(horizontal: false, vertical: true)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
extension Card where Footer == EmptyView {
  init(title: String? = nil, @ViewBuilder content: () -> Content) {
    self.init(title: title, content: content, footer: { EmptyView() })
  }
}
private struct Row<Content: View>: View {
  @ViewBuilder var content: Content
  var body: some View {
    HStack(spacing: 12) { content }
      .font(Studio.font(13)).foregroundStyle(Studio.ink)
      .padding(.horizontal, 14).padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 45, alignment: .leading)
      .overlay(alignment: .bottom) { Studio.edge.frame(height: 1) }
  }
}
private struct Fact: View {
  let name, value: String
  var body: some View {
    Row {
      Text(name)
      Spacer()
      Text(value).foregroundStyle(Studio.muted)
    }
    .accessibilityElement(children: .combine)
  }
}
private struct Choice<Items: View>: View {
  let name, value: String
  @ViewBuilder var items: Items
  var body: some View {
    Row {
      Text(name).accessibilityHidden(true)
      Spacer()
      Menu {
        items
      } label: {
        HStack(spacing: 7) {
          Text(value).truncationMode(.middle)
          Image(nsImage: icon("disclosure", size: 13)).foregroundStyle(Studio.muted)
        }
        .font(Studio.font(13, 550)).foregroundStyle(Studio.ink).lineLimit(1)
        .padding(.horizontal, 12).frame(height: 28).contentShape(Capsule())
      }
      .menuStyle(.button).menuIndicator(.hidden).buttonStyle(.plain).fixedSize()
      .background(Studio.panel, in: Capsule())
      .overlay {
        RoundedRectangle(cornerRadius: 14, style: .circular)
          .strokeBorder(Studio.stroke, lineWidth: 1).allowsHitTesting(false)
      }
      .accessibilityLabel(name).accessibilityValue(value)
    }
  }
}

// Pairs the companion app and lists the phones that can use this Mac.
private struct PhoneSettings: View {
  @ObservedObject var model: SettingsModel
  private var phone: Phone { model.state.phone }
  private var code: NSImage? {
    let filter = CIFilter.qrCodeGenerator()
    filter.message = Data(phone.link.utf8)
    filter.correctionLevel = "L"
    guard let image = filter.outputImage else { return nil }
    let rep = NSCIImageRep(ciImage: image.transformed(by: .init(scaleX: 6, y: 6)))
    let result = NSImage(size: rep.size)
    result.addRepresentation(rep)
    return result
  }
  private func seen(_ device: Phone.Device) -> String {
    let date = Date(timeIntervalSince1970: device.seen / 1000)
    return "Last used " + date.formatted(date: .abbreviated, time: .shortened)
  }
  var body: some View {
    Card(title: "Connection") {
      Row {
        Text("Allow my iPhone to use this Mac").accessibilityHidden(true)
        Spacer()
        Toggle(
          "Allow my iPhone to use this Mac",
          isOn: Binding(
            get: { phone.enabled }, set: { model.send("phone.enabled", $0 ? "true" : "false") })
        )
        .labelsHidden().toggleStyle(.switch).controlSize(.small)
      }
    } footer: {
      if !phone.problem.isEmpty { Text(phone.problem).foregroundStyle(Studio.danger) }
      Text(
        "A connected iPhone can send prompts, answer permission requests and get videos while Cast Rapid is open and this Mac is awake. It uses the agent and permissions chosen here."
      )
      Text(
        "Both devices need to be on the same Wi-Fi network, or have Tailscale set up and connected."
      )
    }
    if phone.enabled {
      if !phone.link.isEmpty {
        Card(title: "Connect an iPhone") {
          HStack(alignment: .top, spacing: 18) {
            if let code {
              Image(nsImage: code).interpolation(.none).resizable()
                .frame(width: 208, height: 208).padding(10)
                .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .accessibilityLabel("Pairing code")
            }
            VStack(alignment: .leading, spacing: 12) {
              Text(
                "Open Cast Rapid on the iPhone and scan this code. It works once, for ten minutes."
              )
              .fixedSize(horizontal: false, vertical: true)
              Button("Copy link instead") {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(phone.link, forType: .string)
              }
              Button("Cancel") { model.send("phone.cancel", "") }
            }
            .font(Studio.font(13)).foregroundStyle(Studio.ink)
            Spacer(minLength: 0)
          }
          .padding(16)
        } footer: {
          Text("Anyone who scans the code can use Cast Rapid on this Mac, so don’t share it.")
        }
      }
      Card(title: "Connected iPhones") {
        ForEach(phone.devices) { device in
          Row {
            VStack(alignment: .leading, spacing: 1) {
              Text(device.name).lineLimit(1)
              Text(seen(device)).font(Studio.font(12)).foregroundStyle(Studio.muted)
            }
            Spacer()
            Button("Disconnect") { model.send("phone.forget", device.id) }
              .buttonStyle(StudioButton(kind: .danger))
              .accessibilityLabel("Disconnect " + device.name)
          }
        }
        if phone.link.isEmpty {
          Row {
            Text(phone.devices.isEmpty ? "No iPhone is connected yet." : "")
              .foregroundStyle(Studio.muted)
            Spacer()
            Button("Connect an iPhone") { model.send("phone.pair", "") }
          }
        } else if phone.devices.isEmpty {
          Row { Text("Waiting for the first one…").foregroundStyle(Studio.muted) }
        }
      }
    }
  }
}

private struct DownloadSettings: View {
  @ObservedObject var model: SettingsModel
  @State private var confirming = false
  private var storage: Storage { model.state.storage }
  private static let ages = [
    ("7", "After 7 days"), ("30", "After 30 days"), ("90", "After 90 days"), ("0", "Never"),
  ]
  private func bytes(_ n: Int64) -> String {
    n == 0 ? "0 bytes" : ByteCountFormatter.string(fromByteCount: n, countStyle: .file)
  }
  private func row(_ item: DownloadItem) -> some View {
    Row {
      VStack(alignment: .leading, spacing: 1) {
        Text(item.name).lineLimit(1).truncationMode(.middle).help(item.name)
        HStack(spacing: 8) {
          Button(URL(string: item.url)?.host ?? "Open link") {
            model.send("storage.open", item.id)
          }.buttonStyle(StudioButton(kind: .link)).help(item.url)
          if item.present { Text(bytes(item.size)).fixedSize() }
          if item.inUse { Text("In use").fixedSize() }
        }.font(Studio.font(12)).foregroundStyle(Studio.muted).lineLimit(1)
      }.frame(maxWidth: .infinity, alignment: .leading)
      if item.present {
        Text("Keep offline").fixedSize()
        Toggle(
          "Keep offline",
          isOn: Binding(
            get: { item.keep },
            set: { model.send($0 ? "storage.keep" : "storage.release", item.id) }
          )
        ).labelsHidden().toggleStyle(.switch).controlSize(.small).fixedSize()
      } else if storage.pending == item.id {
        ProgressView().controlSize(.small)
        Button("Cancel") { model.send("storage.cancel", item.id) }
      } else {
        if !item.inUse {
          Button("Forget") { model.send("storage.forget", item.id) }
            .help("Remove this link from download history")
        }
        Button("Download again") { model.send("storage.download", item.id) }
          .disabled(!storage.pending.isEmpty)
      }
    }
  }
  var body: some View {
    let local = storage.items.filter(\.present)
    let cleared = storage.items.filter { !$0.present }
    let unused = local.filter { !$0.keep && !$0.inUse }
    let ids = unused.map(\.id).joined(separator: ",")
    Card(title: "Downloads") {
      Choice(
        name: "Move unused downloads to Trash",
        value: Self.ages.first { $0.0 == storage.days }?.1 ?? "Never"
      ) {
        Picker("", selection: model.choice("storage.days", \.storage.days)) {
          ForEach(Self.ages, id: \.0) { Text($0.1).tag($0.0) }
        }.pickerStyle(.inline).labelsHidden()
      }
      Fact(name: "Downloaded files", value: bytes(local.reduce(0) { $0 + $1.size }))
      Row {
        Text("Unused")
        Text(bytes(unused.reduce(0) { $0 + $1.size })).foregroundStyle(Studio.muted)
        Spacer()
        if confirming {
          Button("Cancel") { confirming = false }
          Button("Move to Trash", role: .destructive) {
            confirming = false
            model.send("storage.clear", ids)
          }.buttonStyle(StudioButton(kind: .danger))
        } else {
          Button("Clear unused downloads…") { confirming = true }
            .disabled(unused.isEmpty || !storage.pending.isEmpty)
        }
      }.onChange(of: ids) { confirming = false }
    } footer: {
      if !storage.message.isEmpty { Text(storage.message).foregroundStyle(Studio.ink) }
      Text(
        "Cleanup skips drafts and files kept offline. Project media, saved styles and originals stay in place. Shared files may free less space than shown."
      )
    }
    Card(title: "In this library") {
      if local.isEmpty {
        Row { Text("No downloaded files in this library.").foregroundStyle(Studio.muted) }
      }
      ForEach(local) { item in row(item) }
    }
    if !cleared.isEmpty {
      Card(title: "Previous downloads") {
        ForEach(cleared) { item in row(item) }
      } footer: {
        Text(
          "Links are saved on this Mac. A download may become unavailable if the original is removed."
        )
      }
    }
  }
}

// A small drawing of the workspace in the colours of each appearance.
private struct Miniature: View {
  let dark: Bool
  var body: some View {
    let frame = dark ? Color(white: 0.07) : Color(red: 0.96, green: 0.95, blue: 0.97)
    let panel = dark ? Color(red: 0.12, green: 0.14, blue: 0.17) : .white
    let line = dark ? Color(white: 0.45) : Color(white: 0.62)
    HStack(spacing: 0) {
      ZStack(alignment: .top) {
        RoundedRectangle(cornerRadius: 6).fill(panel.opacity(0.8))
        Diamond().fill(Studio.amber).frame(width: 9, height: 9).padding(.top, 7)
      }.frame(width: 17).padding(6)
      ZStack {
        RoundedRectangle(cornerRadius: 6).fill(panel).padding(.vertical, 6)
        Diamond().fill(Studio.cobalt).frame(width: 11, height: 11)
      }
      VStack(alignment: .leading, spacing: 5) {
        ForEach([24, 17, 21], id: \.self) { width in
          Capsule().fill(line).frame(width: CGFloat(width), height: 2.5)
        }
        Spacer()
      }
      .padding(7).frame(width: 38).background(panel, in: RoundedRectangle(cornerRadius: 6))
      .padding(6)
    }
    .background {
      LinearGradient(
        colors: [Studio.amber, Studio.pink, Studio.grape].map { $0.opacity(dark ? 0.4 : 0.7) },
        startPoint: .leading, endPoint: .trailing
      )
      .mask { LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom) }
      .background(frame)
    }
  }
}
private struct Appearance: View {
  @ObservedObject var model: SettingsModel
  private let options = [("system", "System"), ("light", "Light"), ("dark", "Dark")]
  var body: some View {
    HStack(spacing: 14) {
      ForEach(options, id: \.0) { id, name in
        let chosen = model.state.theme == id
        Button {
          model.send("theme", id)
        } label: {
          VStack(spacing: 9) {
            ZStack {
              Miniature(dark: id == "dark")
              if id == "system" {
                Miniature(dark: true).mask(alignment: .trailing) {
                  GeometryReader { g in
                    Rectangle().frame(width: g.size.width / 2).offset(x: g.size.width / 2)
                  }
                }
              }
            }
            .frame(height: 96).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay {
              RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(chosen ? Studio.link : Studio.stroke, lineWidth: chosen ? 2 : 1)
            }
            HStack(spacing: 6) {
              if chosen { Diamond().fill(Studio.link).frame(width: 8, height: 8) }
              Text(name).font(Studio.font(13, chosen ? 650 : 500))
            }.foregroundStyle(chosen ? Studio.ink : Studio.muted)
          }.contentShape(Rectangle())
        }
        .buttonStyle(.plain).frame(maxWidth: .infinity)
        .accessibilityLabel(name).accessibilityAddTraits(chosen ? .isSelected : [])
      }
    }
  }
}

private struct RailButton: View {
  let page: String
  let current: Bool
  let action: () -> Void
  @State private var over = false
  var body: some View {
    Button(action: action) {
      VStack(spacing: 5) {
        Image(nsImage: icon(page, size: 20)).foregroundStyle(Studio.hue(page))
        Text(page).font(Studio.font(11, 550)).foregroundStyle(Studio.ink)
      }
      .frame(maxWidth: .infinity).frame(height: 56)
      .background(
        current ? Studio.picked : over ? Studio.hover : .clear,
        in: RoundedRectangle(cornerRadius: 17, style: .continuous)
      )
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain).onHover { over = $0 }
    .accessibilityAddTraits(current ? .isSelected : [])
  }
}

private struct SettingsContent: View {
  @ObservedObject var model: SettingsModel
  @State private var custom = ""
  @State private var showCustom = false
  private var state: Preferences { model.state }
  private func label(_ id: String) -> String { state.labels[id] ?? id }
  private func effort(_ id: String) -> String { id == "xhigh" ? "Extra high" : id.capitalized }
  private var customID: String { custom.trimmingCharacters(in: .whitespacesAndNewlines) }
  private var valid: Bool {
    customID.count <= 120
      && customID.range(of: #"^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$"#, options: .regularExpression) != nil
  }
  private func applyModel() {
    guard valid else { return }
    model.send("model", customID)
    custom = ""
    showCustom = false
  }
  private func modelItem(_ value: String, _ title: String) -> some View {
    Toggle(
      title,
      isOn: Binding(
        get: { self.state.model == value },
        set: { _ in self.model.send("model", value) }
      ))
  }
  private static let agentNames = [
    ("codex", "Codex"), ("claude", "Claude Code"), ("api", "Local or custom API"),
  ]
  private var modes: [(String, String)] {
    [
      ("ask", "Ask first"), ("edit", "Auto-accept edits"), ("auto", "Auto"),
      ("full", "Full access"),
    ]
      // Kept for anyone who chose it before the modes above.
      + (state.permissions == "quiet" ? [("quiet", "Edits only, deny the rest")] : [])
  }
  private func options(_ items: [(String, String)], _ selection: Binding<String>) -> some View {
    Picker("", selection: selection) {
      ForEach(items, id: \.0) { Text($0.1).tag($0.0) }
    }.pickerStyle(.inline).labelsHidden()
  }
  private func name(_ items: [(String, String)], _ id: String) -> String {
    items.first { $0.0 == id }?.1 ?? id
  }
  @ViewBuilder private var agents: some View {
    let reasoning = state.reasoning
    let inherited =
      reasoning.defaultModel.isEmpty
      ? reasoning.automatic : "Automatic · " + reasoning.defaultModel
    let levels =
      [
        (
          "",
          reasoning.defaultEffort.isEmpty
            ? reasoning.automatic : "Automatic · " + effort(reasoning.defaultEffort)
        )
      ] + reasoning.options.map { ($0, effort($0)) }
    Card(title: "New threads") {
      Choice(name: "Default agent", value: name(Self.agentNames, state.provider)) {
        options(Self.agentNames, model.choice("provider", \.provider))
      }.onChange(of: state.provider) {
        custom = ""
        showCustom = false
      }
      Choice(name: "Default model", value: state.model.isEmpty ? inherited : label(state.model)) {
        if state.provider != "api" { modelItem("", inherited) }
        ForEach(state.choices, id: \.self) { modelItem($0, label($0)) }
        if !state.older.isEmpty {
          Menu("Older models") {
            ForEach(state.older, id: \.self) { modelItem($0, label($0)) }
          }
        }
        if state.provider != "api" {
          Divider()
          Button("Other model…") { showCustom = true }
        }
      }
      if state.provider == "api" {
        Row {
          Text("Servers and API keys")
          Spacer()
          Button("Manage connections…") { model.send("connections", "") }
        }
      }
      if showCustom {
        Row {
          TextField("Custom model ID", text: $custom, prompt: Text("CLI model ID"))
            .textFieldStyle(.plain).padding(.horizontal, 10).frame(height: 28)
            .background(Studio.base, in: Capsule())
            .overlay {
              RoundedRectangle(cornerRadius: 14, style: .circular).strokeBorder(Studio.stroke, lineWidth: 1)
            }
            .onSubmit(applyModel)
          Button("Cancel") { showCustom = false }
          Button("Use model", action: applyModel).disabled(!valid)
            .buttonStyle(StudioButton(kind: .primary))
        }
      }
      Choice(name: "Default reasoning", value: name(levels, reasoning.effort)) {
        options(levels, model.choice("effort", \.reasoning.effort))
      }
    } footer: {
      Text("Use the picker in chat to change the model for just that thread.")
    }
    Card(title: "Permissions") {
      Choice(name: "Permission mode", value: name(modes, state.permissions)) {
        options(modes, model.choice("permissions", \.permissions))
      }
    } footer: {
      Text(permissionDetail).foregroundStyle(Studio.ink)
      Text(
        "Changes apply on the next message. Codex and Claude Code can read local files in every mode. Only open trusted projects."
      )
    }
  }
  private var permissionDetail: String {
    switch state.permissions {
    case "ask": return "The agent asks before running commands or writing files."
    case "edit": return "The agent edits videos in the thread and asks before most commands."
    case "quiet": return "The agent edits videos in the thread. Cast Rapid denies every other request."
    case "full":
      return "The agent runs any command and changes any file on this Mac without asking."
    default:
      return "The agent edits videos and runs routine commands, and asks about risky ones. With a local or custom API it asks before every command."
    }
  }
  private func shortcuts(_ title: String, playback: Bool) -> some View {
    Card(title: title) {
      ForEach(state.shortcuts.filter { $0.playback == playback }) { item in
        let active = model.recording == item.id
        Row {
          VStack(alignment: .leading, spacing: 2) {
            Text(item.label)
            if active {
              Text(model.warning.isEmpty ? "Press Escape to cancel." : model.warning)
                .font(Studio.font(12)).foregroundStyle(Studio.muted)
            }
          }
          Spacer()
          if item.modified && !active {
            Button("Reset") { model.reset(item.id) }
              .buttonStyle(StudioButton(kind: .link))
              .accessibilityLabel("Reset " + item.label)
              .help("Restore " + item.standard)
          }
          Button {
            model.record(active ? nil : item.id)
          } label: {
            Text(active ? "Press keys…" : item.keys)
              .font(Studio.font(13, 600))
              .foregroundStyle(active ? Studio.onAmber : Studio.ink)
              .padding(.horizontal, 10).frame(minWidth: 84).frame(height: 26)
              .background(
                active ? Studio.amber : Studio.hover, in: Capsule()
              )
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Change " + item.label)
          .accessibilityValue(active ? "Recording" : item.keys)
        }
      }
    }
  }
  @ViewBuilder private var details: some View {
    switch model.page {
    case "General":
      VStack(alignment: .leading, spacing: 12) {
        Text("Appearance").font(Studio.font(13, 650)).foregroundStyle(Studio.ink)
          .accessibilityAddTraits(.isHeader)
        Appearance(model: model)
      }
    case "Agents": agents
    case "Storage": DownloadSettings(model: model)
    case "iPhone": PhoneSettings(model: model)
    case "Tools":
      Card(title: "Local tools") {
        ForEach(state.tools.keys.sorted(), id: \.self) { name in
          let found = state.tools[name] == true
          Row {
            Diamond().fill(found ? Studio.link : .clear)
              .overlay { Diamond().stroke(found ? Studio.link : Studio.muted, lineWidth: 1.2) }
              .frame(width: 9, height: 9)
            Text(name)
            Spacer()
            Text(
              found ? "Found" : name == "Speech model" ? "Downloads on first use" : "Not found"
            ).foregroundStyle(Studio.muted)
          }.accessibilityElement(children: .combine)
        }
      } footer: {
        Text(
          "Cast Rapid uses Chrome for MP4 export or downloads a private renderer on first export. Transcribing downloads a 670 MB speech model on first use. Agent detection doesn’t check sign-in."
        )
      }
      Button("Check again") { model.send("tools", "") }
    case "Library":
      Card(title: "Library folder") {
        Row {
          Text(state.root).textSelection(.enabled).lineLimit(3).truncationMode(.middle)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        Row {
          Button("Show in Finder") { model.send("reveal", "") }
          Spacer()
          Button("Switch folder…") { model.send("choose", "") }
        }
      } footer: {
        if !state.folderError.isEmpty { Text(state.folderError).foregroundStyle(Studio.danger) }
        Text("Switching leaves projects and saved styles in their current folder.")
      }
    default:
      HStack {
        Text("Select a shortcut, then press new keys.")
          .font(Studio.font(13)).foregroundStyle(Studio.muted)
        Spacer()
        Button("Reset all") { model.reset("all") }
          .disabled(!state.shortcuts.contains(where: \.modified))
      }
      shortcuts("Workspace", playback: false)
      shortcuts("Playback", playback: true)
      Card(title: "Other controls") {
        Fact(name: "Settings", value: "⌘,")
        Fact(name: "Recent tabs", value: "⌃Tab")
        Fact(name: "Reverse tab order", value: "⌃⇧Tab")
        Fact(name: "Line break", value: "⇧Return")
        Fact(name: "Select a range", value: "⇧Drag")
      }
    }
  }
  private func move(_ direction: MoveCommandDirection) {
    guard let at = pages.firstIndex(of: model.page) else { return }
    let next = direction == .up ? at - 1 : direction == .down ? at + 1 : at
    if pages.indices.contains(next) { model.visit(pages[next]) }
  }
  private func step(_ name: String, _ image: String, _ delta: Int, _ enabled: Bool) -> some View {
    Button {
      model.step(delta)
    } label: {
      Image(nsImage: icon(image, size: 18)).foregroundStyle(Studio.ink)
        .frame(width: 30, height: 30).contentShape(Rectangle())
    }
    .buttonStyle(.plain).disabled(!enabled).opacity(enabled ? 1 : 0.35)
    .accessibilityLabel(name).help(name)
  }
  var body: some View {
    HStack(spacing: 0) {
      VStack(spacing: 4) {
        ForEach(pages, id: \.self) { page in
          RailButton(page: page, current: page == model.page) { model.visit(page) }
        }
        Spacer()
      }
      .onMoveCommand(perform: move)
      .padding(7).frame(maxHeight: .infinity)
      .background(Studio.glass, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(Studio.rim, lineWidth: 1)
      }
      .padding(.top, Studio.bar).padding([.horizontal, .bottom], 10)
      .frame(width: Studio.railWidth)
      .accessibilityElement(children: .contain).accessibilityLabel("Settings pages")
      VStack(spacing: 0) {
        HStack(spacing: 2) {
          step("Back", "back", -1, model.index > 0)
          step("Forward", "forward", 1, model.index + 1 < model.history.count)
          Spacer()
        }
        .padding(.horizontal, 12).frame(height: Studio.bar)
        ScrollView {
          VStack(alignment: .leading, spacing: 26) {
            Text(model.page).font(Studio.font(27, 750)).tracking(-0.6)
              .foregroundStyle(Studio.ink).accessibilityAddTraits(.isHeader)
            details
          }
          .frame(maxWidth: 620, alignment: .leading)
          .padding(.horizontal, 32).padding(.vertical, 28)
          .frame(maxWidth: .infinity)
        }
        .id(model.page)
        .onAppear { if model.page == "Storage" { model.send("storage.refresh", "") } }
      }
      .frame(minWidth: 520, minHeight: 490)
    }
    .background { Glow(page: model.page) }
    .buttonStyle(StudioButton()).tint(Studio.cobalt)
    .ignoresSafeArea()
  }
}

private final class Panel: NSWindow, NSWindowDelegate {
  static var current: Panel?
  let model: SettingsModel
  private var monitor: Any?
  private var releaseCallback: (() -> Void)?
  init(_ model: SettingsModel, release: @escaping () -> Void) {
    self.model = model
    self.releaseCallback = release
    super.init(
      contentRect: NSRect(x: 0, y: 0, width: 778, height: 600),
      styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered,
      defer: false)
    delegate = self
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
      guard let self, event.window === self, model.handle(event) else { return event }
      return nil
    }
    isReleasedWhenClosed = false
    title = "Settings"
    collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
    // The rail runs to the top of the window, under its buttons.
    titlebarAppearsTransparent = true
    titleVisibility = .hidden
    isMovableByWindowBackground = true
    contentViewController = NSHostingController(rootView: SettingsContent(model: model))
    setContentSize(NSSize(width: 778, height: 600))
  }
  func present(from owner: NSWindow?, testing: Bool) {
    // Bring the existing settings page to the workspace's display and Space.
    // Ordinary preference updates must never raise or reposition this window.
    if !testing && isMiniaturized { deminiaturize(nil) }
    if let screen = owner?.screen ?? NSScreen.main {
      let bounds = screen.visibleFrame
      if !isVisible || !isOnActiveSpace || !bounds.contains(frame) {
        let source = owner?.frame ?? bounds
        let width = min(frame.width, bounds.width)
        let height = min(frame.height, bounds.height)
        let x = min(max(source.midX - width / 2, bounds.minX), bounds.maxX - width)
        let y = min(max(source.midY - height / 2, bounds.minY), bounds.maxY - height)
        setFrame(NSRect(x: x, y: y, width: width, height: height), display: false)
      }
    }
    guard !testing else { return }
    if !NSApp.isActive {
      if #available(macOS 14.0, *) {
        NSApp.activate()
      } else {
        NSApp.activate(ignoringOtherApps: true)
      }
    }
    makeKeyAndOrderFront(nil)
  }
  func windowDidResignKey(_ notification: Notification) { model.record() }
  override func performKeyEquivalent(with event: NSEvent) -> Bool {
    if model.handle(event) { return true }
    if event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command {
      switch event.charactersIgnoringModifiers {
      case "w":
        close()
        return true
      case "[":
        model.step(-1)
        return true
      case "]":
        model.step(1)
        return true
      default: break
      }
    }
    return super.performKeyEquivalent(with: event)
  }
  override func cancelOperation(_ sender: Any?) { close() }
  func windowWillClose(_ notification: Notification) {
    if let monitor { NSEvent.removeMonitor(monitor) }
    Panel.current = nil
    releaseCallback?()
    releaseCallback = nil
  }
}

func capture(_ view: NSView, _ name: String) {
  guard let path = ProcessInfo.processInfo.environment["CHOP_SHOTS"] else { return }
  view.layoutSubtreeIfNeeded()
  let rect = view.bounds
  guard let bitmap = view.bitmapImageRepForCachingDisplay(in: rect) else { return }
  view.cacheDisplay(in: rect, to: bitmap)
  try? bitmap.representation(using: .png, properties: [:])?.write(
    to: URL(fileURLWithPath: path).appendingPathComponent(name + ".png"))
}

@_cdecl("preferences")
public func preferences(
  _ view: UnsafeRawPointer, _ json: UnsafePointer<CChar>, _ context: UnsafeMutableRawPointer,
  _ callback: @escaping @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>?) -> Void
) {
  var retained = false
  defer { if !retained { callback(context, nil) } }
  func send(_ key: String, _ value: String) {
    if let data = try? JSONEncoder().encode([key, value]) {
      String(decoding: data, as: UTF8.self).withCString { callback(context, $0) }
    }
  }
  guard Thread.isMainThread,
    let request = try? JSONDecoder().decode(Request.self, from: Data(String(cString: json).utf8))
  else {
    send("report", "null")
    return
  }
  if request.action == "test", request.testing {
    guard let panel = Panel.current else {
      send("report", "null")
      return
    }
    let model = panel.model
    let args = request.test
    switch args.first {
    case "select":
      // A real click in the middle of the page's button in the rail. Only a
      // window on the screen takes clicks, so show it unseen for a moment.
      if let index = pages.firstIndex(of: args.last ?? "") {
        panel.alphaValue = 0
        panel.orderBack(nil)
        panel.displayIfNeeded()
        let down = Studio.bar + 6 + CGFloat(index) * 60 + 28
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
          if let event = NSEvent.mouseEvent(
            with: type, location: NSPoint(x: Studio.railWidth / 2, y: panel.frame.height - down),
            modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
            windowNumber: panel.windowNumber, context: nil, eventNumber: 0, clickCount: 1,
            pressure: 1)
          {
            panel.sendEvent(event)
          }
        }
        panel.orderOut(nil)
        panel.alphaValue = 1
      }
    case "record": model.record(args.last)
    case "reset": model.reset(args.last ?? "all")
    case "shortcut":
      if let key = args.last,
        let event = NSEvent.keyEvent(
          with: .keyDown, location: .zero, modifierFlags: args.count == 3 ? [] : .command,
          timestamp: 0,
          windowNumber: panel.windowNumber, context: nil, characters: key,
          charactersIgnoringModifiers: key, isARepeat: false,
          keyCode: ShortcutKeys.names.first(where: { $0.value.uppercased() == key.uppercased() })?
            .key ?? 53)
      {
        _ = panel.performKeyEquivalent(with: event)
      }

    case "displace":
      let left = NSScreen.screens.map { $0.frame.minX }.min() ?? 0
      panel.setFrameOrigin(NSPoint(x: left - panel.frame.width - 1, y: 0))
    case "visit": model.visit(args.last)
    case "close": panel.cancelOperation(nil)
    case "set" where args.count == 3: model.send(args[1], args[2])
    case "capture":
      if let v = panel.contentView?.superview {
        let name = "settings-" + model.page + "-" + model.state.theme
        capture(v, name)
      }
    default: break
    }
    let data = try! JSONEncoder().encode(model.state)
    let report: [String: Any] = [
      "recording": model.recording ?? "", "warning": model.warning,
      "page": model.page, "visible": panel.isVisible,
      "onScreen": NSScreen.screens.contains { $0.visibleFrame.contains(panel.frame) },
      "font": Studio.loaded,
      "state": try! JSONSerialization.jsonObject(with: data),
    ]
    send(
      "report", String(decoding: try! JSONSerialization.data(withJSONObject: report), as: UTF8.self)
    )
    return
  }
  if request.action == "close" {
    Panel.current?.close()
    return
  }
  if request.action == "show", Panel.current == nil {
    retained = true
    var open = true
    let model = SettingsModel(request.state) { key, value in if open { send(key, value) } }
    Panel.current = Panel(model) {
      open = false
      callback(context, nil)
    }
  }
  ShortcutKeys.workspace = Set(request.state.shortcuts.filter { !$0.playback }.map(\.keys))
  for item in request.state.shortcuts where !item.modified {
    if item.id == "sidebar" { ShortcutKeys.workspace.insert("⌘\\") }
    if item.id == "preview" { ShortcutKeys.workspace.insert("⇧⌘\\") }
  }
  guard let panel = Panel.current else { return }
  panel.appearance =
    request.state.theme == "system"
    ? nil : NSAppearance(named: request.state.theme == "dark" ? .darkAqua : .aqua)
  panel.model.state = request.state
  if request.action == "show" {
    let host = Unmanaged<NSView>.fromOpaque(view).takeUnretainedValue()
    panel.present(from: host.window, testing: request.testing)
  }
}
