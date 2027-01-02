# Safari Arcade

A personal games app for the Mac. It opens in its own window, works offline, and needs no account or server. Several people can share it, each with their own scores, favourites and settings.

The project is built in milestones. See [docs/CHECKLIST.md](docs/CHECKLIST.md) for what is done, what has been tested and what comes next.

## What's in it

**Sixteen games** on three shelves, each with its own look and at least one other look you can switch to while playing:

| Game | What it is | Looks |
| --- | --- | --- |
| Tetris | Seven pieces, hold, next five, ghost piece, wall kicks, and the modern official scoring: T-spins and mini T-spins, combos, back-to-back bonuses, perfect clears, a level every 10 lines. Leave mid-game and it carries on where you left off | Classic (8-bit, colours change each level), Night, Daylight |
| Snake | Eat apples, grow, avoid the walls and yourself. Classic and Fast speeds | Pocket LCD, Neon |
| Pac-Man | An original maze built to the arcade rules, dots, power pellets, four chasers with the classic personalities, scatter and chase, cornering, fruit, extra life at 10,000, and levels that keep getting faster | Arcade, Neon Night |
| Chrome Dino | Jump cacti and duck birds as the run speeds up; the score flashes every hundred and the screen turns to night at 700 | Classic, Desert Dusk |
| Minesweeper | Beginner, Intermediate and Expert boards, safe first click, flags, clicking numbers to clear around them, best times | Classic (grey squares, red counters, face button), Slate, Midnight |
| Sudoku | New puzzles every time with exactly one answer, graded Easy to Expert by the techniques they need; pencil notes, undo, hints that explain the step, best times | Newspaper, Modern |
| Tic Tac Toe | Against the computer (Easy, Medium, or Hard, which never loses), two players on one Mac, or two Macs nearby | Notebook, Chalkboard |
| Dots and Boxes | 3x3, 5x5 or 7x7 boxes, against the computer (Hard counts chains and gives boxes away on purpose to keep control) or two players | Graph Paper, Whiteboard |
| Blackjack | Six-deck shoe, blackjack pays 3 to 2, dealer stands on 17, insurance, doubling, splitting up to four hands, bets up to all in, and a How to play panel. Play chips, kept for each player | Vegas Green, Monte Carlo |
| Pong | The arcade rules: first to 11, the paddle's eight parts set the angle, the ball speeds up after the 4th and 12th hits and every 8 after. Against the computer (Easy, Medium, Hard) with keys or the mouse, or two players on one keyboard | Classic (black and white with a tube glow), Neon |
| Survival Race | 3D. Eight cars on a huge floating floor of hexagon tiles; every tile a car drives over takes that car's colour, drops away a moment later and grows back a few seconds after that. Steer, jump any time with Space, press Space again in the air to open wings and glide, crash into rivals and rebound, launch off jump ramps, grab power-ups (speed boost, shield, coin magnet) and coins, ram rivals into the holes, and be the last car left for the crown. Seven computer cars, each with its own random skill. A reward box fills up each round and gives coins or a new car. Game-style screens, twelve original rounded toy cars, and automatic quality so it stays smooth (press F to see the frame rate) | Sunny (white floor under a blue sky, like the original), Neon Night (cyan, purple, lavender and pink tiles on dark navy) |
| Pinball | 3D pinball with three original tables, each with real ball physics (flippers hit harder near the tip), a plunger you pull back with Space, pop bumpers, slingshots, a left orbit with a spinner, top lanes with a skill shot and lane change, drop targets, a ball save, extra balls, an end-of-ball bonus and a tilt. The tables play differently, not just look different. **Pinball Galaxy** (medium): standard flippers, a spinner in the orbit, a black hole that pulls the ball in; lock two balls for multiball; six random missions. **Monster Catch** (easy): longer flippers, no spinner so orbits fly round fast, two crossing wire ramps, a spinning disc, a third flipper and a Zap Saver kickback in the left outlane that fires a drained ball back out (lit each ball and by each catch); find a wild creature, battle it with ramp shots, catch it in the Catch Orb, and every third catch starts multiball (eight original creatures). **Shark Bay** (hard): short flippers, a shark toy patrolling the top (hit it three times to hook it, shoot its mouth for multiball), a Lifeguard post that pops up between the flippers at the start of each ball and during multiball, and a whirlpool lit by orbit shots that swallows the ball and spins it out somewhere new; three missions lead to the Hunt; a boat scoop gives mystery awards. Wooden cabinet, steel rails, chrome ball with live reflections, glowing lamps and an orange dot-matrix display | Night, Sunset |
| Stack Tower | 3D. A block slides back and forth over the tower; drop it with a tap or Space. Whatever hangs over the edge is sliced off and tumbles away; miss completely and it is over. Perfect drops snap exactly on top, and three in a row start growing the block back. The slide alternates direction and speeds up; the colours and sky shift as the tower grows | Pastel, Night |
| Brick Breaker | The 1976 arcade rules (the ball speeds up after the 4th and 12th hits and on reaching the upper rows, the paddle shrinks to half once the ball hits the top wall, where the ball lands on the paddle sets its angle), played faster and over ten levels. Level 1 is the classic eight-row wall; levels 2 to 10 each pick one of twelve layouts (pyramid, diamond, invader, heart, fortress, tunnels and more) at random, flipped at random, with special bricks that get more common each level: silver bricks that take two or three hits and crack, gold steel that never breaks, bombs that blow up their neighbours, and shining prize bricks that drop capsules (wide paddle, multi-ball, slow ball, fireball that ploughs through bricks, extra ball). Past level 10 the levels keep coming. Three balls | Arcade, Neon |
| Texas Hold'em | No-limit Texas Hold'em against two to five computer players, each with its own style (tight or loose, cautious or aggressive, sharp or sloppy); they judge their hands by playing out hundreds of possible finishes. Blinds, the dealer button, betting rounds before and after the flop, turn and river, minimum raises, all-ins and side pots all follow the real rules; blinds rise every eight hands. Win every chip at the table. Up to five people can share one Mac, with bots in the empty seats: when the turn passes to a person, a cover says "Pass the Mac to …" and hides everyone's cards until that person presses Enter | Green felt, Blue felt |
| Fruit Slicer | Swipe through fruit thrown up from below: watermelon, orange, apple, lemon, kiwi, peach, coconut and plum, all drawn in code with their own shapes and skins (dimpled citrus, striped melon, fuzzy kiwi, hairy coconut). Each splits into two halves showing the inside (citrus segments, melon seeds, an apple core, a peach stone), with juice splats, flying drops, a flash along the cut and soft shadows; the blade is a smooth glowing ribbon; three in one swipe is a combo. Classic: three dropped fruit or one bomb ends it. Timed: sixty seconds, bombs cost ten points | Wood, Night |
| Road Hopper | Hop forward through an endless voxel strip with a round-eared hamster. Every 30 to 45 rows the land changes zone, in a random order: Meadow, Town (pavements, lamp posts, hydrants, highways several lanes wide), Swamp (reeds, toadstools, murky rivers), Snowfields (pines, snowmen, ice floes) and Desert (cacti, rocks, lorries and racers). Roads carry mixed cars, long slow lorries or very fast sports cars; rivers carry logs, lily pads that stay still, turtles that dive under for a moment, or drifting ice; railways run one train or two close together. Coins, a train warning light, and a hawk for anyone who dawdles | Day, Night |
| Sky Defenders | The 1978 marching-alien rules with original alien designs: five rows of eleven march side to side and step down at the edges, speeding up as they fall; one shot of yours on screen at a time; up to three bombs; four shields that wear away pixel by pixel from both sides; 30, 20 and 10 points by row and a mystery ship worth 50 to 300 depending on your shot count; three lives, an extra one at 1,500; each new wave starts lower. After wave 1, each wave has a random formation (pyramid, V, diamond, checkerboard, twin blocks, stripes, fortress, arrow, scatter) and a random twist (fast march, bomb storm, armoured aliens that take two hits, sharpshooters, mystery-ship rush, and from wave 4 no shields), two twists from wave 5; shields are rebuilt each wave. Black screen with coloured bands like the cabinet's | Arcade, Neon |
| Mini Golf | 3D, with a course menu. **Classic**: nine holes, par 2 to 4 (a dogleg, an uphill slope, a windmill, a bunker, a water crossing, bumpers, a sliding bar). **Adventure**: nine harder holes with a split fairway, a pipe that carries the ball under a wall, a crater of humps with the cup in a dip, a drawbridge sliding across the water, a zig-zag with a boost pad, twin windmills, an island green, a pinball alley and a grand finale. **Course Builder**: paint your own holes on a grid (carpet, sand, water, slopes four ways, brick blocks), drop in the tee, the cup, bumpers and windmills; walls appear wherever the carpet ends, it tells you if the hole can't be played, suggests a par, and saves up to 18 holes per player to play one at a time or as your own course. Drag back to putt or aim with the keys; a fast ball lips out; eight strokes at most; full scorecard. Wooden rails, brick blocks, rippling water, flower beds, trees and bushes round the course, lamp posts at night | Summer, Floodlit |
| Fireball and Water Girl | Two players on one keyboard guide a fire hero (arrow keys) and a water hero (W A D) through fifty forest-temple levels to their own doors, picked from a tall level map that scrolls: three easier ones first, then medium levels, then thirty-nine hard ones (levels 12 to 50) built from the same pieces in longer, trickier towers, with lever gates, gates that need one hero to hold a button while the other passes, goo pits bridged by a partner, fans that only run once a lever is pulled, and four levels with no switches at all, just jumping. From level 13 on, each level opens from either of the two before it, so one hard level can be skipped. Every level is checked on each build by a scripted player that finishes it, both the normal way round and mirrored. Fireball is safe in lava, Water Girl in water, and green goo stops both. 45-degree slopes; coloured barriers and bridges worked by buttons (held down) and levers (pushed over); stone blocks to push; stone balls that roll down slopes onto buttons; planks hanging on chains that tip under your weight; pulley platforms (the heavier side goes down); fans that blow you up shafts; teamwork puzzles where one holds a button while the other gets through. Gems and three stars per level for finishing, every gem and beating the time. Each level is mirrored left to right half the time. Tests play every level through, mirrored too | Temple, Crystal |
| Galaga | The 1981 swooping-insect rules with original ship designs: forty enemies fly in along curved paths to a breathing formation, then peel off and dive at you. Hold Space to keep firing (two shots on screen at a time, as in the arcade). Commanders take two hits and can catch your fighter in a tractor beam; shoot the commander to free it and fly a twin fighter. Every fourth stage is a Challenging Stage with nobody firing back. Extra fighters at 20,000 and 70,000. Entry paths and dives change every game | Arcade, Deep space |
| Noodle Arena | A slither-style arena: eat glowing pellets to grow, hold Space or the mouse to boost (it costs length), and make computer noodles run into you. Fourteen rivals with random skill; the best ones cut in front of you. A leaderboard and a mini-map | Neon, Garden |
| Street Brawler | A one-on-one fighting game with six original fighters (Kai, Rosa, Brick, Zara, Volt, Tenzin), each with their own speed, power, toughness and two special moves (energy blast, rising strike, cyclone kick, shoulder rush, lightning). Simple controls: punch, kick and special buttons; hold towards the other fighter for heavy hits, hold back to block, special with up or down for the second special (the old joystick motions still work too). Standing, crouching and jumping attacks, blocking high and low, combos with a hit counter, knockdowns, best of three rounds with a 99-second clock. **Arcade** takes on the other five in a random order, each tougher than the last. **Versus** is two players on one keyboard. Cel-shaded fighters with faces, gis and belts; three animated stages (harbour at sunset with boats and gulls, a temple rooftop with lanterns and blossom, a neon street in the rain with reflections) and a crowd that jumps at a knockout | Dusk, Night |
| Rush Hour Cab | A 3D taxi game in the Crazy Taxi style, in a city laid out fresh every game: a glass-tower downtown, offices and shops with awnings, streets of houses with pitched roofs and gardens, car parks, parks with trees and plazas with fountains, ten landmarks in new places and ramps on different streets. Over a hundred cars (saloons, hatchbacks, SUVs, pickups, sports cars, vans and buses) stop at working traffic lights, and people walk the pavements and jump out of your way. Choose your car (Classic, Sports, Big or Electric cab, each with its own speed, pickup and grip), the time of day (day, sunset, night or a clock that moves), the weather (clear or rain, which makes the road wet and slippery) and the graphics level (Low to Ultra, or Auto). Stop inside a waiting person's ring (green is a short trip, red is across town), follow the green arrow to their landmark and stop in the column of light before their time runs out. Fares plus tips for jumps, near misses and drifts, with combos; fast drop-offs add time to the clock. Headlights and street lamps at night, drifting clouds, tyre smoke, a chase camera, a mini-map with traffic, licence grades from E to S | Bright colours, Film look |
| Hangman | Twelve categories of words (Animals, Countries, Cities of India and more) or Anything; the computer picks, or a friend types a secret word. Hints cost a guess | Pencil, Chalkboard |
| Block Blast | An 8x8 board and three pieces at a time, no rotating; fill rows or columns to clear them, with bonuses for several lines at once, combos and clearing the board. Endless, and carries on where you left off | Jewel, Light |
| Rock Paper Scissors | Best of 3, 5 or 7, or endless. Easy throws at random; Hard learns your habits. Or two players with hidden picks | Arena, Comic |
| Connect 4 | The 7 by 6 board; against the computer (Hard searches up to 12 moves ahead) or two players | Classic, Wooden |
| Battleship | The standard fleet of five on a 10 by 10 grid. Place your ships or let the app place them; Easy fires at random, Medium hunts then follows up hits, Hard works out where ships are most likely to be. Or two players with a cover screen between turns | Radar, Paper |

