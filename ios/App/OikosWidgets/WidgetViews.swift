import AppIntents
import SwiftUI
import WidgetKit

/// Eigene Größen statt WidgetFamily, damit sich die Ansichten auch außerhalb eines Widgets zeichnen lassen
enum WidgetSize { case small, medium, large, rectangle, circle, inline }

struct WidgetLook {
    var colors: [Color]
    var text = Color.white
    var sub: Color
    var accent: Color
    var tile = Color.white.opacity(0.12)

    static func of(_ name: String) -> WidgetLook {
        switch name {
        case "light":
            return WidgetLook(colors: [.white, Color(hex: 0xEEF4F9)], text: Color(hex: 0x1C1C1E), sub: Color(hex: 0x5F6470), accent: Color(hex: 0x0A6C94), tile: Color(hex: 0xDDE8F1))
        case "dawn":
            return WidgetLook(colors: [Color(hex: 0x2A2558), Color(hex: 0x87496A), Color(hex: 0xDE8B62)], sub: Color(hex: 0xF6DFD3), accent: Color(hex: 0xFFE1A6))
        default:
            return WidgetLook(colors: [Color(hex: 0x16305F), Color(hex: 0x04122E)], sub: Color(hex: 0xAEBCD8), accent: Color(hex: 0x7FD5FF))
        }
    }

    var background: LinearGradient { LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing) }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

let flameColor = Color(hex: 0xFFA047)

func widgetLink(_ path: String) -> URL {
    var c = URLComponents()
    c.scheme = "oikoswidget"
    c.host = "open"
    c.queryItems = [URLQueryItem(name: "path", value: path)]
    return c.url ?? URL(string: "oikoswidget://open")!
}

/// Symbol in Schriftgröße
struct WidgetIcon: View {
    let name: String
    let size: CGFloat
    var weight = Font.Weight.semibold

    static func image(_ name: String) -> Image {
        guard name == "pray" else { return Image(systemName: name) }
        #if os(macOS) // Vorschaubilder ohne App-Paket, siehe Snapshots.swift
        let i = NSImage(contentsOfFile: "OikosWidgets/Assets.xcassets/pray.imageset/pray.svg") ?? NSImage()
        i.isTemplate = true
        return Image(nsImage: i)
        #else
        return Image("pray")
        #endif
    }

    var body: some View {
        Group {
            if name == "pray" {
                Self.image(name).resizable().scaledToFit().frame(width: size * 1.3, height: size * 1.3)
            } else {
                Self.image(name).font(.system(size: size, weight: weight))
            }
        }
        .accessibilityHidden(true)
    }
}

struct WidgetContentView: View {
    let kind: WidgetKind
    let content: WidgetContent
    let settings: WidgetSettings
    let size: WidgetSize
    let de: Bool

    private var look: WidgetLook { WidgetLook.of(settings.look) }
    private var serif: Bool { kind == .creeds || kind == .verse }
    /// Anliegen und Namen: verdeckt, wenn die Person das für den Sperrbildschirm so eingestellt hat
    private var isPrivate: Bool { kind == .prayers || kind == .people || kind == .next }

    var body: some View {
        switch size {
        case .rectangle: rectangle
        case .circle: circle
        case .inline: inline
        default:
            if kind == .quick { quick } else if let s = content.streak { streak(s) } else { item }
        }
    }

    // ── Homescreen ──

