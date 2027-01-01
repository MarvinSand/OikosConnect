import Foundation

/// Holt die Daten und merkt sich den letzten Stand (nur im Speicher der Erweiterung).
enum WidgetLoader {
    private struct Cached: Codable {
        var at: Date
        var uid: String
        var lang: String
        var data: WidgetData
    }

    private static let store = UserDefaults.standard

    static func offset(_ kind: WidgetKind, _ source: String) -> Int { store.integer(forKey: "offset:\(kind.rawValue):\(source)") }

    static func next(_ kind: String, _ source: String) {
        let key = "offset:\(kind):\(source)"
        store.set(store.integer(forKey: key) + 1, forKey: key)
    }

    /// session nil = abgemeldet: dann auch den gemerkten Stand löschen
    static func load(_ kind: WidgetKind, _ source: String, session: WidgetSession?, now: Date) async -> WidgetData? {
        guard let session, session.ready else {
            for key in store.dictionaryRepresentation().keys where key.hasPrefix("data:") { store.removeObject(forKey: key) }
            return nil
        }
        let key = "data:\(kind.rawValue):\(source)"
        var cached = store.data(forKey: key).flatMap { try? JSONDecoder().decode(Cached.self, from: $0) }
        if let c = cached, c.uid != session.uid || c.lang != session.lang { cached = nil }
        if let c = cached, c.at > session.changed, c.at <= now, now.timeIntervalSince(c.at) < Double(kind.refresh * 60 - 30) { return c.data }
        guard let fresh = await fetch(kind, source, session) else { return cached?.data }
        if let encoded = try? JSONEncoder().encode(Cached(at: now, uid: session.uid, lang: session.lang, data: fresh)) { store.set(encoded, forKey: key) }
        return fresh
    }

    private static func fetch(_ kind: WidgetKind, _ source: String, _ s: WidgetSession) async -> WidgetData? {
        guard let url = URL(string: s.url + "/rest/v1/rpc/get_widget_data") else { return nil }
        var r = URLRequest(url: url, timeoutInterval: 15)
        r.httpMethod = "POST"
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue(s.key, forHTTPHeaderField: "apikey")
        r.httpBody = try? JSONSerialization.data(withJSONObject: ["p_token": s.token, "p_kind": kind.rawValue, "p_source": source, "p_lang": s.lang])
        guard let (data, response) = try? await URLSession.shared.data(for: r), (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        if String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) == "null" {
            // Zugang abgelaufen (neues Passwort, Sperre): Die App holt beim nächsten Öffnen einen neuen
            if var current = WidgetSession.load(), current.token == s.token {
                current.invalid = true
                current.save()
            }
            return nil
        }
        return try? JSONDecoder().decode(WidgetData.self, from: data)
    }
}
