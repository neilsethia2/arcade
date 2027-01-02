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

## Milestone 3b: Five more games (0.5.0)

Neil's plan of 1 Jan 2027: the easiest four new games plus Pac-Man, and the first games pulled closer to the originals. Real names, original characters. The action plan is a separate doc.

- [x] **Look previews** sent to Neil before building (pictures of all five new games and the reworked classics).
- [x] **Shared pixel kit**: sprites written as text in code, an original 5x7 arcade font, a fixed-step game loop (60 steps a second whatever the screen), whole-number scaling so pixels stay square, original chip-style sounds and a looping siren.
- [x] **Dots and Boxes**. 19 rule tests: line numbering, boxes claimed with an extra turn, double boxes, draws, safe and capturing lines, chain and loop detection, chain-control counting, Medium never gives a box away while a safe line exists, Hard beats Easy 27 times or more in 30 and beats Medium more than twice as often as it loses on 5x5, and thinks fast on 7x7. Play-through: a whole 3x3 game against the computer.
- [x] **Blackjack**. 23 rule tests: totals and soft hands, six-deck shoe, dealer stands on soft 17, wins, 3 to 2 blackjacks, pushes, busts, dealer peeking, insurance, doubling, splitting (and split aces), reshuffling, top-ups, and 300 random rounds where no chips appear or vanish. Play-through: bet, deal, play, get paid, chips kept after reopening.
- [x] **Sudoku**. 15 tests: every puzzle made has exactly one answer, all four difficulties are made in well under a second and hit their grade most of the time, hints are always right, a famous hard puzzle grades as Expert. Play-through: hints carry a puzzle to the end, and a hinted finish is not recorded as a best time.
- [x] **Chrome Dino**. 12 rule tests: jump, short hop, duck, crashing, clearing cacti at the starting and top speeds, running under high birds and ducking middle ones, speed-up, score flashes, night at 700, obstacle gaps always leave room to land. Play-through: start, crash, score saved.
- [x] **Pac-Man**. 22 rule tests: maze, READY!, moving and turning, walls, turning round, power pellets, 200/400/800/1600 for chasers, fright shortening with levels, lives, game over, next level, extra life, each chaser's target (including the pink one's up-and-left quirk), scatter corners, 90 seconds of play with everyone staying in the corridors and eaten chasers getting home. Play-through: start, steer, pause.
- [x] **Classic looks** for Tetris (8-bit blocks whose colours change each level), Minesweeper (grey raised squares, red counters, face button) and Snake's Pocket LCD (joined blocks and a pixel apple, as on a phone). Tic Tac Toe unchanged, as Neil asked.
- [x] **Home screen** in three shelves: Arcade classics, Puzzles, Board and card games.
- [x] Randomness tests for all five new games. All nine games fit without scrolling at seven window sizes from 940x640 to 1728x1080.
- [x] A test checks the Mac launch tour covers exactly the games in the app.
- [x] Pictures from the 0.5.0 Mac launch test checked by eye: all nine games open and draw in the real app. On a small window Pac-Man was drawn at only 1x, so 0.5.1 lets the pixel screens grow in half steps below 3x.
- [x] 0.5.1 played on Neil's Mac, 1 Jan 2027: Snake perfect, the rest good. His changes for 0.5.2, all done:
  - Tetris scoring checked against the modern official rules. Added mini T-spins (100, 200, 400) and perfect-clear bonuses (800 to 3,200 x level); a four-line clear is now called a Tetris. New tests for both.
  - Tetris carries on where it was left: saved after every piece, on pause, and when leaving the screen; reopening shows "Welcome back" with Carry on or New game. Tests for saving and for refusing damaged saves; play-through leaves mid-game and comes back to the same score.
  - Pac-Man: arcade cornering (a turn asked for up to 4 pixels early is taken at once and cuts the corner). Levels after the first were already there: speeds rise, fright shortens and stops at level 19, the fruit changes.
  - Blackjack: no 500 limit, bets go up to everything you have, an All in button, and a How to play panel with the rules and a few tips.
- [x] 0.5.2 played on Neil's Mac (his next message asked for more games rather than changes).

## Milestone 3c: Seven more games (0.6.0)

Neil's list of 1 Jan 2027, in his order. This batch is the first five plus Survival Race and Pong, as he asked. Computer opponents only for now; Wi-Fi play comes later.

