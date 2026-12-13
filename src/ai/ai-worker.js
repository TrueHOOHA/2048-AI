/**
 * AI Worker — 在独立线程中运行 Expectimax 搜索
 * 复用主线程的 ExpectimaxAI，避免两套搜索逻辑逐渐不一致。
 */
import { ExpectimaxAI } from './expectimax.js';

// 跨任务复用转置表；键里带 depth，切换深度不会串值
const searcher = new ExpectimaxAI(6, { maxTableSize: 40000 });

self.onmessage = function (e) {
    const { taskId, grid, depth, timeLimitMs } = e.data || {};
    try {
        const direction = searcher.getBestMove(
            { getGrid: () => grid },
            depth,
            { timeLimitMs: timeLimitMs || 0 }
        );
        self.postMessage({
            taskId,
            direction,
            nodesEvaluated: searcher.nodesEvaluated,
            lastCompletedDepth: searcher.lastCompletedDepth
        });
    } catch (err) {
        self.postMessage({
            taskId,
            direction: null,
            nodesEvaluated: 0,
            lastCompletedDepth: 0,
            error: String(err && err.message ? err.message : err)
        });
    }
};