    private var item: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 5) {
                WidgetIcon(name: kind.icon, size: 12)
                Text(content.label).font(.system(size: 12, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 0)
                if content.canNext {
                    Button(intent: NextWidgetItem(kind: kind.rawValue, source: settings.source)) {
                        Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(look.sub)
                            .frame(width: 32, height: 28).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.trailing, -11)
                    .padding(.leading, -5)
                    .padding(.vertical, -6)
                    .accessibilityLabel(de ? "Nächster Eintrag" : "Next entry")
                }
            }
            .foregroundStyle(look.accent)
            .widgetAccentable()

            Text(content.title)
                .font(.system(size: size == .large ? 26 : size == .medium ? 20 : 17, weight: serif ? .medium : .semibold, design: serif ? .serif : .default))
                .minimumScaleFactor(0.55)
                .foregroundStyle(look.text)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: serif || size == .large ? .leading : .bottomLeading)
                .padding(.vertical, 4)
                .privacySensitive(isPrivate)

            if let body = content.body, size != .small || kind == .next || kind == .people {
                Text(body).font(.system(size: 13, weight: kind == .next ? .semibold : .regular)).lineLimit(size == .large ? 5 : 2)
                    .foregroundStyle(kind == .next ? look.accent : look.sub).padding(.bottom, 4)
                    .privacySensitive(isPrivate)
            }
            if let footer = content.footer, !footer.isEmpty {
                Text(footer).font(.system(size: 12, weight: .semibold)).lineLimit(1).foregroundStyle(look.sub)
                    .privacySensitive(isPrivate)
            }
        }
    }

    private func streak(_ s: WidgetContent.Streak) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "flame.fill").font(.system(size: 34)).foregroundStyle(s.today ? flameColor : look.sub).widgetAccentable().accessibilityHidden(true)
                VStack(alignment: .leading, spacing: -2) {
                    Text("\(s.days)").font(.system(size: 34, weight: .bold, design: .rounded)).foregroundStyle(look.text).minimumScaleFactor(0.6)
                    Text(de ? (s.days == 1 ? "Tag in Folge" : "Tage in Folge") : (s.days == 1 ? "day in a row" : "days in a row"))
                        .font(.system(size: 12, weight: .medium)).foregroundStyle(look.sub).minimumScaleFactor(0.8)
                }
                .lineLimit(1)
            }
            .frame(maxHeight: .infinity)
            Text(content.body ?? "").font(.system(size: 12, weight: .semibold)).foregroundStyle(look.accent).lineLimit(s.today ? 1 : 2).minimumScaleFactor(0.8)
            HStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { i in
                    let on = s.week[i]
                    Text((de ? ["M", "D", "M", "D", "F", "S", "S"] : ["M", "T", "W", "T", "F", "S", "S"])[i])
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(on ? Color(hex: 0x3A2300) : look.sub)
                        .frame(width: 17, height: 17)
                        .background(Circle().fill(on ? Color(hex: 0xFFB454) : look.tile))
                        .overlay(Circle().strokeBorder(flameColor, lineWidth: i == s.weekday && !on ? 1.5 : 0))
                        .frame(maxWidth: .infinity)
                }
            }
            .accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var quick: some View {
        let tiles: [(String, String, String)] = [
            ("pray", de ? "Beten" : "Pray", "/prayers"),
            ("dot.radiowaves.left.and.right", "Live", "/live"),
            ("book.fill", de ? "Bibel" : "Bible", "/bible"),
            ("quote.opening", de ? "Bekennen" : "Confess", "/profile?tab=creeds"),
        ]
        return HStack(spacing: 8) {
            ForEach(tiles, id: \.2) { icon, text, path in
                #if os(macOS) // Links lassen sich dort nicht als Bild zeichnen
                quickTile(icon, text)
                #else
                Link(destination: widgetLink(path)) { quickTile(icon, text) }
                #endif
            }
        }
    }

    private func quickTile(_ icon: String, _ text: String) -> some View {
        VStack(spacing: 8) {
            WidgetIcon(name: icon, size: 22).foregroundStyle(look.accent).frame(height: 28).widgetAccentable()
            Text(text).font(.system(size: 12, weight: .semibold)).foregroundStyle(look.text).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(look.tile))
    }

    // ── Sperrbildschirm (Farben bestimmt das System) ──

    private var rectangle: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                WidgetIcon(name: kind.icon, size: 11)
                Text(kind == .prayers ? content.footer ?? content.label : kind == .verse ? content.footer ?? content.label : content.label)
                    .font(.system(size: 12, weight: .semibold)).lineLimit(1).privacySensitive(isPrivate)
            }
            .widgetAccentable()
            Text(content.title).font(.system(size: 14, weight: .medium, design: serif ? .serif : .default))
                .minimumScaleFactor(0.75).lineLimit(kind == .next || kind == .people || kind == .streak ? 1 : 3).privacySensitive(isPrivate)
            if let body = content.body, kind == .next || kind == .people || kind == .streak {
                Text(body).font(.system(size: 12)).lineLimit(2).minimumScaleFactor(0.8).opacity(0.8).privacySensitive(isPrivate)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var circle: some View {
        VStack(spacing: 0) {
            WidgetIcon(name: kind.icon, size: kind == .streak ? 15 : 24).widgetAccentable()
            if let s = content.streak { Text("\(s.days)").font(.system(size: 20, weight: .bold, design: .rounded)).minimumScaleFactor(0.6).lineLimit(1) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(kind == .streak ? "\(content.label): \(content.title)" : (de ? "Beten" : "Pray"))
    }

    private var inline: some View {
        Label {
            Text(kind == .next ? [content.body, content.title].compactMap { $0 }.joined(separator: " · ") : content.title)
        } icon: { WidgetIcon.image(kind.icon) }
        .privacySensitive(isPrivate)
    }
}
