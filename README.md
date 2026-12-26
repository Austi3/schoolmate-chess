# <img src="logo.svg" width="96" alt=""> Schoolmate

**Learn from your own chess games.**

Load the openings you're learning and your chess.com games. Stockfish finds your mistakes, and you practice them as puzzles.

![The board in review mode, with move icons and an evaluation bar](docs/screenshot.png)

## What it does

- **Loads your chess.com games** from a username, and picks up your latest games by itself when you come back to the page. No login or API key. You can also paste or upload PGN files.
- **Has 1,400 openings built in.** Pick the ones you're studying and the color you play, and focus on just those games.
- **Names the opening in every game,** including what you chose, what your opponent answered with, and how long you both stayed in known theory.
- **Shows your record** by opening, and against each thing opponents play.
- **Tracks exact lines** if you want: type them or import a PGN, variations included, and see who left the line first.
- **Turns your mistakes into puzzles.** Try a better move, get a hint, or see how your opponent would punish yours.
- **Lets you review any game** with move icons, an evaluation bar, captured pieces and the best move. You can play out moves for both sides.
- **Plays Stockfish from any position,** through to the end of the game.
- **Covers the whole game.** Filter mistakes by the first 12 moves, middlegame or endgame.
- **Recommends what to practice:** your weakest opening, pieces you left to be taken, and checkmates you missed.
- **Has an opening explorer.** Save the openings you're learning, then have a line guide you move by move, play itself out, or jump to the end. Pick an opening for White and one for Black, choose a named variation, play them against each other, and see the next moves with your own record on each.
- **Shows both clocks** as you review, with the time each move cost or gained.
- **Names the opening live** as you move pieces, and shows the move that went off book.
- **Finds any game** by opponent, opening, date, result, color or time control, and lets you hide the ones you don't want to see.
- **Keeps your favorite games** a tap away.
- **Saves and shares moments.** Keep your best moves, or send any position as a link. A friend can try to find your move or watch it play out. The whole position travels in the link, so nothing is uploaded.
- **Dark by default,** with a light option in settings.
- **Copies your mistakes as text** you can paste into any AI chat to talk them through.

Analysis runs in your browser. Your username goes to chess.com to fetch your games. Analyzed games, lines and puzzle progress are saved in that browser only.

## Run it

There is nothing to build. The page has to be served over http, because browsers won't start the engine from a file opened directly.

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

To host it free on GitHub Pages: **Settings > Pages > Deploy from a branch**, then pick `main` and `/ (root)`.

Once it is hosted, open it on a phone and choose **Add to Home Screen** to use it like an app, full screen with its own icon.

## Exact lines (optional)

One line each: a name, your color, then the moves.

```
Vienna, white: 1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. Nf3
Accelerated Dragon, black: 1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 g6
```

Openings and lines are matched by position, so transpositions work.

## How moves are rated

Every position is searched to depth 12, and your likely mistakes are rechecked at depth 17. Ratings use the drop in winning chances. These are this project's own rules, so they won't always match chess.com.

| Rating | Meaning |
| --- | --- |
| Brilliant | A sacrifice that holds up |
| Great | The best answer right after an opponent's slip |
| Best | Stockfish's top move |
| Excellent, Good | Loses up to 2%, or up to 5% |
| Book | Known opening theory, or one of your lines |
| Inaccuracy, Mistake, Blunder | Loses at least 5%, 10% or 15% |
| Miss | Lets an opponent's slip go |

Moves in your saved lines are never marked as mistakes, so a wrong line won't be caught.

## Files

- `index.html`, `style.css`, `logo.svg`, `icon.svg`: the page
- `js/app.js`: everything the page does
- `js/eco-data.js`: opening names and positions
- `vendor/`: Stockfish and chess.js, unmodified

## Credits and license

- [stockfish.js 10.0.2](https://github.com/niklasf/stockfish.js) by Niklas Fiekas, built from [Stockfish](https://github.com/official-stockfish/Stockfish). GPL v3.
- [Lichess chess-openings](https://github.com/lichess-org/chess-openings) for opening names. CC0.
- Chess pieces by Colin M.L. Burnett, from [chessground](https://github.com/lichess-org/chessground). GPL v3.
- [chess.js 0.10.3](https://github.com/jhlywa/chess.js) by Jeff Hlywa. BSD 2-Clause.

This project is licensed under the GPL v3. See `LICENSE`.

Not affiliated with chess.com or Lichess.
