import AppKit
import WebKit

/// An automated check that the built app really works.
///
/// GitHub's Mac build machine starts the app with the environment variable
/// ARCADE_SELF_TEST_OUTPUT set to a file path. In that mode the app loads
/// the arcade as usual, waits for the web page to report on itself, writes
/// what it found to that file as JSON, and quits. scripts/self-test.sh runs
/// this twice and checks that the saved launch counter went from 1 to 2,
/// which proves that data survives quitting the app.
///
/// If ARCADE_SELF_TEST_MENU_BAR is 1, the app finally closes its window and
/// tries Command-Q, and checks it is still running with its menu bar icon.
///
/// If ARCADE_SELF_TEST_TOUR is also set to a folder, the app then opens
/// every game in turn, checks each one appears without errors, and saves a
/// picture of each into that folder.
///
/// When ARCADE_SELF_TEST_OUTPUT is not set, which is always the case in
/// normal use, none of this runs.
@MainActor
final class SelfTest {
    private static let environment = ProcessInfo.processInfo.environment

    static var isRequested: Bool {
        !(environment["ARCADE_SELF_TEST_OUTPUT"] ?? "").isEmpty
    }

    /// The games to open during the tour. Must match GAME_IDS in src/games/meta.ts.
    private static let games = ["blocks", "snake", "pacman", "dino", "minesweeper", "sudoku", "tictactoe", "dots", "blackjack", "rps", "hangman", "connect4", "battleship", "blockblast", "pong", "survival", "pinball", "stack", "bricks", "poker", "fruit", "hopper", "golf", "defenders", "ember", "swarm", "noodle", "brawler", "cab"]

    /// Runs before the page's own scripts and records anything that goes
    /// wrong: script errors, files that fail to load, rejected promises.
    static let errorCaptureScript = """
    window.__arcadeErrors = [];
    window.addEventListener('error', function (event) {
      var target = event.target || {};
      var where = event.filename || target.src || target.href || '';
      window.__arcadeErrors.push(String(event.message || 'failed to load') + (where ? ' @ ' + where : ''));
    }, true);
    window.addEventListener('unhandledrejection', function (event) {
      window.__arcadeErrors.push('unhandled rejection: ' + String(event.reason));
    });
    """

    /// Asks the page for its diagnostics report (src/services/diagnostics.ts).
    private static let probeScript = """
    (function () {
      var report = window.__arcadeDiagnostics || {};
      var root = document.getElementById('root');
      return JSON.stringify({
        ready: report.ready === true,
        environment: report.environment || null,
        storage: report.storage || null,
        launchCount: typeof report.launchCount === 'number' ? report.launchCount : null,
        saveError: report.error || null,
        rendered: !!root && root.childElementCount > 0,
        errors: window.__arcadeErrors || [],
        url: location.href,
        userAgent: navigator.userAgent
      });
    })()
    """

    private struct Probe: Codable {
        var ready: Bool
        var environment: String?
        var storage: String?
        var launchCount: Int?
        var saveError: String?
        var rendered: Bool
        var errors: [String]
        var url: String
        var userAgent: String
    }

    private struct Report: Codable {
        var ok: Bool
        var failure: String?
        var probe: Probe?
        /// Games that opened and drew during the tour, if a tour was run.
        var toured: [String]
        /// The nearby link check, if one was run: "ok", or what happened instead.
        var nearby: String?
    }

    /// Nearby check: two copies of the app, one hosting and one joining, link the way
    /// nearby games do (NearbyBridge.swift) and swap a "ping" and a "pong".
    private static let nearbyScript = """
    (function (role) {
      var h = window.webkit.messageHandlers.arcadeNearby;
      window.__nearbyLog = [];
      window.__nearbyResult = null;
      var connected = false;
      window.__arcadeNearby = function (e) {
        window.__nearbyLog.push(e.kind + (e.status ? ':' + e.status : '') + (e.detail ? ':' + e.detail : '') + (e.data ? ':' + e.data : ''));
        if (role === 'host') {
          if (e.kind === 'message' && e.data === 'ping') {
            h.postMessage({ op: 'send', to: 'all', data: 'pong', reliable: true });
            window.__nearbyResult = 'ok';
          }
        } else {
          if (e.kind === 'found' && !window.__joined) { window.__joined = true; h.postMessage({ op: 'join', peer: e.peer }); }
          if (e.kind === 'connected') connected = true;
          if (e.kind === 'message' && e.data === 'pong') window.__nearbyResult = 'ok';
        }
      };
      if (role === 'host') h.postMessage({ op: 'host', game: 'selftest', name: 'Self-test host', max: 2 });
      else {
        h.postMessage({ op: 'browse', game: 'selftest', name: 'Self-test guest' });
        setInterval(function () { if (connected && !window.__nearbyResult) h.postMessage({ op: 'send', to: 'host', data: 'ping', reliable: true }); }, 1000);
      }
      return true;
    })
    """

    /// The tour opens every game and photographs it, which takes a while with two dozen games.
    private static let timeout: TimeInterval = 240

