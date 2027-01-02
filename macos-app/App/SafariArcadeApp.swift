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

/// Keeps Safari Arcade living in the menu bar, the way Panda does.
///
/// Closing the window (the red button) or pressing Command-Q only puts the
/// arcade away: the window closes, the Dock icon goes, and the controller
/// icon stays at the top of the screen. The app really quits only from that
/// icon's "Quit Safari Arcade", or when the Mac logs out, restarts or shuts down.
@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    /// Set when a real quit is wanted (the menu bar icon's Quit, or the Mac shutting down).
    static var reallyQuit = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        // macOS may close apps that have no windows open to save memory; this one must stay for its icon.
        ProcessInfo.processInfo.disableAutomaticTermination("Safari Arcade keeps its menu bar icon")
        NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.willPowerOffNotification, object: nil, queue: .main
        ) { _ in
            MainActor.assumeIsolated { AppDelegate.reallyQuit = true }
        }
        NotificationCenter.default.addObserver(
            forName: NSWindow.willCloseNotification, object: nil, queue: .main
        ) { note in
            guard let window = note.object as? NSWindow else { return }
            MainActor.assumeIsolated { AppDelegate.windowClosing(window) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if AppDelegate.reallyQuit { return .terminateNow }
        // Command-Q (or Quit from the Dock): put the arcade away but keep the menu bar icon.
        for window in sender.windows where AppDelegate.isArcadeWindow(window) && window.isVisible {
            window.close()
        }
        AppDelegate.hideFromDock()
        return .terminateCancel
    }

    /// The arcade's own window, as opposed to the menu bar icon's or a menu's.
    static func isArcadeWindow(_ window: NSWindow) -> Bool {
        window.canBecomeMain && !(window is NSPanel)
    }

    private static func windowClosing(_ window: NSWindow) {
        guard isArcadeWindow(window) else { return }
        // Once the close has finished, if no arcade window is left, live only in the menu bar.
        DispatchQueue.main.async {
            MainActor.assumeIsolated {
                if !NSApp.windows.contains(where: { isArcadeWindow($0) && $0.isVisible }) {
                    hideFromDock()
                }
            }
        }
    }

    static func hideFromDock() {
        NSApp.setActivationPolicy(.accessory)
    }

    static func showInDock() {
        NSApp.setActivationPolicy(.regular)
    }
}
