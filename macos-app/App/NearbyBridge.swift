import Foundation
import MultipeerConnectivity
import WebKit

/// Nearby play: two to five Macs in the same room playing one game, connected
/// the way AirDrop connects them.
///
/// It uses Apple's MultipeerConnectivity, which finds nearby Macs and links
/// them directly over their own peer-to-peer Wi-Fi link (the one AirDrop
/// uses), so no Wi-Fi network or internet is needed. If the Macs happen to
/// share a network it can use that too. Everything is encrypted.
///
/// The page talks to this class through the "arcadeNearby" message channel:
///
///   { op: "host", game, name, max }    advertise a game for others to join
///   { op: "browse", game, name }       look for Macs hosting this game
///   { op: "join", peer }               ask to join a host that was found
///   { op: "send", to, data, reliable } send text to "all", "host" or a peer
///   { op: "leave" }                    stop everything and disconnect
///
/// and it answers by calling window.__arcadeNearby(event) with:
///
///   { kind: "found", peer, name, game, max, players, version }
///   { kind: "lost", peer }
///   { kind: "connected", peer, name }  a Mac joined (host) or we joined (guest)
///   { kind: "disconnected", peer, name }
///   { kind: "message", peer, data }
///   { kind: "status", status, detail }
@MainActor
final class NearbyBridge: NSObject, WKScriptMessageHandler {
    static let name = "arcadeNearby"
    /// Must match NSBonjourServices in Info.plist (_sarcade._tcp and _sarcade._udp).
    static let serviceType = "sarcade"

    weak var webView: WKWebView?

    private var me: MCPeerID?
    private var session: MCSession?
    private var advertiser: MCNearbyServiceAdvertiser?
    private var browser: MCNearbyServiceBrowser?
    private var maxPlayers = 2
    private var hosting = false
    /// Peers are given short string ids for the page, since MCPeerID can't cross into JavaScript.
    private var ids: [MCPeerID: String] = [:]
    private var peers: [String: MCPeerID] = [:]
    private var hostPeer: MCPeerID?
    private var counter = 0

    // MARK: - Messages from the page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "host":
            host(game: body["game"] as? String ?? "", name: body["name"] as? String ?? "", max: body["max"] as? Int ?? 2)
        case "browse":
            browse(game: body["game"] as? String ?? "", name: body["name"] as? String ?? "")
        case "join":
            if let key = body["peer"] as? String { join(key) }
        case "send":
            send(to: body["to"] as? String ?? "all", data: body["data"] as? String ?? "", reliable: body["reliable"] as? Bool ?? true)
        case "update":
            if let players = body["players"] as? Int { updateAdvert(players: players) }
        case "leave":
            leave()
        default:
            break
        }
    }

    private func makeSession(name: String) -> MCSession {
        leave()
        let display = String((name.isEmpty ? Host.current().localizedName ?? "Mac" : name).prefix(60))
        let peer = MCPeerID(displayName: display)
        me = peer
        let session = MCSession(peer: peer, securityIdentity: nil, encryptionPreference: .required)
        session.delegate = self
        self.session = session
        return session
    }

    private var advertInfo: [String: String] = [:]

    private func host(game: String, name: String, max: Int) {
        let session = makeSession(name: name)
        hosting = true
        maxPlayers = Swift.max(2, Swift.min(8, max))
        advertInfo = ["game": game, "max": String(maxPlayers), "players": "1", "version": appVersion()]
        let advertiser = MCNearbyServiceAdvertiser(peer: session.myPeerID, discoveryInfo: advertInfo, serviceType: Self.serviceType)
        advertiser.delegate = self
        advertiser.startAdvertisingPeer()
        self.advertiser = advertiser
        emit(["kind": "status", "status": "hosting"])
    }

    /// Tells browsing Macs how many seats are taken (restarts the advert, which is how Bonjour updates it).
    private func updateAdvert(players: Int) {
        guard hosting, let session else { return }
        advertiser?.stopAdvertisingPeer()
        advertInfo["players"] = String(players)
        let advertiser = MCNearbyServiceAdvertiser(peer: session.myPeerID, discoveryInfo: advertInfo, serviceType: Self.serviceType)
        advertiser.delegate = self
        if players < maxPlayers { advertiser.startAdvertisingPeer() }
        self.advertiser = advertiser
    }

    private func browse(game: String, name: String) {
        let session = makeSession(name: name)
        hosting = false
        wantedGame = game
        let browser = MCNearbyServiceBrowser(peer: session.myPeerID, serviceType: Self.serviceType)
        browser.delegate = self
        browser.startBrowsingForPeers()
        self.browser = browser
        emit(["kind": "status", "status": "browsing"])
    }

    private var wantedGame = ""

    private func join(_ key: String) {
        guard let peer = peers[key], let session, let browser else { return }
        hostPeer = peer
        browser.invitePeer(peer, to: session, withContext: nil, timeout: 15)
        emit(["kind": "status", "status": "joining", "detail": peer.displayName])
    }

    private func send(to: String, data: String, reliable: Bool) {
        guard let session, let bytes = data.data(using: .utf8) else { return }
        let targets: [MCPeerID]
        switch to {
        case "all":
            targets = session.connectedPeers
        case "host":
            targets = hostPeer.map { [$0] } ?? []
        default:
            targets = peers[to].map { [$0] } ?? []
        }
        let live = targets.filter { session.connectedPeers.contains($0) }
        guard !live.isEmpty else { return }
        do {
            try session.send(bytes, toPeers: live, with: reliable ? .reliable : .unreliable)
        } catch {
            emit(["kind": "status", "status": "error", "detail": error.localizedDescription])
        }
    }

    func leave() {
        advertiser?.stopAdvertisingPeer()
        browser?.stopBrowsingForPeers()
        session?.disconnect()
        advertiser = nil
        browser = nil
        session = nil
        hostPeer = nil
        hosting = false
        ids = [:]
        peers = [:]
    }

    // MARK: - Helpers

    private func key(for peer: MCPeerID) -> String {
        if let existing = ids[peer] { return existing }
        counter += 1
        let key = "p\(counter)"
        ids[peer] = key
        peers[key] = peer
        return key
    }

    private func appVersion() -> String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
    }

    private func emit(_ event: [String: Any]) {
        guard let webView,
              let data = try? JSONSerialization.data(withJSONObject: event),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.__arcadeNearby && window.__arcadeNearby(\(json));", completionHandler: nil)
    }
}