The characters in Pac-Man and the Dino game, and every car in Survival Race, are original designs drawn in the arcade style (a green muncher chased by four beetles; a baby triceratops), as are the maze layout, the playing cards' picture cards and every sound. Nothing is copied from the original games.

Every game comes out differently each time: Tetris shuffles its pieces, Minesweeper lays new mines, Snake puts each apple in a random spot, Sudoku sets a fresh puzzle, Blackjack shuffles a new shoe, the Dino obstacles come in a new order, frightened Pac-Man chasers wander at random, Hangman and Block Blast deal new words and pieces, Battleship hides the fleet somewhere new, Pong serves at a new angle, Survival Race builds a new arena with new rivals, Stack Tower starts in a new colour and direction, Brick Breaker serves from a new spot and angle and builds levels 2 to 10 from new layouts and brick mixes, Sky Defenders drops its bombs and sends its mystery ship differently, Hold'em shuffles and seats new opponents, Fruit Slicer throws new waves, Road Hopper builds a new strip with its zones in a new order, Mini Golf starts its windmills, sliders and drawbridge at a new point, Pinball starts on a random mission and skill-shot lane and no two plunges or slingshot kicks are quite the same, Fireball and Water Girl mirrors its levels, Galaga changes its flight paths, Noodle Arena spreads new food and rivals, Street Brawler's computer fighters vary their attacks and the Arcade order, Rush Hour Cab builds a new city, and the computer opponents vary their moves. Tests check this on every build.

