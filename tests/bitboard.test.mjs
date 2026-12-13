import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameCore } from '../src/game/core.js';
import { gridToBB, bbToGrid, move, hasAvailableMoves } from '../src/ai/bitboard.js';

// 固定种子的伪随机，保证测试可复现
function createRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

const VALUES = [0, 2, 4, 8, 16, 32, 64, 128, 256];
const core = new GameCore();

test('bitboard move matches GameCore.simulateMove on random boards', () => {
    const random = createRandom(2048);
    for (let t = 0; t < 2000; t++) {
        const grid = Array.from({ length: 4 }, () =>
            Array.from({ length: 4 }, () =>
                VALUES[Math.floor(random() * VALUES.length)]
            )
        );

        for (let direction = 0; direction < 4; direction++) {
            const expected = core.simulateMove(grid, direction);
            const actual = move(gridToBB(grid), direction);

            assert.equal(actual.moved, expected.moved,
                `moved mismatch dir=${direction} grid=${JSON.stringify(grid)}`);
            assert.equal(actual.scoreDelta, expected.scoreDelta,
                `score mismatch dir=${direction} grid=${JSON.stringify(grid)}`);
            assert.deepEqual(bbToGrid(actual.bb), expected.grid,
                `grid mismatch dir=${direction} grid=${JSON.stringify(grid)}`);
        }
    }
});

test('hasAvailableMoves is consistent with GameCore on random boards', () => {
    const random = createRandom(7);
    for (let t = 0; t < 1000; t++) {
        const grid = Array.from({ length: 4 }, () =>
            Array.from({ length: 4 }, () =>
                VALUES[Math.floor(random() * VALUES.length)]
            )
        );

        const full = grid.every(column => column.every(v => v !== 0));
        let expected = !full;
        if (full) {
            for (let x = 0; x < 4 && !expected; x++) {
                for (let y = 0; y < 4 && !expected; y++) {
                    if (x < 3 && grid[x][y] === grid[x + 1][y]) expected = true;
                    if (y < 3 && grid[x][y] === grid[x][y + 1]) expected = true;
                }
            }
        }

        assert.equal(hasAvailableMoves(gridToBB(grid)), expected,
            `grid=${JSON.stringify(grid)}`);
    }
});

test('tiles above 32768 are clamped instead of corrupting neighboring cells', () => {
    const grid = Array.from({ length: 4 }, () => new Array(4).fill(0));
    grid[0][0] = 65536;
    grid[1][0] = 2;
    grid[0][1] = 4;

    const decoded = bbToGrid(gridToBB(grid));
    assert.equal(decoded[0][0], 32768);
    assert.equal(decoded[1][0], 2);
    assert.equal(decoded[0][1], 4);
});

test('merging two max-exponent tiles stays inside its cell', () => {
    const grid = Array.from({ length: 4 }, () => new Array(4).fill(0));
    grid[0][0] = 32768;
    grid[1][0] = 32768;

    const result = move(gridToBB(grid), 3);
    const decoded = bbToGrid(result.bb);
    assert.equal(decoded[0][0], 32768);
    assert.equal(decoded[1][0], 0);
    assert.equal(decoded[2][0], 0);
    assert.equal(decoded[3][0], 0);
});
