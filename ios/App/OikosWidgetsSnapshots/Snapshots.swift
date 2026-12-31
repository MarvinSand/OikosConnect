// Zeichnet alle Widgets mit Beispielen auf dem Mac (nur für die Prüfung in GitHub Actions, gehört zu keinem Target):
// Aufruf siehe .github/workflows/native-check.yml
import AppKit
import SwiftUI

@MainActor
func save(_ view: some View, _ name: String) {
    let r = ImageRenderer(content: view)
    r.scale = 2
    guard let cg = r.cgImage, let png = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else { fatalError(name) }
    try! png.write(to: URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(name + ".png"))
}

@MainActor
func tile(_ kind: WidgetKind, _ size: WidgetSize, _ look: String, empty: Bool = false) -> some View {
    let dims: [WidgetSize: CGSize] = [.small: .init(width: 158, height: 158), .medium: .init(width: 338, height: 158), .large: .init(width: 338, height: 354), .rectangle: .init(width: 160, height: 68), .circle: .init(width: 68, height: 68), .inline: .init(width: 230, height: 24)]
    let d = dims[size]!
    let lock = [.rectangle, .circle, .inline].contains(size)
    let settings = WidgetSettings(minutes: 60, look: look)
    var content = WidgetContent.make(kind, settings, empty ? nil : WidgetSamples.of(kind, de: true), offset: 0, now: Date(), de: true)
    content.canNext = kind.rotates && !lock && !empty
    return WidgetContentView(kind: kind, content: content, settings: settings, size: size, de: true)
        .padding(lock ? 0 : 16)
        .frame(width: d.width, height: d.height)
        .foregroundStyle(.white)
        .background { if lock { Color.black.opacity(size == .circle ? 0.25 : 0) } else { WidgetLook.of(look).background } }
        .clipShape(RoundedRectangle(cornerRadius: size == .circle ? 34 : lock ? 0 : 24, style: .continuous))
}

@main
struct Snapshots {
    @MainActor static func main() {
        let kinds: [WidgetKind] = [.prayers, .creeds, .streak, .people, .verse, .question, .next, .quick]
        let look = { (k: WidgetKind) in k == .verse ? "dawn" : "night" }
        save(VStack(alignment: .leading, spacing: 14) {
            ForEach(kinds, id: \.self) { k in
                HStack(spacing: 14) {
                    if k != .quick { tile(k, .small, "light"); tile(k, .small, look(k)) }
                    tile(k, .medium, look(k))
                    VStack(alignment: .leading, spacing: 10) {
                        if k != .quick { tile(k, .rectangle, "night") }
                        HStack { tile(k, .circle, "night"); if k != .quick { tile(k, .inline, "night") } }
                    }
                }
            }
            HStack(spacing: 14) { tile(.prayers, .large, "night"); tile(.creeds, .large, "dawn"); tile(.prayers, .small, "night", empty: true) }
        }
        .padding(20).background(Color(hex: 0x6E7F92)), "sheet")
        for k in kinds { save(tile(k, k == .streak ? .small : .medium, look(k)), k.rawValue) }
    }
}
