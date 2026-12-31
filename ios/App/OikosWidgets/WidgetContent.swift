import Foundation

/// Alle Widget-Arten. Der Rohwert ist zugleich `p_kind` in `get_widget_data`.
/// Regeln und Texte gleich halten mit Android: WidgetKind.java / WidgetRenderer.java.
enum WidgetKind: String {
    case prayers, creeds, streak, people, verse, question, next, quick

    /// Name eines SF-Symbols, „pray“ = eigenes Bild in Assets.xcassets (Apple hat keine betenden Hände)
    var icon: String {
        switch self {
        case .prayers: return "pray"
        case .creeds: return "quote.opening"
        case .streak: return "flame.fill"
        case .people: return "heart.fill"
        case .verse: return "book.fill"
        case .question: return "questionmark.bubble.fill"
        case .next: return "calendar"
        case .quick: return "pray"
        }
    }

    func label(_ de: Bool) -> String {
        switch self {
        case .prayers: return de ? "Gebetsanliegen" : "Prayer requests"
        case .creeds: return de ? "Bekenntnis" : "Creed"
        case .streak: return de ? "Gebetsserie" : "Prayer streak"
        case .people: return de ? "Heute beten für" : "Pray today for"
        case .verse: return de ? "Vers des Tages" : "Verse of the day"
        case .question: return de ? "Frage des Tages" : "Question of the day"
        case .next: return de ? "Als Nächstes" : "Up next"
        case .quick: return "Oikos"
        }
    }

    /// Blättert durch mehrere Einträge (Abstand einstellbar)
    var rotates: Bool { [.prayers, .creeds, .people, .verse].contains(self) }

    /// Ab wann neue Daten geholt werden (Minuten), 0 = braucht keine
    var refresh: Int {
        switch self {
        case .quick: return 0
        case .streak, .prayers, .question, .next: return 60
        case .people: return 360
        case .creeds: return 720
        case .verse: return 1440
        }
    }
}

struct WidgetSettings: Hashable {
    var source = "all"
    var minutes = 1440
    var look = "night"
    var names = true
}

struct WidgetItem: Codable {
    var title: String?
    var name: String?
    var body: String?
    var url: String?
    var at: String?
    var count: Int?
    var mine: Bool?
}

struct WidgetStreak: Codable {
    var current: Int?
    var prayed_today: Bool?
    var week: [Bool]?
}

struct WidgetData: Codable {
    var today: String?
    var items: [WidgetItem]?
    var empty: WidgetItem?
    var streak: WidgetStreak?
}

/// Was auf dem Widget steht
struct WidgetContent {
    var label = ""
    var title = ""
    var body: String?
    var footer: String?
    var url = "/"
    var canNext = false
    var streak: Streak?

    struct Streak {
        var days = 0
        var today = false
        var week = [Bool](repeating: false, count: 7)
        var weekday = 0
    }

    static func slot(_ date: Date, _ minutes: Int) -> Int {
        let local = date.timeIntervalSince1970 + Double(TimeZone.current.secondsFromGMT(for: date))
        return Int((local / Double(minutes * 60)).rounded(.down))
    }

    /// Beginn des nächsten Abschnitts
    static func nextSlot(_ date: Date, _ minutes: Int) -> Date {
        let offset = Double(TimeZone.current.secondsFromGMT(for: date))
        return Date(timeIntervalSince1970: Double((slot(date, minutes) + 1) * minutes * 60) - offset)
    }

    static func signedOut(_ kind: WidgetKind, everUsed: Bool, de: Bool) -> WidgetContent {
        var x = WidgetContent(label: kind.label(de))
        x.title = everUsed
            ? (de ? "Öffne Oikos Connect einmal, dann geht es hier weiter" : "Open Oikos Connect once to continue here")
            : (de ? "Öffne Oikos Connect und melde dich an" : "Open Oikos Connect and sign in")
        return x
    }

    static func make(_ kind: WidgetKind, _ cfg: WidgetSettings, _ data: WidgetData?, offset: Int, now: Date, de: Bool) -> WidgetContent {
        var x = WidgetContent(label: kind.label(de))
        if kind == .quick { return x }
        guard let data else {
            x.title = de ? "Gerade keine Verbindung" : "No connection right now"
            return x
        }
        if kind == .streak {
            let s = streak(data, now)
            x.url = "/prayer/me"
            x.streak = s
            x.title = "\(s.days) " + (de ? (s.days == 1 ? "Tag" : "Tage") : (s.days == 1 ? "day" : "days"))
            x.body = s.today ? (de ? "Heute schon gebetet 🙌" : "You prayed today 🙌")
                : s.days > 0 ? (de ? "Bete heute, damit sie weitergeht" : "Pray today to keep it going")
                : (de ? "Starte heute mit einem Gebet" : "Start today with a prayer")
            return x
        }
        let items = data.items ?? []
        guard !items.isEmpty else {
            x.title = data.empty?.title ?? ""
            x.url = data.empty?.url ?? "/"
            return x
        }
        var index = 0
        if kind.rotates {
            index = (slot(now, cfg.minutes) + offset) % items.count
            if index < 0 { index += items.count }
        }
        if kind == .next {
            // Termine, die seit mehr als einer Stunde laufen, überspringen
            while index < items.count - 1, let at = time(items[index].at), at < now.addingTimeInterval(-3600) { index += 1 }
        }
        let it = items[index]
        x.canNext = kind.rotates && items.count > 1
        x.url = it.url ?? "/"
        x.title = it.title ?? ""
        switch kind {
        case .prayers:
            x.body = it.body
            x.footer = cfg.names ? (it.name ?? (de ? "Dein Anliegen" : "Your request")) : nil
        case .creeds:
            if let name = it.name { x.label = name }
            x.footer = it.body
        case .next:
            x.body = time(it.at).map { when($0, now, de) }
            x.footer = [it.name, it.body].compactMap { $0 }.joined(separator: " · ")
        case .question:
            let n = it.count ?? 0
            let call = it.mine == true ? (de ? "Du hast geantwortet" : "You answered") : (de ? "Jetzt antworten" : "Answer now")
            let answers = de ? (n == 1 ? "Antwort" : "Antworten") : (n == 1 ? "answer" : "answers")
            x.footer = n == 0 ? call : "\(call) · \(n) \(answers)"
            if let emoji = it.name { x.title = emoji + "  " + x.title }
        case .people:
            x.body = it.body
            if !cfg.names {
                x.title = x.title.split(separator: " ").prefix(3).compactMap { $0.first.map { "\($0)." } }.joined(separator: " ")
                x.body = de ? "Nimm dir eine Minute zum Beten." : "Take a minute to pray."
            }
        default:
            x.footer = it.body
        }
        return x
    }