- [x] **Rock Paper Scissors**. 8 tests: who beats whom, Easy is random, Hard's pattern-spotting beats someone who repeats, cycles, or stays after a win and switches after a loss, match lengths. Play-through: a round with the 1 key.
- [x] **Hangman**. 10 tests: six wrong guesses lose, repeated letters, words with spaces and dashes, hints cost a guess and never on the last life, recent words are not repeated. 12 categories of 40 to 60 words. Play-through: letters marked right and wrong.
- [x] **Connect 4**. 13 tests: dropping, full columns, wins in every direction, draws, the computer takes a win and blocks one, Medium beats Easy, Hard beats Medium (tested at fixed depths so it doesn't depend on how busy the machine is). Play-through: your disc and the computer's reply.
- [x] **Battleship**. 10 tests: placing, overlaps and edges refused, random fleets always legal, hits, sinks and repeats, Medium averages at least 15 fewer shots than Easy, Hard beats Medium and averages under 55 shots. Play-through: Place for me, start, fire, the computer fires back.
- [x] **Block Blast**. 12 tests: shapes, fitting, row and column clears together, scoring, combos (kept through two misses, lost on the third), board-clear bonus, new pieces after all three are placed, game over when nothing fits, saving, and a whole random game to the end. Play-through: drag a piece, score, reopen and carry on.
- [x] **Pong**. 10 tests: walls, the eight paddle angles, no passing through a paddle at top speed, speed-ups, points and serves, 11 wins, the computer's prediction and speed limit, and each level beating the one below. Found and fixed a lopsided paddle check (the left side was winning far more often at Hard) by working out exactly where the ball crosses the paddle.
- [x] **Survival Race** (3D, three.js). 16 tests: hexagon maths, tiles shaking then dropping, the arena crumbling in after 45 seconds, speeding up and steering, falling through holes, jumping a one-tile gap, the jump cooldown, rams (a heavier car shoves harder), knockouts credited, whole rounds always ending with every place given once, sharp computer cars lasting far longer than blind ones, and each computer car getting its own skill. Garage with twelve original cars bought with coins. Played in the browser with real 3D drawing.
- [x] Randomness tests for all seven new games. All sixteen games fit at seven window sizes from 940x640 to 1728x1080.
- [x] 0.6.0 Mac launch pictures checked: all sixteen games open and draw in the real app, the 3D garage included. Key caps (the little key labels) were white on white in the darker looks when the app itself was in light mode, so 0.6.1 draws them in each game's own colours.
- [x] 0.6.1 played on Neil's Mac: Survival Race looked wrong and ran slowly. Neil sent a screen recording of the original game and a written brief.
- [x] **Survival Race rebuilt for 0.6.2** against frames from that recording:
  - Arena: a big, thick floor of small pale hexagon tiles with thin lines between them, grey walls showing in the holes, a bright sky with haze on the horizon. Trail tiles take the colour of the car that drove over them and crumble. Tiles are smaller (2,437 of them) and a car sets off the tiles under both sides, so trails are as wide as the car.
  - Cars: rebuilt as smooth, rounded, glossy toy cars (lofted bodies, wrap-around glass, proper tyres and rims, lights, exhaust flames) with soft reflections. Twelve original designs.
  - Camera: higher and further back, swinging smoothly behind the car, as in the recording.
  - From the original game: press jump again in the air to open wings and glide; coins on the floor; name tags over rivals; arrows at the edge of the screen for rivals out of view; banners ("Collect coins!", "Arena is shrinking!").
  - Neon Night follows the written brief: cyan, purple, lavender and pink tiles on dark navy.
  - Speed: only changing tiles are updated, only cars cast shadows (from a small area that follows the player), the picture is drawn at 1.5x instead of 2x on Retina screens, effects come from a fixed pool, and the page no longer redraws every frame for the jump bar. Measured in the same browser: draw calls per frame down from about 210 to about 70, and the work each frame down by about a third.
  - New tests: gliding lasts longer than a plain jump, holding jump doesn't re-trigger it, trails take the car's colour, coins are collected.
- [x] 0.6.2 launch picture of the garage came out blank on the build Mac (no errors reported). 0.6.3 makes the launch test wait until the 3D view has drawn, photographs a race as well as the garage, and draws without reflections on graphics chips that can't make them.
- [x] 0.6.3 played on Neil's Mac: still slow and laggy, cars too slow, jumps not physical, screens not game-like enough; asked for the original's pickups, jump ramps and reward boxes.
- [x] **0.6.4 Survival Race:**
  - Cars about 55% faster, with much quicker acceleration; computer drivers react faster to match.
  - Jumps follow real physics: a stronger jump against stronger gravity, momentum kept in the air with little air steering, the nose following the flight path, and springy suspension that squashes on landing (harder landings squash more).
  - Jump ramps: grey wedges with white chevrons. Cars climb them, building up speed upwards, and fly off the top in an arc; driving into the tall back bounces you off. A ramp drops when the tile under it does.
  - Power-ups from the original: speed boost (long flames and a wider view), shield (a bubble; you barely move when hit and hit much harder) and coin magnet (pulls in nearby coins).
  - Reward box: fills a little every round (more for better places and knockouts); when full, open it for 150 to 400 coins or, sometimes, a new car.
  - Game-style screens throughout: rounded bold game font (Fredoka, free licence), chunky outlined buttons, corner counters for crowns and coins, a round jump gauge, a power-up gauge, full-screen garage, pause menu, results with the reward box.
  - Smoothness: automatic quality. It starts at High and drops a level if frames are slow (lower resolution, smaller or no shadow map), and steps up once on fast Retina Macs. Press F in a race to see the frame rate and quality level. Effects from several game steps in one frame are no longer lost.
  - Smoother car bodies and tyres (more detail in the curves).
  - Tests: 24 Survival Race tests, including ramp launches, ramp walls, boost, shield and magnet.
- [x] 0.6.4 played on Neil's Mac: smoother. He asked for tiles that come back, a bit more speed, better graphics, jumping any time with Space only, and crashes that rebound.
- [x] **0.6.5 Survival Race:**
  - Dropped tiles grow back: a hole stays open for 4 seconds, then the tile rises back up with a little bounce and a glow. Ramps come back with their tiles. The computer drivers know when a hole is about to fill.
  - The arena now closes in from the edge after 45 seconds (a shrinking safe zone); tiles outside it crumble and never come back, so rounds still end. Computer-only rounds now last about 40 seconds on average (14 to 70).
  - Jump any time you're on the ground, no waiting; only Space jumps (the up arrow and W no longer do); Space again in the air flies. The gauge shows JUMP on the ground, FLY in the air, grey once the wings are used.
  - Crashes rebound: both cars bounce back off each other (nearly elastic), lose most of their forward speed, get twisted round by off-centre hits and hop off the ground; their suspension jolts.
  - Cars 15% faster again.
  - Graphics: tiles have a bevelled top edge that catches the light; a sun and soft clouds in the sky; cars have wheel arches.
- [x] 0.6.5 Mac launch picture: the clouds drew as coloured static on the Mac (fine in Chrome). 0.6.6 builds the sun and clouds from plain shapes instead.
- [ ] 0.6.6 played on Neil's Mac
- [ ] 0.7.0 Pinball Galaxy played on Neil's Mac
- [ ] 0.8.0 Monster Catch and Shark Bay tables played on Neil's Mac (ramp strength, shark hits, catch orb), and Survival Race's new dust and tile grain
- [ ] 0.9.0 Stack Tower and Brick Breaker played on Neil's Mac
- [ ] 0.10.0 Texas Hold'em and Fruit Slicer played on Neil's Mac
- [ ] 0.11.0 Road Hopper and Mini Golf played on Neil's Mac
- 0.11.0's build failed: the Mac self-test tour (which opens every game and takes a picture) ran past its 60 second limit once there were 23 games. 0.11.1 gives it 240 seconds.
- [ ] 0.13.0 on Neil's Mac: Road Hopper's zones and new rows (lily pads, diving turtles, ice, lorries, racers, highways, double trains); Mini Golf's menu, Adventure course, new graphics and the Course Builder (build a hole, play it, quit and reopen the app: the hole is still there); Sky Defenders' new start screen, random waves and twists; Texas Hold'em with 3 to 5 people
- [ ] 0.12.0 on Neil's Mac: Brick Breaker's ten levels, special bricks and capsules; Texas Hold'em with two people (the cover hides cards properly); Fruit Slicer's new fruit; the three pinball tables feel different (Monster Catch's kickback, Shark Bay's Lifeguard post and whirlpool); Sky Defenders
- 0.9.0 also sat in GitHub's queue for 35 minutes with no Mac free; the workflow now builds on macos-15.
- 0.8.0 never built: GitHub had no Mac runner free ("not acquired by Runner ... capacity constraints"), so its changes shipped in 0.9.0.
- Neil asked for copies of a Pokémon and a Jaws pinball machine. The two new tables are original designs in that style (own names, creatures, shark, art); the real characters and logos belong to their owners. (check ball speed, flipper strength, and how often balls drain down the outlanes)

- [x] **0.14.0: the last five games** (all 29 games now built):
  - Ember and Tide (Fireboy and Watergirl style, two players, six rooms, original heroes), Swarm Strike (Galaga rules, original ships), Noodle Arena (slither.io style), Street Brawler (Street Fighter II style, six original fighters, motion-input specials, Arcade ladder and two-player Versus) and Rush Hour Cab (Crazy Taxi style, 3D, a new city every game, realistic taxi, traffic, ramps, tips, automatic quality).
  - Tests for all five (rules, randomness), play-test and window-size checks.
- [ ] 0.14.0 on Neil's Mac: all five new games; Rush Hour Cab's smoothness (it drops to a cheaper quality by itself if frames are slow); Street Brawler's specials (↓↘→ + punch and so on) feel fair

- [x] **0.15.0: Neil's changes after trying 0.14.0**:
  - Ember and Tide renamed Fireball and Water Girl, with a new engine (slopes, levers, barriers, chain planks, pulleys, stone balls, fans) and 50 levels on a scrolling level map. Levels 12 to 50 are built by `tools/ember-levels` from tested pieces; every level is finished by a scripted player on each test run, normal and mirrored.
  - Swarm Strike renamed Galaga; holding Space keeps firing.
  - Street Brawler: three-button controls (punch, kick, special; hold towards for heavy) and new cel-shaded fighters and stages.
  - Rush Hour Cab: over 100 cars that stop at traffic lights, 70 people on the pavements, four cars to choose from, districts (glass towers, shops with awnings, houses, car parks), day to night, rain, and Low to Ultra graphics.
  - Menu bar icon for Safari Arcade (open it, jump into any game, quit, Open at Login). Closing the window now leaves the app in the menu bar.
  - Fixed: only 20 saved numbers per game were kept when the app reopened, so Fireball and Water Girl forgot stars beyond the first ten levels. Now 240.
- [x] 0.15.1: the Mac build's pictures of 0.15.0 showed the Rush Hour Cab menu cut off and its stat bars missing in a small window, and the 50-level map squashed. Fixed (compact menu at small sizes; the map is measured in pixels and scrolls, with room between levels).
- [x] 0.15.2: the car stat bars still didn't show on the Mac (Safari gave them no width); they now have a fixed width.
- [x] 0.15.2 on Neil's Mac: everything fine except the menu bar icon disappeared when the app was closed.
- [x] 0.15.3: closing the window or pressing Command-Q now only puts the arcade away (window and Dock icon go, the menu bar icon stays); only the icon's own Quit ends the app. The Mac self-test closes the window, tries Command-Q and checks the icon is still there.
- [ ] 0.15.3 on Neil's Mac: close the window and press Command-Q, and the icon stays; pick a game from the icon; Quit from the icon really quits the menu bar icon (open, pick a game with the window closed, Open at Login); Fireball and Water Girl's new levels feel hard but fair; Rush Hour Cab's frame rate with 100 cars on Auto; Street Brawler's controls

- [x] **0.16.0: nearby play** (two to five Macs linked the way AirDrop links them, no Wi-Fi network needed), in the twelve games that are naturally for more than one player: Tic Tac Toe, Connect 4, Dots, Rock Paper Scissors, Hangman, Battleship, Pong, Street Brawler and Fireball and Water Girl for 2; Blackjack and Mini Golf for up to 4; Hold'em for up to 5. 0.15.3 stays as it was for one-Mac play.
  - Mac side: MultipeerConnectivity (NearbyBridge.swift); permission texts for the local network and Bluetooth.
  - Tested by playing every one of the twelve between two or three linked copies of the page (boards, scores, chips and hero positions compared on every copy). The Mac self-test starts two copies of the real app and tries to link them; reported, not required.
- [x] 0.16.0 Mac build: all checks passed. The two copies of the app started hosting and searching without errors but did not find each other on GitHub's build Mac (three runs). The likely reason is macOS's local network permission, which nobody can click Allow on there; not confirmed.
- [ ] 0.16.0 on two Macs in one room: each of the twelve games, joining and leaving, walking out of range, a Mac with Wi-Fi off (it should say so)

Every game on Neil's list is now built. Next: normal Wi-Fi play, then a Windows version and two-player over the same Wi-Fi (Mac with Mac, Mac with Windows).

## Milestone 4: Survival Race (3D)

- [x] Built in 0.6.0 (see above). Against computer cars; Wi-Fi play later.

## Milestone 5: Table Tennis Tour (3D)

- [ ] Not started. On hold, as above.

## Milestone 6: Integration testing

- [ ] Not started

## Milestone 7: Final delivery

- [ ] Not started

## Known limitations and open questions

- The build is not signed with an Apple Developer ID, so macOS asks for **Open Anyway** once per downloaded copy. See [SIGNING.md](SIGNING.md).
- The app is still called Safari Arcade even though Safari is no longer involved. The sidebar says "Arcade". Renaming the app itself is a small change if wanted.
- "Tetris", "Pac-Man" and "Chrome" are trademarks of The Tetris Company, Bandai Namco and Google. Neil chose the real names (1 Jan 2027) for this personal, private project. They would need changing before the app was ever shared publicly.
- Survival Race rounds against seven computer cars are short and busy (often under half a minute), because every car leaves a trail of holes. The look-ahead of the computer drivers and the arena size can be tuned after Neil has played it.
- Neil asked for exact copies of the original characters. They are drawn as original characters in the same style instead, since the originals belong to their owners.
- The handwriting fonts for Tic Tac Toe (Bradley Hand, Chalkboard SE, Marker Felt) come with macOS. Other systems fall back to a plain font, which only matters for the browser preview.
- Players are not protected by passwords. Anyone at the Mac can switch to any player, which suits a family computer.
