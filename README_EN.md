# 2048 · 智合

[![中文](https://img.shields.io/badge/lang-中文-red.svg)](README.md)

A 2048 puzzle game with an AI assistant. Built with modern ES6 modules, featuring a high-performance Expectimax search engine, adaptive algorithm selection, and a warm-textured responsive UI.

## Features

- **AI Assistant**: Expectimax search with bitboard optimization, transposition table, and chance sampling
- **Adaptive Algorithm**: Dynamically switches between Expectimax and Hybrid based on the board state
- **Adjustable Depth**: 1-8 levels with real-time stats (thinking time, nodes evaluated)
- **Smooth Animations**: Tile movement, merge, and spawn animations powered by CSS transitions
- **Continue After 2048**: Keep playing for 4096, 8192, and beyond with dedicated tile styles
- **Mobile Gestures**: Swipe on the board; the layout repositions itself on resize
- **Regression Tests**: Node tests for game rules, bitboard consistency, and AI search
- **Web Worker Ready**: The worker module (`ai-worker.js`) is callable and verified to return results
- **Warm Texture UI**: Wood-grain board + glassmorphism AI panel, responsive on desktop and mobile

## Project Structure

```
├── index.html           # Main entry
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
- **Algorithm**: Expectimax / MCTS / Hybrid / Adaptive
- **Search Depth**: 1-8 levels, adjustable in real-time
- **Continue**: After reaching 2048, click “Continue” to keep playing

## AI Algorithms

| Algorithm | Description |
|-----------|-------------|
| **Expectimax** | Expectimax search with bitboard acceleration, transposition table, and heuristic sampling. The strongest algorithm by default. |
| **MCTS** | Monte Carlo Tree Search (simplified random simulation version, capped simulation count) |
| **Hybrid** | Mixed strategy: deeper search for high-value boards, snake pattern maintenance |
| **Adaptive** | Dynamically selects Expectimax or Hybrid based on highest tile and empty cell count |

## Performance Optimizations

- **BitBoard**: 64-bit BigInt board representation. Move simulation uses a 65536-entry precomputed lookup table (O(1) per row). Cloning is just copying a single integer.
- **Transposition Table**: Caches board evaluations across search branches, with automatic cleanup at 20000 entries.
- **Full Search**: Removed the old absolute-score early-exit pruning (which made depth 5 search only ~40 nodes in practice). Depth 5 now usually reaches 2048 in self-play.
- **Move Ordering**: Right → down → left → up heuristic order.
- **Web Worker**: `runSearch()` in `multi-thread.js` can run the same Expectimax implementation off the main thread; the default flow stays synchronous to avoid async state races.

## Testing

```bash
npm test
```

Covers game rules (single merge per move, scoring, continue-after-2048, game-over detection), bitboard/GameCore consistency on random boards, and AI search (legal moves, depth-5/8 node-count regression, MCTS simulation cap, worker-unavailable fallback).

## License

GNU General Public License v3.0

See [LICENSE](LICENSE) for details.

---

[中文版 README](README.md)