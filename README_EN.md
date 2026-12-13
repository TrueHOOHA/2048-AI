# 2048 · 智合

[![中文](https://img.shields.io/badge/lang-中文-red.svg)](README.md)

A 2048 puzzle game with an AI assistant. Built with modern ES6 modules, featuring a high-performance Expectimax search engine, adaptive algorithm selection, and a warm-textured responsive UI.

## Features

- **AI Assistant**: Expectimax with time-budgeted iterative deepening; default depth 6
- **Three Modes**: Standard (fast) / Deep (iterative deepening) / Adaptive (endgame boost)
- **Adjustable Depth**: 1-8 levels with real-time stats (time, completed depth, nodes)
- **Smooth Animations**: Tile movement, merge, and spawn animations powered by CSS transitions
- **Continue After 2048**: Keep playing for 4096, 8192, and beyond with dedicated tile styles
- **Autosave / Undo**: Refresh keeps the current game; undo via button or Ctrl/Cmd+Z (undo history is per page load)
- **Mobile Gestures**: Swipe on the board; the layout repositions itself on resize
- **Regression Tests**: Node tests for rules, autosave/undo, bitboard consistency, and AI search
- **Deep Background Search**: Deep mode runs in a Web Worker so slow searches do not freeze the UI
- **Warm Texture UI**: Wood-grain board + glassmorphism AI panel, responsive on desktop and mobile

## Project Structure

```
├── index.html           # Main entry
├── 2048.html            # Legacy URL, redirects to index.html
├── style.css            # Styles
├── src/
│   ├── main.js          # Controller: coordinates game/AI/UI
│   ├── game/
│   │   ├── grid.js      # Grid data structure
│   │   └── core.js      # Game logic (move, merge, win/lose)
│   ├── ai/
│   │   ├── bitboard.js      # BitBoard core (64-bit BigInt + LUT)
│   │   ├── evaluator.js     # Board evaluator (weight matrix)
│   │   ├── expectimax.js    # Expectimax search (transposition table + sampling)
│   │   ├── main.js          # AI controller (algorithm selection)
│   │   ├── multi-thread.js  # Web Worker manager
│   │   └── ai-worker.js     # Background search (reuses ExpectimaxAI)
│   └── ui/
│       └── renderer.js  # Renderer (tile animations + score)
├── tests/               # Node regression tests
├── .github/workflows/   # CI: npm test on Node 20/22
└── package.json
```

## Getting Started

```bash
npm install
npx http-server -c-1
npm test
```

Then open `http://localhost:8080` in your browser (ES modules require a local server, `file://` won't work).

### Controls

- **Arrow keys** or **WASD**: Manual tile movement
- **Swipe** (mobile): Drag up/down/left/right on the board
- **AI Step**: Let the AI calculate the best move
- **Auto Play**: Continuous AI gameplay (stops on game over; a player key takes over)
- **Algorithm**: Standard ExpectiMax / Deep search / Adaptive (recommended)
- **Base Depth**: 1-8 levels, default 6 (Deep/adaptive modes search deeper on top of this)
- **Undo**: Button or Ctrl/Cmd+Z
- **Autosave**: Saved after every move; refresh restores the board
- **Continue**: After reaching 2048, click “Continue” to keep playing

## AI Algorithms

| Algorithm | Description |
|-----------|-------------|
| **Standard ExpectiMax** | Fixed depth with a 250ms safety cap, fast; default depth 6 |
| **Deep** | Base depth +2 with a 120ms iterative-deepening cap; stronger endgame, slower |
| **Adaptive** | Fixed depth normally, deeper only in the last 1-2 empty cells; recommended |

All modes share a terminal-state penalty: the search avoids branches that end with no legal moves instead of treating them as ordinary positions.

## Performance Optimizations

- **BitBoard**: 64-bit BigInt board representation. Move simulation uses a 65536-entry precomputed lookup table (O(1) per row). Cloning is just copying a single integer.
- **Transposition Table**: Caches board evaluations across search branches, with automatic cleanup at 20000 entries.
- **Terminal Penalty**: Leaf/chance nodes that have no legal moves return `-1e12`, so the AI actively avoids dead ends. In an 8-game comparison this raised the depth-5 4096 rate from 0/8 to 4/8.
- **Iterative Deepening + Time Budget**: Deep/adaptive modes finish a shallower search first and fall back to the last completed depth before a deadline, preventing pathological search explosions.
- **Default Depth 6**: 23/24 self-play games reached 2048 and 7/24 reached 4096, at ~7-15ms per move.
- **Web Worker**: Deep mode searches in a background thread via `multi-thread.js`; the UI stays responsive during the search. Standard/adaptive modes stay synchronous (usually <20ms per move).

## Testing

```bash
npm test
```

Covers game rules (single merge per move, scoring, continue-after-2048, game-over detection), autosave/load with corrupt-save rejection, undo, bitboard/GameCore consistency on random boards, and AI search (legal moves, depth-5/8 node-count regression, Deep/adaptive modes, worker-unavailable fallback).

## License

GNU General Public License v3.0

See [LICENSE](LICENSE) for details.

---

[中文版 README](README.md)