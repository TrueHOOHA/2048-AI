import { Evaluator } from './evaluator.js';
import { gridToBB, bbToGridInto, move, getEmptyCells, hasAvailableMoves } from './bitboard.js';

// 死局分值：必须低于任何正常评估值，搜索才会主动避开死路
const TERMINAL_SCORE = -1e12;
const SEARCH_ABORTED = Symbol('search-aborted');
const TIME_CHECK_MASK = 1023;

export class ExpectimaxAI {
    constructor(depth = 5, options = {}) {
        this.depth = depth;
        this.evaluator = new Evaluator();
        this.nodesEvaluated = 0;
        this.transpositionTable = new Map();
        this.maxTableSize = options.maxTableSize ?? 20000;
        this.sampleSize = options.sampleSize ?? 3;
        this.moveOrder = [1, 2, 3, 0];
        this.deadline = null;
        this.lastCompletedDepth = 0;
        // 叶子评估复用一个 grid，避免高频分配
        this.scratchGrid = Array.from({ length: 4 }, () => new Array(4).fill(0));
    }

    setDepth(depth) {
        this.depth = depth;
    }

    evaluateBB(bb) {
        return this.evaluator.evaluate(bbToGridInto(bb, this.scratchGrid));
    }

    getBestMove(game, depth = this.depth, options = {}) {
        const grid = game.getGrid();
        const bb = gridToBB(grid);
        const maxDepth = Math.max(1, Math.min(20, depth));
        const timeLimitMs = options.timeLimitMs ?? 0;

        this.nodesEvaluated = 0;
        this.lastCompletedDepth = 0;

        // 固定深度：保持确定性（测试/离线分析使用）
        if (!timeLimitMs) {
            this.deadline = null;
            const result = this.searchRoot(bb, maxDepth);
            this.lastCompletedDepth = maxDepth;
            return result.bestDirection;
        }

        // 限时迭代加深：先完成浅层，超时就用上一层的最佳走法
        this.deadline = performance.now() + timeLimitMs;
        let bestDirection = null;
        try {
            for (let d = 1; d <= maxDepth; d++) {
                let result;
                try {
                    result = this.searchRoot(bb, d);
                } catch (err) {
                    if (err === SEARCH_ABORTED) break;
                    throw err;
                }
                if (result.bestDirection !== null) {
                    bestDirection = result.bestDirection;
                    this.lastCompletedDepth = d;
                }
                if (performance.now() >= this.deadline) break;
            }
        } finally {
            this.deadline = null;
        }

        // 时间极限下连 depth 1 都没完成时的兜底
        return bestDirection !== null ? bestDirection : this.firstLegalMove(bb);
    }

    searchRoot(bb, depth) {
        let bestScore = -Infinity;
        let bestDirection = null;

        for (const direction of this.moveOrder) {
            const result = move(bb, direction);
            if (result.moved) {
                const score = this.expectimax(result.bb, depth - 1, false) + result.scoreDelta;
                if (score > bestScore) {
                    bestScore = score;
                    bestDirection = direction;
                }
            }
        }
        return { bestScore, bestDirection };
    }

    firstLegalMove(bb) {
        for (const direction of this.moveOrder) {
            if (move(bb, direction).moved) return direction;
        }
        return null;
    }

    expectimax(bb, depth, isMaxPlayer) {
        this.nodesEvaluated++;
        if (this.deadline !== null &&
            (this.nodesEvaluated & TIME_CHECK_MASK) === 0 &&
            performance.now() > this.deadline) {
            throw SEARCH_ABORTED;
        }

        // 深度优先到达叶子
        if (depth === 0) {
            return this.evaluateBB(bb);
        }

        const gridKey = bb.toString() + ":" + depth + (isMaxPlayer ? "m" : "c");
        if (this.transpositionTable.has(gridKey)) {
            return this.transpositionTable.get(gridKey);
        }

        let score;

        if (isMaxPlayer) {
            let bestScore = -Infinity;
            for (const direction of this.moveOrder) {
                const result = move(bb, direction);
                if (result.moved) {
                    const moveScore = this.expectimax(result.bb, depth - 1, false) + result.scoreDelta;
                    bestScore = Math.max(bestScore, moveScore);
                }
            }
            // 没有任何合法移动 = 死局，不能用评估值冒充（否则 AI 会主动走进死路）
            score = bestScore === -Infinity ? TERMINAL_SCORE : bestScore;
        } else {
            const availablePositions = getEmptyCells(bb);
            if (availablePositions.length === 0) {
                score = hasAvailableMoves(bb) ? this.evaluateBB(bb) : TERMINAL_SCORE;
            } else {
                let totalScore = 0;
                const sampleSize = Math.min(this.sampleSize, availablePositions.length);
                const selectedPositions = this.selectPositionsForSampling(availablePositions, bb, sampleSize);
                const lastEmpty = availablePositions.length === 1;

                for (const pos of selectedPositions) {
                    const shift = 4 * (pos.x + 4 * pos.y);
                    const bbWith2 = bb | (1n << BigInt(shift));
                    const bbWith4 = bb | (2n << BigInt(shift));
                    // 棋盘只剩一个空位时，新方块可能直接填满并形成死局
                    const score2Alive = !lastEmpty || hasAvailableMoves(bbWith2);
                    const score4Alive = !lastEmpty || hasAvailableMoves(bbWith4);
                    totalScore += 0.9 * (score2Alive ? this.expectimax(bbWith2, depth - 1, true) : TERMINAL_SCORE);
                    totalScore += 0.1 * (score4Alive ? this.expectimax(bbWith4, depth - 1, true) : TERMINAL_SCORE);
                }
                score = totalScore / selectedPositions.length;
            }
        }

        if (this.transpositionTable.size >= this.maxTableSize) {
            let cleared = 0;
            for (const key of this.transpositionTable.keys()) {
                this.transpositionTable.delete(key);
                if (++cleared >= this.maxTableSize / 2) break;
            }
        }
        this.transpositionTable.set(gridKey, score);
        return score;
    }

    selectPositionsForSampling(positions, bb, sampleSize) {
        if (positions.length <= sampleSize) return positions;

        const positionScores = positions.map(pos => {
            let adjacentSum = 0;
            let adjacentCount = 0;
            const dirs = [{x: 1, y: 0}, {x: -1, y: 0}, {x: 0, y: 1}, {x: 0, y: -1}];

            for (const dir of dirs) {
                const nx = pos.x + dir.x, ny = pos.y + dir.y;
                if (nx >= 0 && nx < 4 && ny >= 0 && ny < 4) {
                    const shift = 4 * (nx + 4 * ny);
                    const v = Number((bb >> BigInt(shift)) & 0xFn);
                    if (v > 0) { adjacentSum += v; adjacentCount++; }
                }
            }

            const edgeBonus = (pos.x === 0 || pos.x === 3 || pos.y === 0 || pos.y === 3) ? 2 : 0;
            const cornerBonus = ((pos.x === 0 || pos.x === 3) && (pos.y === 0 || pos.y === 3)) ? 3 : 0;

            return {
                pos,
                score: (adjacentCount > 0 ? adjacentSum / adjacentCount : 0) + edgeBonus + cornerBonus
            };
        });

        positionScores.sort((a, b) => b.score - a.score);
        return positionScores.slice(0, sampleSize).map(item => item.pos);
    }
}