/**
 * AI Worker — 在独立线程中运行 Expectimax 搜索
 * 复用主线程的 ExpectimaxAI，避免两套搜索逻辑逐渐不一致。
 */
import { ExpectimaxAI } from './expectimax.js';

self.onmessage = function (e) {
    const { taskId, grid, depth } = e.data || {};
    try {
        const ai = new ExpectimaxAI(depth);
        // 这里只需要一个提供 getGrid() 的“游戏对象”，无需完整 GameCore
        const direction = ai.getBestMove({ getGrid: () => grid }, depth);
        self.postMessage({ taskId, direction, nodesEvaluated: ai.nodesEvaluated });
    } catch (err) {
        self.postMessage({
            taskId,
            direction: null,
            nodesEvaluated: 0,
            error: String(err && err.message ? err.message : err)
        });
    }
};
