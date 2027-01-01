import AppIntents
import SwiftUI
import WidgetKit

struct OikosEntry: TimelineEntry {
    let date: Date
    let kind: WidgetKind
    let content: WidgetContent
    let settings: WidgetSettings
    let de: Bool
}

struct OikosProvider<Config: OikosWidgetConfig>: AppIntentTimelineProvider {
    let kind: WidgetKind

    private func sample(_ settings: WidgetSettings) -> OikosEntry {
        let de = (WidgetSession.load()?.lang ?? (Locale.preferredLanguages.first?.hasPrefix("en") == true ? "en" : "de")) == "de"
        let content = WidgetContent.make(kind, settings, WidgetSamples.of(kind, de: de), offset: 0, now: Date(), de: de)
        return OikosEntry(date: Date(), kind: kind, content: content, settings: settings, de: de)
    }

    func placeholder(in context: Context) -> OikosEntry { sample(WidgetSettings()) }

    func snapshot(for configuration: Config, in context: Context) async -> OikosEntry {
        if context.isPreview { return sample(configuration.settings) }
        return await timeline(for: configuration, in: context).entries.first ?? sample(configuration.settings)
    }

    func timeline(for configuration: Config, in context: Context) async -> Timeline<OikosEntry> {
        let settings = configuration.settings
        let now = Date()
        let before = WidgetSession.load()
        let data = kind == .quick ? nil : await WidgetLoader.load(kind, settings.source, session: before, now: now)
        let session = WidgetSession.load()
        let de = (session?.lang ?? "de") == "de"
        let offset = WidgetLoader.offset(kind, settings.source)

        func entry(_ date: Date) -> OikosEntry {
            let content = kind != .quick && session?.ready != true
                ? WidgetContent.signedOut(kind, everUsed: session != nil, de: de)
                : WidgetContent.make(kind, settings, data, offset: offset, now: date, de: de)
            return OikosEntry(date: date, kind: kind, content: content, settings: settings, de: de)
        }

        // Wechsel im Voraus berechnen: Das iPhone blättert dann pünktlich, ohne das Widget neu zu wecken.
        // Etwas mehr als nötig, falls iOS mit dem Nachladen wartet.
        var entries = [entry(now)]
        var at = now
        let step = kind.rotates ? settings.minutes : kind == .next ? 60 : 1440
        for _ in 0..<(step >= 1440 ? 2 : 32) {
            at = WidgetContent.nextSlot(at, step)
            entries.append(entry(at))
        }
        let minutes = kind == .quick ? 1440 : data == nil && session?.ready == true ? 15 : max(60, min(kind.refresh, 1440))
        return Timeline(entries: entries, policy: .after(now.addingTimeInterval(Double(minutes * 60))))
    }
}

struct OikosEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: OikosEntry

    private var size: WidgetSize {
        switch family {
        case .systemSmall: return .small
        case .systemMedium: return .medium
        case .accessoryRectangular: return .rectangle
        case .accessoryCircular: return .circle
        case .accessoryInline: return .inline
        default: return .large
        }
    }

    var body: some View {
        WidgetContentView(kind: entry.kind, content: entry.content, settings: entry.settings, size: size, de: entry.de)
            .widgetURL(widgetLink(entry.kind == .quick ? "/prayers" : entry.content.url))
            .containerBackground(for: .widget) {
                if size == .circle { AccessoryWidgetBackground() } else { WidgetLook.of(entry.settings.look).background }
            }
    }
}

private func make<Config: OikosWidgetConfig>(_ kind: WidgetKind, _ config: Config.Type) -> AppIntentConfiguration<Config, OikosEntryView> {
    AppIntentConfiguration(kind: "app.oikos.mobile.\(kind.rawValue)", intent: config, provider: OikosProvider<Config>(kind: kind)) { OikosEntryView(entry: $0) }
}

struct PrayersWidget: Widget {
    var body: some WidgetConfiguration {
        make(.prayers, PrayersConfig.self)
            .configurationDisplayName("Gebetsanliegen")
            .description("Anliegen von allen, deiner Oikos Map, Geschwistern oder Communities. Abstand frei wählbar.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    }
}

struct CreedsWidget: Widget {
    var body: some WidgetConfiguration {
        make(.creeds, CreedsConfig.self)
            .configurationDisplayName("Bekenntnis")
            .description("Immer ein neuer Satz aus deinen oder den offiziellen Bekenntnissen, zum Beispiel jede Stunde.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
    }
}

struct StreakWidget: Widget {
    var body: some WidgetConfiguration {
        make(.streak, LookConfig.self)
            .configurationDisplayName("Gebetsserie")
            .description("Deine Tage in Folge und die Woche auf einen Blick.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

struct PeopleWidget: Widget {
    var body: some WidgetConfiguration {
        make(.people, PeopleConfig.self)
            .configurationDisplayName("Heute beten für")
            .description("Jeden Tag ein Mensch von deiner Oikos Map.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

struct VerseWidget: Widget {
    var body: some WidgetConfiguration {
        make(.verse, VerseConfig.self)
            .configurationDisplayName("Vers des Tages")
            .description("Ein Wort für den Tag. Tippen öffnet die Bibel.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular])
    }
}

struct QuestionWidget: Widget {
    var body: some WidgetConfiguration {
        make(.question, LookConfig.self)
            .configurationDisplayName("Frage des Tages")
            .description("Die Frage, über die heute alle sprechen.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct NextWidget: Widget {
    var body: some WidgetConfiguration {
        make(.next, LookConfig.self)
            .configurationDisplayName("Als Nächstes")
            .description("Dein nächstes Bibelstudium oder Event.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

struct QuickWidget: Widget {
    var body: some WidgetConfiguration {
        make(.quick, LookConfig.self)
            .configurationDisplayName("Schnellzugriff")
            .description("Beten, Live-Gebet, Bibel und Bekennen mit einem Tipp.")
            .supportedFamilies([.systemMedium, .accessoryCircular])
    }
}

@main
struct OikosWidgetsBundle: WidgetBundle {
    var body: some Widget {
        PrayersWidget()
        CreedsWidget()
        StreakWidget()
        PeopleWidget()
        VerseWidget()
        QuestionWidget()
        NextWidget()
        QuickWidget()
    }
}
