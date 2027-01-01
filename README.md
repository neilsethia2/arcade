# Safari Arcade

A personal games app for the Mac. It opens in its own window, works offline, and needs no account or server. Several people can share it, each with their own scores, favourites and settings.

The project is built in milestones. See [docs/CHECKLIST.md](docs/CHECKLIST.md) for what is done, what has been tested and what comes next.

## What's in it

**Four games**, each with its own look and a second look you can switch to while playing:

| Game | What it is | Looks |
| --- | --- | --- |
| Tetris | Seven pieces in classic bevelled blocks, hold, next five, ghost piece, wall kicks, T-spins, combos, back-to-back bonuses and levels | Night, Daylight |
| Snake | Eat apples, grow, avoid the walls and yourself. Classic and Fast speeds | Pocket LCD, Neon |
| Minesweeper | Beginner, Intermediate and Expert boards, safe first click, flags, clicking numbers to clear around them, best times | Slate, Midnight |
| Tic Tac Toe | Against the computer (Easy, Medium, or Hard, which never loses) or two players on one Mac | Notebook, Chalkboard |

Every game comes out differently each time: Tetris shuffles its pieces, Minesweeper lays new mines, Snake puts each apple in a random spot, and the Tic Tac Toe computer varies its moves. Tests check this on every build.

"Tetris" is a trademark of The Tetris Company. This is a personal project for private use and is not for distribution.

**Players.** The first time the app opens it asks who is playing. Anyone can add themselves from the button at the bottom left, and switch to another player there. Each player has their own theme, sound setting, game looks, favourites and scores.

**High Scores** compares every player on the Mac, game by game.

**Settings** has light, dark or "Match my Mac", eight accent colours, sound on or off, the look for each game, and adding, renaming, recolouring or removing players.

The two 3D games, Survival Race and Table Tennis Tour, come in later milestones.

## Installing

Download the latest `.dmg` from the [Releases page](https://github.com/neilsethia2/arcade/releases).

1. Open the DMG and drag **Safari Arcade** onto the **Applications** shortcut. If an older version is there, choose **Replace**.
2. Open **Safari Arcade** from Applications. macOS blocks it the first time because the build is not signed with a paid Apple developer certificate. To allow it, open **System Settings**, go to **Privacy & Security**, scroll down and click **Open Anyway** next to the Safari Arcade message.

From then on it opens like any other app. You need the **Open Anyway** step once for each new version you download.

If you prefer Terminal, this one command does the same as Open Anyway:

```
xattr -dr com.apple.quarantine "/Applications/Safari Arcade.app"
```

## Saved data

Players, scores and settings are kept in one file:

```
~/Library/Application Support/Safari Arcade/storage.json
```

It belongs to you, not to the app, so installing a newer version leaves it alone. Deleting that file resets everything.

## How it fits together

**The web app** (`src/`) is the arcade itself, written in React and TypeScript. `npm run build` compiles it into the `dist/` folder.

**The Mac app** (`macos-app/`) is a small Swift app. It opens one window, shows the web app inside it using WebKit (the engine Safari uses), and keeps saved data in the file above. The web files are packaged inside the app, so nothing is downloaded when you play.

```
src/
  app/               Navigation and theme
  components/        Pieces shared by the screens (sidebar, dialogs, icons, game pictures)
  pages/             Home, High Scores, Settings, the first-run welcome
  games/
    meta.ts          Names, score tables, looks and controls for every game
    shared.tsx       The frame around every game and its pause/game-over panel
    blocks/          Tetris: engine.ts (rules), look.ts (how a block is drawn), BlocksGame.tsx (screen), blocks.css
    randomness.test.ts  Checks that every game comes out differently each time
    snake/           Same layout for each game
    minesweeper/
    tictactoe/
  services/          Saved data, player profiles, sound, the bridge to the Mac app
  styles/            Colours and layout for the arcade's own screens
macos-app/           Swift app and project.yml (turned into an Xcode project by XcodeGen)
scripts/             Build helpers: icons, app checks, launch test, DMG
design/              App icon artwork
docs/                Checklist and signing notes
.github/workflows/   Automated Mac build
```

Each game keeps its rules (`engine.ts`) separate from its screen, so the rules can be tested on their own. The `*.test.ts` files next to them hold those tests.

## How each build is checked

Every push to `main` is built on a Mac by GitHub Actions. The build:

1. type-checks the code and runs the 142 automated tests of the game rules, player data and randomness
2. builds the web app and the Mac app (for both Apple silicon and Intel Macs)
3. checks the finished app's contents
4. launches the app twice with a test player. Both times the page must load without errors and save through the app, and the saved launch count must go from 1 to 2. On the second launch it opens each of the four games and saves a picture of each.
5. packages the DMG

Those pictures are attached to each release, so you can see what that exact build drew on a real Mac.

## Working on the code

You do not need any of this to use the app.

```
npm install        # once
npm run dev        # preview the arcade in a normal browser tab
npm run check      # type-check, run the tests and build
```

To build the Mac app yourself you need Xcode and XcodeGen (`brew install xcodegen`):

```
npm run build
xcodegen generate --spec macos-app/project.yml
open macos-app/SafariArcade.xcodeproj
```

Then press Run in Xcode. An app you build yourself was not downloaded, so it opens without the Open Anyway step. After changing anything in `src/`, run `npm run build` again before building in Xcode, because the app packages whatever is in `dist/`.

To debug a game inside the running app, turn on **Show features for web developers** in Safari's Advanced settings, then choose **Develop > (your Mac's name) > Safari Arcade** in Safari.

The version number lives in one place, `package.json`.

## Releasing a version

1. Change `version` in `package.json` and push to `main`.
2. On GitHub open **Actions**, choose **Build macOS app**, and click **Run workflow**.
3. Tick **Publish this build on the Releases page** and click the green **Run workflow** button.

A few minutes later the DMG and the launch-test pictures appear on the Releases page. The build refuses to publish the same version twice. Versions below 1.0.0 are marked as pre-releases.
