import './setup.mjs';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GameCore } from '../src/game/core.js';

beforeEach(() => {
    localStorage.clear();
});

function emptyGrid() {
    return Array.from({ length: 4 }, () => new Array(4).fill(0));
}

test('reset creates two tiles and zero score', () => {
    const game = new GameCore();
    game.reset();
    const values = game.getGrid().flat();
    assert.equal(values.filter(v => v !== 0).length, 2);
    assert.equal(game.getScore(), 0);
    assert.equal(game.isGameOver(), false);
});

test('slideLine merges each pair only once', () => {
    const game = new GameCore();
    assert.deepEqual(game.slideLine([2, 2, 2, 2]), [4, 4, 0, 0]);
    assert.equal(game.getScore(), 8);

    const game2 = new GameCore();
    assert.deepEqual(game2.slideLine([4, 4, 8, 8]), [8, 16, 0, 0]);
    assert.equal(game2.getScore(), 24);
});

test('a new merged tile cannot merge again in the same move', () => {
    const game = new GameCore();
    assert.deepEqual(game.slideLine([4, 4, 8, 0]), [8, 8, 0, 0]);
});

test('move updates score and inserts exactly one new tile', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 2;
    game.grid.cells[1][0] = 2;
    game.grid.cells[3][3] = 8;

    assert.equal(game.move(3), true);
    const grid = game.getGrid();
    const values = grid.flat().filter(v => v !== 0);
    assert.equal(game.getScore(), 4);
    assert.equal(grid[0][0], 4);
    assert.equal(grid[0][3], 8);
    // 4 + 8 + 一个随机新方块
    assert.equal(values.length, 3);
});

test('reaching 2048 blocks moves until the player continues', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 1024;
    game.grid.cells[1][0] = 1024;
    game.grid.cells[3][3] = 2;

    assert.equal(game.move(3), true);
    assert.equal(game.won, true);
    assert.equal(game.isGameOver(), true);
    assert.equal(game.checkGameStatus(), 'won');

    const before = game.getGrid();
    assert.equal(game.move(1), false);
    assert.deepEqual(game.getGrid(), before);

    game.continueAfterWin();
    assert.equal(game.isGameOver(), false);
    assert.equal(game.checkGameStatus(), 'playing');
    assert.equal(game.move(2), true);
});

test('full checkerboard is game over', () => {
    const game = new GameCore();
    game.grid.cells = [
        [2, 4, 2, 4],
        [4, 2, 4, 2],
        [2, 4, 2, 4],
        [4, 2, 4, 2],
    ];
    assert.equal(game.hasAvailableMoves(), false);
    assert.equal(game.checkGameStatus(), 'over');
    assert.equal(game.over, true);
});

test('a full board with an adjacent pair still has moves', () => {
    const game = new GameCore();
    game.grid.cells = [
        [2, 2, 4, 8],
        [4, 8, 16, 32],
        [8, 16, 32, 64],
        [16, 32, 64, 128],
    ];
    assert.equal(game.hasAvailableMoves(), true);
    assert.equal(game.checkGameStatus(), 'playing');
});

test('reset clears win and game-over state', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 1024;
    game.grid.cells[1][0] = 1024;
    game.move(3);
    assert.equal(game.won, true);

    game.reset();
    assert.equal(game.won, false);
    assert.equal(game.keepPlaying, false);
    assert.equal(game.over, false);
    assert.equal(game.isGameOver(), false);
});

test('undo restores the previous grid and score', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 2;
    game.grid.cells[1][0] = 2;

    const before = game.getGrid();
    assert.equal(game.move(3), true);
    assert.equal(game.getScore(), 4);
    assert.equal(game.canUndo(), true);

    assert.equal(game.undo(), true);
    assert.deepEqual(game.getGrid(), before);
    assert.equal(game.getScore(), 0);
    assert.equal(game.canUndo(), false);
    assert.equal(game.undo(), false);
});

test('saved game is restored by a fresh GameCore', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 2;
    game.grid.cells[1][0] = 2;
    game.grid.cells[3][3] = 8;
    game.move(3);

    const restored = new GameCore();
    assert.equal(restored.loadSaved(), true);
    assert.deepEqual(restored.getGrid(), game.getGrid());
    assert.equal(restored.getScore(), game.getScore());
    assert.equal(restored.won, game.won);
    assert.equal(restored.canUndo(), false);
});

test('corrupt saved game is rejected', () => {
    localStorage.setItem('savedGame', '{"version":1,"cells":[[1]],"score":0}');
    const game = new GameCore();
    assert.equal(game.loadSaved(), false);

    localStorage.setItem('savedGame', 'not-json');
    assert.equal(game.loadSaved(), false);
});

test('undo can revert a winning move and resume play', () => {
    const game = new GameCore();
    game.reset();
    game.grid.cells = emptyGrid();
    game.grid.cells[0][0] = 1024;
    game.grid.cells[1][0] = 1024;
    game.grid.cells[3][3] = 2;

    assert.equal(game.move(3), true);
    assert.equal(game.won, true);
    assert.equal(game.isGameOver(), true);

    assert.equal(game.undo(), true);
    assert.equal(game.won, false);
    assert.equal(game.isGameOver(), false);
    assert.equal(game.move(2), true);
});