    private let started = Date()
    private var lastProbe: Probe?
    private var toured: [String] = []
    private var nearbyResult: String?
    private var finished = false
    private var running = false

    /// Fails the test if nothing conclusive has happened in time, so a hung
    /// app can never stall the build.
    func startWatchdog() {
        Task {
            try? await Task.sleep(nanoseconds: UInt64(Self.timeout * 1_000_000_000))
            fail("Timed out after \(Int(Self.timeout)) seconds.")
        }
    }

    func pageDidLoad(in webView: WKWebView) {
        guard !running else { return }
        running = true
        Task {
            await run(in: webView)
        }
    }

    private func run(in webView: WKWebView) async {
        while !finished {
            if let probe = await probe(webView) {
                lastProbe = probe
                if probe.ready && probe.rendered {
                    await conclude(probe, in: webView)
                    return
                }
            }
            try? await Task.sleep(nanoseconds: 250_000_000)
        }
    }

    private func evaluate(_ script: String, in webView: WKWebView) async -> Any? {
        await withCheckedContinuation { continuation in
            webView.evaluateJavaScript(script) { value, _ in
                continuation.resume(returning: value)
            }
        }
    }

    private func probe(_ webView: WKWebView) async -> Probe? {
        guard let text = await evaluate(Self.probeScript, in: webView) as? String,
              let data = text.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Probe.self, from: data)
    }

    private func conclude(_ probe: Probe, in webView: WKWebView) async {
        var problems: [String] = []
        if let saveError = probe.saveError {
            problems.append("Saving failed: \(saveError)")
        }
        if probe.launchCount == nil {
            problems.append("No launch count was read back from storage.")
        }
        if !probe.errors.isEmpty {
            problems.append("Page errors: \(probe.errors.joined(separator: "; "))")
        }

        // Leave a moment for the page to finish drawing before the picture.
        try? await Task.sleep(nanoseconds: 800_000_000)
        await saveSnapshot(of: webView, to: Self.environment["ARCADE_SELF_TEST_SNAPSHOT"])

        if problems.isEmpty, let folder = Self.environment["ARCADE_SELF_TEST_TOUR"], !folder.isEmpty {
            if let problem = await tour(webView, folder: folder) {
                problems.append(problem)
            }
        }

        if problems.isEmpty, let role = Self.environment["ARCADE_SELF_TEST_NEARBY"], !role.isEmpty {
            nearbyResult = await checkNearby(webView, role: role)
        }

        // Last, because it closes the window: closing it and pressing Command-Q must both leave
        // the app running with its menu bar icon.
        if problems.isEmpty, Self.environment["ARCADE_SELF_TEST_MENU_BAR"] == "1" {
            if let problem = await checkStaysInMenuBar(webView) {
                problems.append(problem)
            }
        }

        finish(ok: problems.isEmpty, failure: problems.isEmpty ? nil : problems.joined(separator: " "))
    }

    /// Opens each game in turn and checks that its screen appears. Returns
    /// a description of the first problem, or nil if every game opened.
    private func tour(_ webView: WKWebView, folder: String) async -> String? {
        for game in Self.games {
            _ = await evaluate("location.hash = '#/play/\(game)'; true", in: webView)

            var appeared = false
            for _ in 0..<40 {
                try? await Task.sleep(nanoseconds: 150_000_000)
                let found = await evaluate(
                    "!!document.querySelector('[data-game-ready=\"\(game)\"]')",
                    in: webView
                ) as? Bool
                if found == true {
                    appeared = true
                    break
                }
            }
            if !appeared {
                return "The \(game) game did not appear within 6 seconds."
            }

            // Let the game's opening animation settle, then photograph it.
            try? await Task.sleep(nanoseconds: 900_000_000)
            // A 3D view marks itself data-drawn="no" until its first picture is on screen; give it time.
            for _ in 0..<40 {
                let waiting = await evaluate("!!document.querySelector('[data-drawn=\"no\"]')", in: webView) as? Bool
                if waiting != true { break }
                try? await Task.sleep(nanoseconds: 200_000_000)
            }
            let folderURL = URL(fileURLWithPath: folder, isDirectory: true)
            await saveSnapshot(of: webView, to: folderURL.appendingPathComponent("\(game).png").path)

            // Survival Race opens on its garage; start a race too, to photograph the 3D arena.
            if game == "survival" {
                _ = await evaluate("document.querySelector('.sr-garage__go button')?.click(); true", in: webView)
                try? await Task.sleep(nanoseconds: 5_500_000_000)
                for _ in 0..<40 {
                    let waiting = await evaluate("!!document.querySelector('[data-drawn=\"no\"]')", in: webView) as? Bool
                    if waiting != true { break }
                    try? await Task.sleep(nanoseconds: 200_000_000)
                }
                await saveSnapshot(of: webView, to: folderURL.appendingPathComponent("survival-race.png").path)
            }

            // Pinball opens on its start card; start a game and launch the ball to photograph play.
            if game == "pinball" {
                _ = await evaluate("document.querySelector('.pb__button')?.click(); true", in: webView)
                try? await Task.sleep(nanoseconds: 700_000_000)
                _ = await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space', key: ' '})); true", in: webView)
                try? await Task.sleep(nanoseconds: 800_000_000)
                _ = await evaluate("window.dispatchEvent(new KeyboardEvent('keyup', {code: 'Space', key: ' '})); true", in: webView)
                try? await Task.sleep(nanoseconds: 1_600_000_000)
                await saveSnapshot(of: webView, to: folderURL.appendingPathComponent("pinball-play.png").path)
            }

            if let errors = await evaluate("JSON.stringify(window.__arcadeErrors || [])", in: webView) as? String,
               errors != "[]" {
                return "Errors while opening \(game): \(errors)"
            }
            toured.append(game)
        }
        _ = await evaluate("location.hash = '#/'; true", in: webView)
        return nil
    }

    /// Runs the nearby link check for up to 50 seconds. It never fails the test by itself:
    /// the build machine may not allow two apps to link, so the result is reported either way.
    private func checkNearby(_ webView: WKWebView, role: String) async -> String {
        _ = await evaluate("\(Self.nearbyScript)('\(role == "host" ? "host" : "join")')", in: webView)
        for _ in 0..<100 {
            try? await Task.sleep(nanoseconds: 500_000_000)
            if let result = await evaluate("window.__nearbyResult", in: webView) as? String, result == "ok" {
                // Give the other copy a moment to hear back before this one quits.
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                print("Safari Arcade self-test: nearby link worked (\(role)).")
                return "ok"
            }
        }
        let log = await evaluate("(window.__nearbyLog || []).join(', ')", in: webView) as? String ?? ""
        print("Safari Arcade self-test: nearby link did not complete (\(role)): \(log)")
        return "no link: \(log.isEmpty ? "nothing happened" : log)"
    }

    /// Closes the arcade window, then asks the app to quit the way Command-Q does. If either really
    /// ended the app, this process would stop here without writing a result, and the test fails.
    private func checkStaysInMenuBar(_ webView: WKWebView) async -> String? {
        guard let window = webView.window else { return "The arcade window could not be found." }
        window.close()
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        NSApp.terminate(nil)
        try? await Task.sleep(nanoseconds: 2_000_000_000)

        let kinds = NSApp.windows.map { "\(type(of: $0))\($0.isVisible ? "" : " (hidden)")" }
        let icon = NSApp.windows.contains { String(describing: type(of: $0)).contains("StatusBar") && $0.isVisible }
        if !icon {
            return "After closing the window, the menu bar icon was gone. Windows: \(kinds.joined(separator: ", "))"
        }
        if NSApp.windows.contains(where: { AppDelegate.isArcadeWindow($0) && $0.isVisible }) {
            return "Command-Q should have closed the arcade window."
        }
        if NSApp.activationPolicy() != .accessory {
            return "With only the menu bar icon showing, the Dock icon should be hidden."
        }
        print("Safari Arcade self-test: the app stayed in the menu bar after closing the window and Command-Q.")
        return nil
    }

    /// Saves a picture of the window's contents, so a person can look at
    /// what the app actually drew on the build machine.
    private func saveSnapshot(of webView: WKWebView, to path: String?) async {
        guard let path, !path.isEmpty else { return }

        let png: Data? = await withCheckedContinuation { continuation in
            webView.takeSnapshot(with: nil) { image, _ in
                guard
                    let image,
                    let tiff = image.tiffRepresentation,
                    let bitmap = NSBitmapImageRep(data: tiff)
                else {
                    continuation.resume(returning: nil)
                    return
                }
                continuation.resume(returning: bitmap.representation(using: .png, properties: [:]))
            }
        }

        guard let png else {
            NSLog("Safari Arcade self-test: no snapshot was produced for %@.", path)
            return
        }
        do {
            try png.write(to: URL(fileURLWithPath: path))
        } catch {
            NSLog("Safari Arcade self-test: could not write the snapshot: %@", error.localizedDescription)
        }
    }

    func fail(_ reason: String) {
        finish(ok: false, failure: reason)
    }

    private func finish(ok: Bool, failure: String?) {
        guard !finished else { return }
        finished = true

        let report = Report(ok: ok, failure: failure, probe: lastProbe, toured: toured, nearby: nearbyResult)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]

        if let path = Self.environment["ARCADE_SELF_TEST_OUTPUT"], let data = try? encoder.encode(report) {
            do {
                try data.write(to: URL(fileURLWithPath: path), options: .atomic)
            } catch {
                NSLog("Safari Arcade self-test: could not write the result: %@", error.localizedDescription)
            }
        }

        let seconds = String(format: "%.1f", Date().timeIntervalSince(started))
        print("Safari Arcade self-test \(ok ? "passed" : "FAILED") after \(seconds)s\(failure.map { ": \($0)" } ?? "")")
        exit(ok ? 0 : 1)
    }
}
