import SwiftUI
import WebKit

/// Puts the web view that runs the arcade into the SwiftUI window.
struct ArcadeWebView: NSViewRepresentable {
    func makeCoordinator() -> ArcadeController {
        ArcadeController()
    }

    func makeNSView(context: Context) -> KeySinkView {
        KeySinkView(webView: context.coordinator.makeWebView())
    }

    func updateNSView(_ view: KeySinkView, context: Context) {}
}

/// Holds the web view and quietly absorbs key presses the page did not use.
///
/// When a web page ignores a key, WebKit passes the press on to the view
/// that contains it. If nothing along the way handles it, macOS plays its
/// error sound. In a game that would mean a beep on nearly every key, so
/// this container takes those presses and does nothing with them. Menu
/// shortcuts such as Command-Q are handled before this and are unaffected.
final class KeySinkView: NSView {
    let webView: WKWebView

    init(webView: WKWebView) {
        self.webView = webView
        super.init(frame: .zero)
        webView.translatesAutoresizingMaskIntoConstraints = false
        addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: trailingAnchor),
            webView.topAnchor.constraint(equalTo: topAnchor),
            webView.bottomAnchor.constraint(equalTo: bottomAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("KeySinkView is only created in code.")
    }

    override func keyDown(with event: NSEvent) {}
    override func keyUp(with event: NSEvent) {}
}

/// Creates the web view, connects it to the packaged web files and to
/// saved data, and reacts to page loads and failures.
@MainActor
final class ArcadeController: NSObject, WKNavigationDelegate {
    /// "arcade://app/" is a private address that only exists inside this
    /// app. BundleSchemeHandler answers it with files from the app bundle.
    static let startURL = URL(string: "\(BundleSchemeHandler.scheme)://app/index.html")!

    /// Matches --bg in src/styles/tokens.css (dark), so the window does not
    /// flash white before the page appears.
    private static let backgroundColor = NSColor(srgbRed: 0.051, green: 0.051, blue: 0.059, alpha: 1)

    private var selfTest: SelfTest?
    private let nearby = NearbyBridge()
    private var reloadsAfterCrash = 0

    func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()

        let webRoot = (Bundle.main.resourceURL ?? Bundle.main.bundleURL)
            .appendingPathComponent("web", isDirectory: true)
        configuration.setURLSchemeHandler(
            BundleSchemeHandler(root: webRoot),
            forURLScheme: BundleSchemeHandler.scheme
        )

        let storage = ArcadeStorage(directory: ArcadeStorage.defaultDirectory())
        configuration.userContentController.addScriptMessageHandler(
            StorageBridge(storage: storage),
            contentWorld: .page,
            name: StorageBridge.name
        )
        configuration.userContentController.add(WindowBridge(), name: WindowBridge.name)
        // Nearby play with other Macs (see NearbyBridge.swift).
        configuration.userContentController.add(nearby, name: NearbyBridge.name)

        // Games play sound effects without waiting for a click first.
        configuration.mediaTypesRequiringUserActionForPlayback = []

        if SelfTest.isRequested {
            configuration.userContentController.addUserScript(
                WKUserScript(
                    source: SelfTest.errorCaptureScript,
                    injectionTime: .atDocumentStart,
                    forMainFrameOnly: true
                )
            )
        }

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.underPageBackgroundColor = Self.backgroundColor
        // Two-finger swipes would otherwise go "back" out of a game.
        webView.allowsBackForwardNavigationGestures = false
        if #available(macOS 13.3, *) {
            // Lets Safari's Develop menu attach its Web Inspector to this
            // window, which is the way to debug a game on a real Mac.
            webView.isInspectable = true
        }

        if SelfTest.isRequested {
            let test = SelfTest()
            test.startWatchdog()
            selfTest = test
        }

        nearby.webView = webView
        ArcadeNavigator.shared.webView = webView
        ArcadeNavigator.shared.pageReady = false
        webView.load(URLRequest(url: Self.startURL))
        return webView
    }

    // MARK: - WKNavigationDelegate

    /// Only the arcade's own pages load inside the window. Ordinary web
    /// links open in the default browser, and anything else is refused.
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else {
            return .cancel
        }
        switch scheme {
        case BundleSchemeHandler.scheme, "about", "data":
            return .allow
        case "http", "https", "mailto":
            NSWorkspace.shared.open(url)
            return .cancel
        default:
            return .cancel
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Give the page keyboard focus so arrow keys reach the games
        // without the player having to click first.
        webView.window?.makeFirstResponder(webView)
        selfTest?.pageDidLoad(in: webView)
        // A game picked from the menu bar icon while the window was closed.
        ArcadeNavigator.shared.pageReady = true
        ArcadeNavigator.shared.goToPendingRoute()
    }

    func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
    ) {
        report(error, in: webView)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        report(error, in: webView)
    }

    /// The process that draws the page can be stopped by the system, for
    /// example under memory pressure. Reload, but not in an endless loop.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reloadsAfterCrash += 1
        if reloadsAfterCrash <= 3 {
            webView.load(URLRequest(url: Self.startURL))
        } else {
            show(message: "The arcade stopped unexpectedly several times. Quit Safari Arcade and open it again.", in: webView)
        }
    }

    // MARK: - Errors

    private func report(_ error: Error, in webView: WKWebView) {
        let nsError = error as NSError
        // -999 means a load was cancelled on purpose (see the policy above).
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }

        NSLog("Safari Arcade: page failed to load: %@", nsError.localizedDescription)
        if let selfTest {
            selfTest.fail("The page failed to load: \(nsError.localizedDescription)")
            return
        }
        show(message: "The arcade could not be loaded (\(nsError.localizedDescription)). Reinstalling Safari Arcade from the DMG should fix this.", in: webView)
    }

    private func show(message: String, in webView: WKWebView) {
        let escaped = message
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
        let html = """
        <!doctype html><html><head><meta charset="utf-8"><style>
        body { margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
               background: #0d0d0f; color: #f5f5f7; font: 15px -apple-system, sans-serif; }
        p { max-width: 420px; text-align: center; line-height: 1.5; color: #a1a1a6; }
        </style></head><body><p>\(escaped)</p></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }
}

/// Lets the page choose a light or dark title bar for the window, so it
/// matches the theme picked in the arcade's Settings.
///
/// The page sends `{ appearance: "auto" | "light" | "dark" }` (see
/// src/services/native.ts). "auto" hands the choice back to the Mac.
@MainActor
final class WindowBridge: NSObject, WKScriptMessageHandler {
    static let name = "arcadeWindow"

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let appearance = body["appearance"] as? String else { return }
        switch appearance {
        case "light":
            NSApp.appearance = NSAppearance(named: .aqua)
        case "dark":
            NSApp.appearance = NSAppearance(named: .darkAqua)
        default:
            NSApp.appearance = nil
        }
    }
}