    /// Am nächsten Tag stimmt „heute gebetet“ nicht mehr, auch wenn noch keine neuen Daten da sind
    private static func streak(_ data: WidgetData, _ now: Date) -> Streak {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        let fresh = data.today == nil || data.today == f.string(from: now)
        let weekday = (Calendar(identifier: .gregorian).component(.weekday, from: now) + 5) % 7
        var s = Streak(days: data.streak?.current ?? 0, today: fresh && data.streak?.prayed_today == true, weekday: weekday)
        if let week = data.streak?.week, week.count == 7, fresh || weekday != 0 { s.week = week }
        if s.today { s.week[weekday] = true }
        return s
    }

    /// Postgres liefert 2027-01-05T18:00:00+00:00, teils mit Sekundenbruchteilen
    static func time(_ iso: String?) -> Date? {
        guard let iso else { return nil }
        return ISO8601DateFormatter().date(from: iso.replacingOccurrences(of: "\\.\\d+", with: "", options: .regularExpression))
    }

    private static func when(_ at: Date, _ now: Date, _ de: Bool) -> String {
        if at <= now { return de ? "Läuft gerade" : "Happening now" }
        let f = DateFormatter()
        f.locale = Locale(identifier: de ? "de_DE" : "en_US")
        f.dateFormat = de ? "HH:mm" : "h:mm a"
        let hm = f.string(from: at)
        switch slot(at, 1440) - slot(now, 1440) {
        case 0: return (de ? "Heute, " : "Today, ") + hm
        case 1: return (de ? "Morgen, " : "Tomorrow, ") + hm
        default:
            f.dateFormat = de ? "EE d. MMM" : "EE, MMM d"
            return f.string(from: at) + ", " + hm
        }
    }
}

/// Beispiele für die Widget-Auswahl und die Vorschaubilder
enum WidgetSamples {
    static func of(_ kind: WidgetKind, de: Bool) -> WidgetData {
        func one(_ title: String, name: String? = nil, body: String? = nil, at: String? = nil, count: Int? = nil) -> WidgetData {
            WidgetData(items: [WidgetItem(title: title, name: name, body: body, at: at, count: count)])
        }
        switch kind {
        case .prayers:
            return de ? one("Bitte betet für meine Prüfung am Freitag", name: "Anna", body: "Ich bin nervös und wünsche mir Frieden und einen klaren Kopf.")
                : one("Please pray for my exam on Friday", name: "Anna", body: "I am nervous and long for peace and a clear mind.")
        case .creeds:
            return de ? one("Jesus Christus ist mein König, dem ich mich in jedem Lebensbereich unterordne.", name: "Jesus Christus ist mein Herr", body: "Psalm 47,8")
                : one("Jesus Christ is my King. I submit every area of my life to him.", name: "Jesus Christ is my Lord", body: "Psalm 47:8")
        case .streak:
            return WidgetData(streak: WidgetStreak(current: 12, prayed_today: true, week: [true, true, true, false, false, false, false]))
        case .people:
            return de ? one("Jonas", body: "Dass er Jesus kennenlernt und neue Hoffnung findet.") : one("Jonas", body: "That he meets Jesus and finds new hope.")
        case .verse:
            return de ? one("Dein Wort ist meines Fußes Leuchte und ein Licht auf meinem Wege.", body: "Psalm 119,105")
                : one("Thy word is a lamp unto my feet, and a light unto my path.", body: "Psalm 119:105")
        case .question:
            return de ? one("Wofür bist du Gott heute dankbar?", name: "🙌", count: 7) : one("What are you thankful to God for today?", name: "🙌", count: 7)
        case .next:
            let at = ISO8601DateFormatter().string(from: Calendar.current.date(bySettingHour: 19, minute: 0, second: 0, of: Date().addingTimeInterval(86400)) ?? Date())
            return de ? one("Johannes lesen", name: "Bibelstudium", at: at) : one("Reading John", name: "Bible study", at: at)
        case .quick:
            return WidgetData()
        }
    }
}