"Tetris", "Pac-Man" and "Chrome" are trademarks of their owners (The Tetris Company, Bandai Namco and Google). This is a personal project for private use and is not for distribution.

**Players.** The first time the app opens it asks who is playing. Anyone can add themselves from the button at the bottom left, and switch to another player there. Each player has their own theme, sound setting, game looks, favourites and scores.

**High Scores** compares every player on the Mac, game by game.

**Settings** has light, dark or "Match my Mac", eight accent colours, sound on or off, the look for each game, and adding, renaming, recolouring or removing players.

Still to come, in Neil's order: Stack Tower, Breakout, Poker, Fruit Slicer, Crossy Road, Pinball Galaxy, Mini Golf, Fireboy and Watergirl, Space Invaders, Galaga, slither.io, Street Fighter II and Crazy Taxi. Then a Windows version and two-player over the same Wi-Fi.

## Installing

Download the latest `.dmg` from the [Releases page](https://github.com/neilsethia2/arcade/releases).

1. Open the DMG and drag **Safari Arcade** onto the **Applications** shortcut. If an older version is there, choose **Replace**.
2. Open **Safari Arcade** from Applications. macOS blocks it the first time because the build is not signed with a paid Apple developer certificate. To allow it, open **System Settings**, go to **Privacy & Security**, scroll down and click **Open Anyway** next to the Safari Arcade message.

From then on it opens like any other app. You need the **Open Anyway** step once for each new version you download.

If you prefer Terminal, this one command does the same as Open Anyway:

```
xattr -dr com.apple.quarantine "/Applications/Safari Arcade.app"
```

### Playing nearby (two to five Macs in the same room)

Twelve games can be played between Macs in the same room, each person on their own Mac, linked the way AirDrop links them. No Wi-Fi network or internet is needed, so it works at school, at home or on a train. Keep Wi-Fi and Bluetooth switched on (Wi-Fi doesn't have to be connected to anything) and stay within AirDrop range. Both Macs need the same version of Safari Arcade.

Pick the game's **Nearby** option. One Mac presses **Host a game**; the others press **Join a game** and pick it from the list. The host presses **Start** when everyone is in. The first time, macOS asks whether Safari Arcade may find devices on your local network: click Allow.

| Game | Macs | How it works |
|---|---|---|
| Tic Tac Toe, Connect 4, Dots and Boxes | 2 | Take turns; the host goes first and picks the board size for Dots |
| Rock Paper Scissors | 2 | Each picks in secret on their own Mac; the host picks the match length |
| Hangman | 2 | One Mac types a word only it can see, the other guesses; then you swap |
| Battleship | 2 | Each places their fleet in private on their own Mac, then you fire in turn |
| Blackjack | 2 to 4 | One dealer and one shoe for the table; everyone starts with 1,000 table chips (separate from your own saved chips) |
| Texas Hold'em | 2 to 5 | Your cards show only on your Mac; computer players fill any empty seats |
| Mini Golf | 2 to 4 | Take turns on each hole and watch each other's putts; one scorecard for everyone |
| Pong | 2 | Host is the left paddle, the other Mac the right |
| Street Brawler | 2 | Each picks a fighter on their own Mac |
| Fireball and Water Girl | 2 | Host is Fireball and picks the level; the other Mac is Water Girl. Stars are saved on both Macs |

How it keeps the Macs in step: in the turn-based games every move goes through the host, which passes it to every Mac in one order, and all the Macs share a random seed, so they all play the same game. In Pong, Street Brawler and Fireball and Water Girl the host runs the game and sends it to the other Mac about 50 to 60 times a second, and the other Mac sends back its keys. If a Mac leaves or goes out of range, everyone goes back to the lobby.

The games are tested on every build by playing them between two to three copies of the page linked by a stand-in for the Mac link. The Mac build also starts two copies of the real app and tries to link them; GitHub's build Macs may not allow that, so it is reported rather than required, and the real test is two Macs in a room.

### The menu bar icon

While Safari Arcade is running, a game controller icon sits in the menu bar at the top of the screen. Click it to open the arcade, jump straight into any game (grouped as on the home screen), or quit. Closing the arcade window, or pressing Command-Q, only puts the arcade away: the window and the Dock icon go, and the menu bar icon stays. To close the app completely, choose **Quit Safari Arcade** from the menu bar icon (do this before installing a new version). Logging out or shutting down closes it as usual. Tick **Open at Login** in the same menu to have the icon there every time the Mac starts. The Mac build checks this on every release: it closes the window, tries Command-Q, and fails if the app or its icon is gone.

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
4. launches the app twice with a test player. Both times the page must load without errors and save through the app, and the saved launch count must go from 1 to 2. On the second launch it opens each of the nine games and saves a picture of each.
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
