import AppIntents

/// Pfeil auf dem Widget: nächster Eintrag, ohne die App zu öffnen
struct NextWidgetItem: AppIntent {
    static var title: LocalizedStringResource = "Nächster Eintrag"
    static var isDiscoverable = false

    @Parameter(title: "Art") var kind: String
    @Parameter(title: "Quelle") var source: String

    init() {}
    init(kind: String, source: String) {
        self.kind = kind
        self.source = source
    }

    func perform() async throws -> some IntentResult {
        WidgetLoader.next(kind, source)
        return .result()
    }
}

enum PrayerSource: String, AppEnum {
    case all, oikos, siblings, community, mine
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Von wem"
    static var caseDisplayRepresentations: [PrayerSource: DisplayRepresentation] = [
        .all: "Alle", .oikos: "Meine Oikos Map", .siblings: "Geschwister", .community: "Meine Communities", .mine: "Meine eigenen",
    ]
}

enum CreedSource: String, AppEnum {
    case all, mine, official
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Bekenntnisse"
    static var caseDisplayRepresentations: [CreedSource: DisplayRepresentation] = [
        .all: "Eigene und offizielle", .mine: "Nur meine", .official: "Nur das offizielle",
    ]
}

enum WidgetInterval: String, AppEnum {
    case m15, m30, h1, h3, h6, h12, day
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Abstand"
    static var caseDisplayRepresentations: [WidgetInterval: DisplayRepresentation] = [
        .m15: "Alle 15 Minuten", .m30: "Alle 30 Minuten", .h1: "Jede Stunde", .h3: "Alle 3 Stunden",
        .h6: "Alle 6 Stunden", .h12: "Alle 12 Stunden", .day: "Einmal am Tag",
    ]
    var minutes: Int {
        switch self {
        case .m15: return 15
        case .m30: return 30
        case .h1: return 60
        case .h3: return 180
        case .h6: return 360
        case .h12: return 720
        case .day: return 1440
        }
    }
}

enum WidgetLookOption: String, AppEnum {
    case night, dawn, light
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Aussehen"
    static var caseDisplayRepresentations: [WidgetLookOption: DisplayRepresentation] = [.night: "Nacht", .dawn: "Morgenrot", .light: "Hell"]
}

protocol OikosWidgetConfig: WidgetConfigurationIntent {
    var settings: WidgetSettings { get }
}

struct PrayersConfig: OikosWidgetConfig {
    static var title: LocalizedStringResource = "Gebetsanliegen"
    @Parameter(title: "Von wem", default: .all) var source: PrayerSource
    @Parameter(title: "Wechseln", default: .h1) var interval: WidgetInterval
    @Parameter(title: "Aussehen", default: .night) var look: WidgetLookOption
    @Parameter(title: "Namen zeigen", default: true) var names: Bool
    var settings: WidgetSettings { WidgetSettings(source: source.rawValue, minutes: interval.minutes, look: look.rawValue, names: names) }
}

struct CreedsConfig: OikosWidgetConfig {
    static var title: LocalizedStringResource = "Bekenntnis"
    @Parameter(title: "Bekenntnisse", default: .all) var source: CreedSource
    @Parameter(title: "Wechseln", default: .h1) var interval: WidgetInterval
    @Parameter(title: "Aussehen", default: .night) var look: WidgetLookOption
    var settings: WidgetSettings { WidgetSettings(source: source.rawValue, minutes: interval.minutes, look: look.rawValue) }
}

struct PeopleConfig: OikosWidgetConfig {
    static var title: LocalizedStringResource = "Heute beten für"
    @Parameter(title: "Wechseln", default: .day) var interval: WidgetInterval
    @Parameter(title: "Aussehen", default: .night) var look: WidgetLookOption
    @Parameter(title: "Namen zeigen", default: true) var names: Bool
    var settings: WidgetSettings { WidgetSettings(minutes: interval.minutes, look: look.rawValue, names: names) }
}

struct VerseConfig: OikosWidgetConfig {
    static var title: LocalizedStringResource = "Vers des Tages"
    @Parameter(title: "Wechseln", default: .day) var interval: WidgetInterval
    @Parameter(title: "Aussehen", default: .dawn) var look: WidgetLookOption
    var settings: WidgetSettings { WidgetSettings(minutes: interval.minutes, look: look.rawValue) }
}

/// Für Widgets, bei denen nur das Aussehen wählbar ist
struct LookConfig: OikosWidgetConfig {
    static var title: LocalizedStringResource = "Aussehen"
    @Parameter(title: "Aussehen", default: .night) var look: WidgetLookOption
    var settings: WidgetSettings { WidgetSettings(look: look.rawValue) }
}
