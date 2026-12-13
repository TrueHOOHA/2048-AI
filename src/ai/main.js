import { ExpectimaxAI } from './expectimax.js';
import { runSearch } from './multi-thread.js';

/**
 * 2048游戏AI主类
 * 提供三种模式：
 * - expectimax：固定深度，速度快、结果确定
 * - deep：在主深度上加深 2 层，带 300ms 限时
 * - adaptive：根据空格数动态加深残局，带 150/250ms 限时
 */
export class GameAI {
    constructor(game) {
        this.game = game;
        this.algorithm = 'adaptive';
        this.depth = 6;
        this.nodesEvaluated = 0;
        this.lastDepth = 0;
        this.expectimaxAI = new ExpectimaxAI(this.depth);
    }

    setAlgorithm(algorithm) {
        this.algorithm = algorithm;
        this.expectimaxAI.transpositionTable.clear();
    }

    setDepth(depth) {
        this.depth = Math.max(1, Math.min(8, depth));
        this.expectimaxAI.setDepth(this.depth);
    }

    /**
     * 执行一次AI移动（同步路径，测试/不支持 Worker 时使用）
     */
    makeOneMove() {
        if (this.game.isGameOver()) return null;

        const direction = this.decideMove();
        if (direction !== null) {
            const moved = this.game.move(direction);
            this.game.checkGameStatus();
            return moved ? direction : null;
        }
        return null;
    }

    /**
     * 只计算走法，不修改棋盘
     */
    decideMove() {
        const startTime = performance.now();
        this.nodesEvaluated = 0;

        let direction;
        switch (this.algorithm) {
            case 'deep':
                direction = this.deepDecision();
                break;
            case 'adaptive':
                direction = this.adaptiveDecision();
                break;
            case 'expectimax':
            default:
                // 安全阀：默认 6 层约 15ms；极端局面 250ms 后回退到已完成深度
                direction = this.expectimaxDecision(this.depth, 250);
                break;
        }

        this.updateStats(performance.now() - startTime);
        return direction;
    }

    /**
     * 只计算走法；Deep 模式优先走 Web Worker，避免阻塞主线程
     */
    async decideMoveAsync() {
        if (this.algorithm !== 'deep') {
            return this.decideMove();
        }

        const startTime = performance.now();
        const target = Math.min(this.depth + 2, 10);
        const result = await runSearch(this.game.getGrid(), target, { timeLimitMs: 120 });

        if (result.direction !== null && result.direction !== undefined) {
            this.nodesEvaluated = result.nodesEvaluated || 0;
            this.lastDepth = result.lastCompletedDepth || 0;
            this.updateStats(performance.now() - startTime);
            return result.direction;
        }

        // Worker 不可用或出错：退回同步搜索（同样有限时）
        return this.decideMove();
    }

    /**
     * 固定深度搜索（无时间限制）
     */
    expectimaxDecision(depth = this.depth, timeLimitMs = 0) {
        const searchDepth = Math.max(1, Math.min(20, depth));
        this.expectimaxAI.nodesEvaluated = 0;
        const dir = this.expectimaxAI.getBestMove(this.game, searchDepth, { timeLimitMs });
        this.nodesEvaluated = this.expectimaxAI.nodesEvaluated;
        this.lastDepth = this.expectimaxAI.lastCompletedDepth;
        return dir;
    }

    /**
     * Deep：在主深度上 +2，120ms 限时迭代加深，防止个别局面搜索爆炸
     */
    deepDecision() {
        return this.expectimaxDecision(Math.min(this.depth + 2, 10), 120);
    }

    /**
     * 自适应：平时用固定深度，只在只剩 1-2 个空格时加深收尾
     * （残局搜索树很小，加深成本低；限时只作为安全阀）
     */
    adaptiveDecision() {
        const grid = this.game.getGrid();
        const empty = this.countEmpty(grid);

        if (empty > 2) {
            return this.expectimaxDecision(this.depth, 250);
        }

        const target = this.depth + (empty === 2 ? 2 : 3);
        return this.expectimaxDecision(Math.min(target, 12), 80);
    }

    countEmpty(grid) {
        let empty = 0;
        for (let x = 0; x < 4; x++) {
            for (let y = 0; y < 4; y++) {
                if (grid[x][y] === 0) empty++;
            }
        }
        return empty;
    }

    /**
     * 更新算法显示
     */
    updateAlgorithmDisplay(algorithm) {
        if (typeof document === 'undefined') return;
        const element = document.getElementById('current-algorithm');
        if (element) {
            const names = {
                'expectimax': 'ExpectiMax (快速)',
                'deep': 'Deep (深度搜索)',
                'adaptive': '自适应 (残局加深)'
            };
            element.textContent = names[algorithm] || algorithm;
        }
    }

    /**
     * 更新统计信息
     */
    updateStats(timeElapsed) {
        if (typeof document === 'undefined') return;
        const timeElement = document.getElementById('ai-time');
        const nodesElement = document.getElementById('nodes-evaluated');
        const depthElement = document.getElementById('search-depth');

        if (timeElement) {
            timeElement.textContent = timeElapsed < 10
                ? timeElapsed.toFixed(1)
                : Math.round(timeElapsed);
        }
        if (nodesElement) {
            nodesElement.textContent = this.nodesEvaluated;
        }
        if (depthElement) {
            depthElement.textContent = this.lastDepth;
        }
    }
}
