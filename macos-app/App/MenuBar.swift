import ServiceManagement
import SwiftUI
import WebKit

/// The little controller icon in the Mac's menu bar (the strip along the top
/// of the screen), like Panda's. Clicking it opens the arcade, jumps
/// straight into any game, or quits. Closing the arcade window or pressing
/// Command-Q keeps the icon there (see AppDelegate); only its own Quit ends the app.
struct ArcadeMenu: View {
    @Environment(\.openWindow) private var openWindow
    @State private var opensAtLogin = LoginItem.isOn
    @State private var loginError: String?

    var body: some View {
        Button("Open Safari Arcade") { show(route: nil) }
        Divider()
        ForEach(GameList.shelves) { shelf in
            Menu(shelf.title) {
                ForEach(shelf.games) { game in
                    Button(game.name) { show(route: "#/play/\(game.id)") }
                }
            }
        }
        Divider()
        Toggle("Open at Login", isOn: Binding(
            get: { opensAtLogin },
            set: { want in
                opensAtLogin = LoginItem.set(want)
                if opensAtLogin != want {
                    let alert = NSAlert()
                    alert.messageText = "Safari Arcade couldn't change its login setting."
                    alert.informativeText = "You can add it yourself in System Settings > General > Login Items."
                    alert.runModal()
                }
            }
        ))
        Divider()
        Button("Quit Safari Arcade") {
            AppDelegate.reallyQuit = true
            NSApp.terminate(nil)
        }
    }

    /// Brings the window up (opening it again if it was closed) and, if a
    /// game was picked, goes straight to it.
    private func show(route: String?) {
        ArcadeNavigator.shared.pendingRoute = route
        AppDelegate.showInDock()
        openWindow(id: "arcade")
        NSApp.activate(ignoringOtherApps: true)
        ArcadeNavigator.shared.goToPendingRoute()
    }
}

/// Lets the menu bar icon steer the arcade window's page.
@MainActor
final class ArcadeNavigator {
    static let shared = ArcadeNavigator()

    /// The page in the arcade window, while the window is open.
    weak var webView: WKWebView?
    /// True once that page has finished loading.
    var pageReady = false
    /// A game picked from the menu, waiting for the page to be ready.
    var pendingRoute: String?

    /// Goes to the picked game now if the page is ready; otherwise the page
    /// does it when it finishes loading (see ArcadeController).
    func goToPendingRoute() {
        guard let route = pendingRoute, let webView, pageReady else { return }
        pendingRoute = nil
        // The route is one of our own fixed "#/play/<id>" strings, but it is
        // still passed as JSON so it can never break out of the script.
        let data = (try? JSONSerialization.data(withJSONObject: [route])) ?? Data()
        let json = String(data: data, encoding: .utf8) ?? "[]"
        webView.evaluateJavaScript("window.location.hash = \(json)[0];", completionHandler: nil)
        webView.window?.makeKeyAndOrderFront(nil)
    }
}

/// "Open at Login", using the system's own login items list (macOS 13+).
enum LoginItem {
    static var isOn: Bool {
        SMAppService.mainApp.status == .enabled
    }

    /// Returns whether it is on afterwards.
    static func set(_ on: Bool) -> Bool {
        do {
            if on {
                try SMAppService.mainApp.register()
            } else {
                try SMAppService.mainApp.unregister()
            }
        } catch {
            NSLog("Safari Arcade: login item change failed: %@", error.localizedDescription)
        }
        return isOn
    }
}
