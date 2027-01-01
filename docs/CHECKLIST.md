# Development checklist

Updated after every milestone. Three marks are used:

- `[x]` done and tested, with how it was tested
- `[~]` built but not yet tested where it matters
- `[ ]` not started

"Browser play-through" below means a scripted run in Chrome that clicks and types through the app like a person would and checks the result (45 checks). "Mac launch test" means `scripts/self-test.sh`, which starts the real built app on GitHub's macOS 26 build machine on every build.

## Milestone 1: Environment and app architecture

- [x] GitHub repository `neilsethia2/arcade` (created by Neil)
- [x] Automated build on GitHub Actions: type-check, tests, web build, Mac app build (universal), contents check, Mac launch test, DMG, release on request
- [x] 0.1.0 (Safari extension) tested on Neil's Mac, 16 Nov 2026: loaded, but saved data was lost when Safari quit and the extension had to be re-allowed every launch
- [x] Decision, 16 Nov 2026: run the arcade as a standalone Mac app like Neil's Panda app
- [x] 0.2.0 (standalone app) tested on Neil's Mac, 16 Nov 2026: "Running in: Mac app", "Saving to: A file on this Mac", launch count reached 10 across restarts
- [x] Decision, 16 Nov 2026: remove the Safari part entirely (Neil). Done in 0.3.0: the extension target, manifest, background script and extension storage are gone, and the build checks that nothing of it is left in the app.
- [x] Released 0.3.2 (pre-release) with the DMG and five launch-test pictures

## Milestone 2: Arcade dashboard

- [x] First-run welcome that asks who is playing (browser play-through)
- [x] Players: add, switch, rename, recolour, remove, up to 8, names checked for blanks and duplicates (26 unit tests of the player data, browser play-through)
- [x] Each player has their own theme, accent, sound, game looks, favourites and scores (unit tests; play-through switches between two players and checks each keeps their own)
- [x] Home: greeting, a large banner for the last game played, favourites, all games, recently played (play-through)
- [x] High Scores comparing all players per game and per table (unit tests of the ranking, play-through)
- [x] Settings: light, dark or Match my Mac (follows the Mac switching while open), 8 accent colours, sound, look per game, players, reset my scores, about and saved-data status (play-through)
- [x] Window title bar follows the chosen theme (play-through checks the message reaches the app; not yet seen on a Mac)
- [x] Saved data survives quitting the app (Mac launch test: count 1 then 2; the play-through reopens the page and finds players, recent games and settings intact)
- [x] Original artwork for every game card, drawn in code (no outside images)
- [x] Sound effects, made in code, with an on/off switch in Settings and in every game
- [x] Escape leaves a game (pausing first if it is running), and the controls for each game are one click away

## Milestone 3: Four classic games

Each game has its own look with a second look to choose, and keeps its rules separate from its screen so the rules are tested on their own.

- [x] **Tetris** (called Blockfall until 0.4.0). 39 rule tests: seven pieces, four rotations each, seven-bag dealing (each piece exactly 10 times in 70), next five, ghost, soft and hard drop scoring, wall kicks and refused rotations, half-second lock delay with a 15-move limit, line clears (100/300/500/800 x level), T-spin detection, back-to-back bonus, combos, a level every 10 lines, hold once per piece, game over, restart. Play-through: starts, moves, rotates, holds, pauses, plays to game over and saves a new best.
- [x] **Snake**. 16 rule tests: movement, queued turns, no reversing (including two quick taps), growth, food never on the snake, speed-up with a floor, wall and self collisions, moving into the square the tail is leaving, classic and fast modes. Play-through: starts on an arrow key, dies on the wall with the right message, switches mode and look.
- [x] **Minesweeper**. 19 rule tests: standard board sizes and mine counts, first click safe in 300 random games and opens an area, flood fill (including a 200x200 board), flags and counter, clicking a number to clear around it (and setting off a mine when a flag is wrong), win auto-flags, loss shows all mines and wrong flags. Play-through: beginner and expert boards, first click, flag, counter, plays to the end.
- [x] **Tic Tac Toe**. 16 rule tests: every winning line, draws, easy plays anywhere, medium wins and blocks but can be beaten with a fork, hard checked against every possible game (going first and second) and never loses. Play-through: computer replies, two-player win, score board, six random games against Hard without a loss.
- [x] All four open inside the real Mac app without errors (Mac launch test, every build since run 8)
- [x] Pictures from the Mac launch test checked by eye. 0.3.0 showed two problems the Chrome tests could not: the page slid under the title bar, and each game's own typeface was overridden. Fixed in 0.3.1. 0.3.1 showed the Blockfall well running past the bottom of the window in WebKit. Fixed in 0.3.2 and checked at five window sizes from 940x640 to 1920x1200. In 0.3.2 all four games fit the window, use their own typefaces (Tic Tac Toe in real handwriting) and their own button colours.
- [x] 0.3.2 played on Neil's Mac, 1 Jan 2027: Tetris, Minesweeper and Tic Tac Toe fine, design approved. Snake did not fit the window and needed scrolling.
- [x] Neil's changes for 0.4.0: rename Blockfall to Tetris, replace the "tacky" rounded blocks with classic bevelled blocks in the standard colours, make the Snake food an apple, make sure every game comes out differently each time, make Snake fit. All done:
  - Snake, Tic Tac Toe and Tetris are sized from the window, and all four games were checked to fit without scrolling at seven window sizes from 940x640 to 1728x1080
  - 7 new randomness tests with real random numbers: 30 Tetris games all deal differently (also after restart), 20 Minesweeper boards per level all differ with the same first click, 20 Snake games put apples in different places, and the Tic Tac Toe computer varies its openings and replies on every level. The play-through also restarts Tetris and Minesweeper in the app and checks each game comes out different.
- [ ] 0.4.0 played on Neil's Mac

Completion requirement: all four games fully playable, not just visually complete. Met apart from the last item, which needs Neil's Mac.

## Milestone 4: Survival Race (3D)

- [ ] Not started. On hold at Neil's request (16 Nov 2026) until the four classic games are settled.

## Milestone 5: Table Tennis Tour (3D)

- [ ] Not started. On hold, as above.

## Milestone 6: Integration testing

- [ ] Not started

## Milestone 7: Final delivery

- [ ] Not started

## Known limitations and open questions

- The build is not signed with an Apple Developer ID, so macOS asks for **Open Anyway** once per downloaded copy. See [SIGNING.md](SIGNING.md).
- The app is still called Safari Arcade even though Safari is no longer involved. The sidebar says "Arcade". Renaming the app itself is a small change if wanted.
- "Tetris" is a trademark of The Tetris Company. Neil chose the name (1 Jan 2027) for this personal, private project. It would need changing before the app was ever shared publicly.
- The handwriting fonts for Tic Tac Toe (Bradley Hand, Chalkboard SE, Marker Felt) come with macOS. Other systems fall back to a plain font, which only matters for the browser preview.
- Players are not protected by passwords. Anyone at the Mac can switch to any player, which suits a family computer.
