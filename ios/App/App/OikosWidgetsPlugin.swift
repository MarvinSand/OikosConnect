import Capacitor
import Foundation
import WidgetKit

/// Eigene Brücke, damit die App-eigenen Plugins (ohne npm-Paket) angemeldet werden.
class OikosBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(OikosWidgetsPlugin())
    }
}

/// Verbindung zwischen App und Widgets (Gegenstück: src/lib/widgets.js).
@objc(OikosWidgetsPlugin)
class OikosWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "OikosWidgetsPlugin"
    let jsName = "OikosWidgets"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reload", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pin", returnType: CAPPluginReturnPromise),
    ]

    private static weak var current: OikosWidgetsPlugin?
    private static var pendingPath: String?

    override func load() {
        Self.current = self
        if let path = Self.pendingPath { send(path) }
        Self.pendingPath = nil
    }

    /// Tipp auf ein Widget: `oikoswidget://open?path=/live`. true = war für uns.
    static func open(_ url: URL) -> Bool {
        guard url.scheme == "oikoswidget" else { return false }
        let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "path" }?.value ?? "/"
        if let plugin = current { plugin.send(path) } else { pendingPath = path }
        return true
    }

    private func send(_ path: String) {
        notifyListeners("open", data: ["path": path], retainUntilConsumed: true)
    }

    @objc func getState(_ call: CAPPluginCall) {
        let s = WidgetSession.load() ?? WidgetSession()
        WidgetCenter.shared.getCurrentConfigurations { result in
            let active = (try? result.get().count) ?? 0
            call.resolve(["token": s.invalid ? "" : s.token, "uid": s.uid, "lang": s.lang, "active": active, "canPin": false])
        }
    }

    @objc func setSession(_ call: CAPPluginCall) {
        guard let url = call.getString("url"), let token = call.getString("token"), !url.isEmpty, !token.isEmpty else {
            call.reject("url/token fehlt")
            return
        }
        let s = WidgetSession(url: url, key: call.getString("key") ?? "", token: token, uid: call.getString("uid") ?? "", lang: call.getString("lang") ?? "de", changed: Date())
        guard s.save() else {
            call.reject("Schlüsselbund nicht erreichbar")
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func reload(_ call: CAPPluginCall) {
        if call.getBool("force") == true, var s = WidgetSession.load() {
            s.changed = Date()
            s.save()
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        WidgetSession.clear()
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// Auf dem iPhone legt nur die Person selbst Widgets ab
    @objc func pin(_ call: CAPPluginCall) { call.resolve(["ok": false]) }
}
