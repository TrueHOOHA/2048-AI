import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameCore } from '../src/game/core.js';
import { GameAI } from '../src/ai/main.js';
import { runSearch } from '../src/ai/multi-thread.js';

function emptyGrid() {
    return Array.from({ length: 4 }, () => new Array(4).fill(0));
}

test('expectimax returns a legal move and searches a real tree', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = [
        [2, 4, 8, 16],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ];

    const ai = new GameAI(game);
    ai.setAlgorithm('expectimax');
    ai.setDepth(5);

    const direction = ai.expectimaxDecision(5, 0);
    assert.ok(direction !== null && direction >= 0 && direction <= 3, `direction=${direction}`);
    // 回归测试：曾经因为错误的剪枝阈值，depth 5 只搜索 ~40 个节点。
    assert.ok(ai.nodesEvaluated > 200, `nodes=${ai.nodesEvaluated}`);
});

test('deep search is not collapsed by the old pruning thresholds', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = [
        [2, 4, 8, 16],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ];

    const ai = new GameAI(game);
    ai.setAlgorithm('expectimax');
    ai.setDepth(8);

    const direction = ai.expectimaxDecision(8, 0);
    assert.ok(direction !== null && direction >= 0 && direction <= 3, `direction=${direction}`);
    // 旧版 depth 8 只有几十个节点（每个 max 层搜一个方向就 break）；
    // 修复后同一局面约 8000+ 节点。阈值留出评估器调整空间。
    assert.ok(ai.nodesEvaluated > 2000, `nodes=${ai.nodesEvaluated}`);
});

test('winning move is returned, then AI stops until continue', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 1024;
    game.grid.cells[1][0] = 1024;
    game.grid.cells[3][3] = 2;

    const ai = new GameAI(game);
    ai.setAlgorithm('expectimax');
    ai.setDepth(3);

    assert.equal(ai.makeOneMove(), 3);
    assert.equal(game.won, true);
    assert.equal(ai.makeOneMove(), null);
});

test('deep mode returns a legal move and reports the searched depth', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = [
        [2, 4, 8, 16],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ];

    const ai = new GameAI(game);
    ai.setAlgorithm('deep');
    ai.setDepth(5);

    const t0 = performance.now();
    const dir = ai.makeOneMove();
    const elapsed = performance.now() - t0;

    assert.ok(dir !== null && dir >= 0 && dir <= 3);
    assert.ok(ai.lastDepth >= 1, `lastDepth=${ai.lastDepth}`);
    assert.ok(elapsed < 2000, `elapsed=${elapsed}ms`);
});

test('adaptive mode handles a near-full endgame within its time budget', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = [
        [2, 4, 8, 16],
        [4, 8, 16, 32],
        [8, 16, 32, 64],
        [16, 32, 0, 0],
    ];

    const ai = new GameAI(game);
    ai.setAlgorithm('adaptive');
    ai.setDepth(5);

    const t0 = performance.now();
    const dir = ai.makeOneMove();
    const elapsed = performance.now() - t0;

    assert.ok(dir !== null && dir >= 0 && dir <= 3);
    assert.ok(ai.lastDepth >= 1, `lastDepth=${ai.lastDepth}`);
    // 限时搜索可能有波动，但必须远低于旧版 MCTS/无剪枝的秒级卡顿
    assert.ok(elapsed < 2000, `elapsed=${elapsed}ms`);
});

test('runSearch resolves instead of hanging when Worker is unavailable', async () => {
    const grid = Array.from({ length: 4 }, () => new Array(4).fill(0));
    grid[0][0] = 2;

    const result = await runSearch(grid, 3);
    assert.equal(result.direction, null);
    assert.ok(result.error);
});

test('decideMoveAsync falls back to sync search when Worker is unavailable', async () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = [
        [2, 4, 8, 16],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ];

    const ai = new GameAI(game);
    ai.setAlgorithm('deep');
    ai.setDepth(5);

    const dir = await ai.decideMoveAsync();
    assert.ok(dir !== null && dir >= 0 && dir <= 3);
    assert.ok(ai.lastDepth >= 1, `lastDepth=${ai.lastDepth}`);
});
