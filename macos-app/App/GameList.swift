// Written by src/games/gameList.test.ts from src/games/meta.ts. Don't edit by hand:
// run  UPDATE_GAME_LIST=1 npx vitest run src/games/gameList.test.ts  instead.

struct GameEntry: Identifiable {
    let id: String
    let name: String
}

struct GameShelf: Identifiable {
    let title: String
    let games: [GameEntry]
    var id: String { title }
}

enum GameList {
    static let shelves: [GameShelf] = [
        GameShelf(title: "Arcade classics", games: [
            GameEntry(id: "blocks", name: "Tetris"),
            GameEntry(id: "snake", name: "Snake"),
            GameEntry(id: "pacman", name: "Pac-Man"),
            GameEntry(id: "dino", name: "Chrome Dino"),
            GameEntry(id: "pong", name: "Pong"),
            GameEntry(id: "survival", name: "Survival Race"),
            GameEntry(id: "pinball", name: "Pinball"),
            GameEntry(id: "stack", name: "Stack Tower"),
            GameEntry(id: "bricks", name: "Brick Breaker"),
            GameEntry(id: "fruit", name: "Fruit Slicer"),
            GameEntry(id: "hopper", name: "Road Hopper"),
            GameEntry(id: "golf", name: "Mini Golf"),
            GameEntry(id: "defenders", name: "Sky Defenders"),
            GameEntry(id: "ember", name: "Fireball and Water Girl"),
            GameEntry(id: "swarm", name: "Galaga"),
            GameEntry(id: "noodle", name: "Noodle Arena"),
            GameEntry(id: "brawler", name: "Street Brawler"),
            GameEntry(id: "cab", name: "Rush Hour Cab"),
        ]),
        GameShelf(title: "Puzzles", games: [
            GameEntry(id: "minesweeper", name: "Minesweeper"),
            GameEntry(id: "sudoku", name: "Sudoku"),
            GameEntry(id: "hangman", name: "Hangman"),
            GameEntry(id: "blockblast", name: "Block Blast"),
        ]),
        GameShelf(title: "Board and card games", games: [
            GameEntry(id: "tictactoe", name: "Tic Tac Toe"),
            GameEntry(id: "dots", name: "Dots and Boxes"),
            GameEntry(id: "blackjack", name: "Blackjack"),
            GameEntry(id: "rps", name: "Rock Paper Scissors"),
            GameEntry(id: "connect4", name: "Connect 4"),
            GameEntry(id: "battleship", name: "Battleship"),
            GameEntry(id: "poker", name: "Texas Hold'em"),
        ]),
    ]
}
