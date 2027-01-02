import SwiftUI

/// Safari Arcade, the Mac app.
///
/// The arcade itself is a web app (the React code in src/). This app opens
/// one window and shows that web app inside it, loaded from files that are
/// packaged in the app, so it works offline. Saved data is kept in a file
/// by the app (see ArcadeStorage.swift).
@main
struct SafariArcadeApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        // `Window` (rather than `WindowGroup`) means there is exactly one
        // arcade window, with no "New Window" command.
        Window("Safari Arcade", id: "arcade") {
            ArcadeWebView()
                .frame(minWidth: 940, minHeight: 640)
        }
        .defaultSize(width: 1200, height: 800)

        // The controller icon in the menu bar along the top of the screen.
        MenuBarExtra("Safari Arcade", systemImage: "gamecontroller.fill") {
            ArcadeMenu()
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    /// Closing the window keeps the app running in the menu bar (the icon
    /// at the top of the screen), so the arcade is one click away. Quit from
    /// that icon, or with Command-Q.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }
}
