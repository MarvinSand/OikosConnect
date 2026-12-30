import Foundation
import Security

/// Zugang der Widgets (nur lesen, siehe supabase/phase161_widgets.sql). Liegt im gemeinsamen
/// Schlüsselbund von App und Widget-Erweiterung (`keychain-access-groups` in beiden Entitlements),
/// dafür ist keine App Group im Apple-Portal nötig. Diese Datei gehört zu BEIDEN Targets.
struct WidgetSession: Codable, Equatable {
    var url = ""
    var key = ""
    var token = ""
    var uid = ""
    var lang = "de"
    /// Ab diesem Zeitpunkt gelten ältere Daten als überholt (z. B. nach einem Gebet)
    var changed = Date.distantPast
    var invalid = false

    var ready: Bool { !invalid && !token.isEmpty && !url.isEmpty }

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "app.oikos.mobile.widgets",
         kSecAttrAccount as String: "session"]
    }

    static func load() -> WidgetSession? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(WidgetSession.self, from: data)
    }

    @discardableResult
    func save() -> Bool {
        guard let data = try? JSONEncoder().encode(self) else { return false }
        // „AfterFirstUnlock“: Widgets aktualisieren sich auch bei gesperrtem Handy
        let values: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let status = SecItemUpdate(Self.query as CFDictionary, values as CFDictionary)
        if status == errSecSuccess { return true }
        return SecItemAdd(Self.query.merging(values) { $1 } as CFDictionary, nil) == errSecSuccess
    }

    static func clear() { SecItemDelete(query as CFDictionary) }
}
