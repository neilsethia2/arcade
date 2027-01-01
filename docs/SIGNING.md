# Signing and Gatekeeper

This page explains the one extra step when installing Safari Arcade, and what a paid Apple developer membership would change.

## What the builds are today

The DMG built by GitHub Actions is **ad-hoc signed**. The app carries a signature that proves its files have not been altered since the build, but the signature is not tied to any Apple developer identity. No Apple account, certificate or password is involved, and nothing secret is stored in this repository or in GitHub.

## Gatekeeper (opening the app)

Gatekeeper checks apps downloaded from the internet. An app that is not signed with an Apple Developer ID and notarised by Apple is blocked the first time you open it.

To open it anyway, go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to the message about Safari Arcade. You do this once per downloaded copy, so once after first installing and once after each update. The Terminal command in the README does the same thing by removing the "downloaded from the internet" mark from the app.

After that the app opens normally every time. An app you build yourself in Xcode was never downloaded, so Gatekeeper does not block it at all.

## Why the arcade is not a Safari extension any more

Versions 0.1.0 and 0.2.0 included a Safari extension. Version 0.1.0 was tested on Neil's Mac on 16 November 2026. Safari had to be told to allow the unsigned extension again after every restart, and the extension's saved data was gone after quitting Safari. Without a paid membership neither can be fixed, so the arcade became a standalone app in 0.2.0, and the extension was removed completely in 0.3.0.

## What a paid membership would change

An **Apple Developer Program** membership is a paid yearly subscription from Apple (see [developer.apple.com/programs](https://developer.apple.com/programs/) for the current price).

With it the app can be signed with a **Developer ID** certificate and **notarised**, meaning Apple scans the build and issues a ticket confirming it. A notarised build opens without the Open Anyway step.

For an app used on one or two Macs, the membership is not needed. The Open Anyway step is the only cost.

## How signing would be added to this project

Nothing below is set up. It is recorded here so the path is clear.

1. Join the Apple Developer Program and create a **Developer ID Application** certificate.
2. Export the certificate as a `.p12` file with a password.
3. Add these as **GitHub Secrets** in the repository settings (never as files in the repository): the certificate (base64 text), its password, the Apple team ID, and an app-specific password or API key for notarisation.
4. Extend the workflow to import the certificate into a temporary keychain, build with the Developer ID identity, submit the DMG with `notarytool`, and staple the ticket.

The `.gitignore` already blocks certificate and key files from being committed by accident.