// MARK: - Session

extension NearbyBridge: MCSessionDelegate {
    nonisolated func session(_ session: MCSession, peer peerID: MCPeerID, didChange state: MCSessionState) {
        Task { @MainActor in
            guard session === self.session else { return }
            let key = self.key(for: peerID)
            switch state {
            case .connected:
                self.emit(["kind": "connected", "peer": key, "name": peerID.displayName])
            case .notConnected:
                self.emit(["kind": "disconnected", "peer": key, "name": peerID.displayName])
            default:
                break
            }
        }
    }

    nonisolated func session(_ session: MCSession, didReceive data: Data, fromPeer peerID: MCPeerID) {
        guard let text = String(data: data, encoding: .utf8) else { return }
        Task { @MainActor in
            guard session === self.session else { return }
            self.emit(["kind": "message", "peer": self.key(for: peerID), "data": text])
        }
    }

    nonisolated func session(_ session: MCSession, didReceive stream: InputStream, withName streamName: String, fromPeer peerID: MCPeerID) {}
    nonisolated func session(_ session: MCSession, didStartReceivingResourceWithName resourceName: String, fromPeer peerID: MCPeerID, with progress: Progress) {}
    nonisolated func session(_ session: MCSession, didFinishReceivingResourceWithName resourceName: String, fromPeer peerID: MCPeerID, at localURL: URL?, withError error: Error?) {}
}

// MARK: - Hosting

extension NearbyBridge: MCNearbyServiceAdvertiserDelegate {
    nonisolated func advertiser(_ advertiser: MCNearbyServiceAdvertiser, didReceiveInvitationFromPeer peerID: MCPeerID, withContext context: Data?, invitationHandler: @escaping (Bool, MCSession?) -> Void) {
        Task { @MainActor in
            // Let someone in while there are free seats.
            guard let session = self.session, self.hosting, session.connectedPeers.count + 1 < self.maxPlayers else {
                invitationHandler(false, nil)
                return
            }
            invitationHandler(true, session)
        }
    }

    nonisolated func advertiser(_ advertiser: MCNearbyServiceAdvertiser, didNotStartAdvertisingPeer error: Error) {
        Task { @MainActor in
            self.emit(["kind": "status", "status": "error", "detail": error.localizedDescription])
        }
    }
}

// MARK: - Looking for hosts

extension NearbyBridge: MCNearbyServiceBrowserDelegate {
    nonisolated func browser(_ browser: MCNearbyServiceBrowser, foundPeer peerID: MCPeerID, withDiscoveryInfo info: [String: String]?) {
        Task { @MainActor in
            guard browser === self.browser, let info, info["game"] == self.wantedGame else { return }
            self.emit([
                "kind": "found",
                "peer": self.key(for: peerID),
                "name": peerID.displayName,
                "game": info["game"] ?? "",
                "max": Int(info["max"] ?? "2") ?? 2,
                "players": Int(info["players"] ?? "1") ?? 1,
                "version": info["version"] ?? "?",
            ])
        }
    }

    nonisolated func browser(_ browser: MCNearbyServiceBrowser, lostPeer peerID: MCPeerID) {
        Task { @MainActor in
            guard browser === self.browser else { return }
            self.emit(["kind": "lost", "peer": self.key(for: peerID)])
        }
    }

    nonisolated func browser(_ browser: MCNearbyServiceBrowser, didNotStartBrowsingForPeers error: Error) {
        Task { @MainActor in
            self.emit(["kind": "status", "status": "error", "detail": error.localizedDescription])
        }
    }
}
