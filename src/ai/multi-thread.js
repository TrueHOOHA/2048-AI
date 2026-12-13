/**
 * 多线程 AI 搜索 — 通过 Web Worker 在后台线程运行 Expectimax
 */
let worker = null;
let taskId = 0;
const pending = new Map();
const SEARCH_TIMEOUT = 15000;

function settle(id, result) {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(result);
}

function resetWorker() {
    if (worker) {
        worker.terminate();
        worker = null;
    }
    for (const [id] of pending) {
        settle(id, { direction: null, nodesEvaluated: 0, error: 'worker reset' });
    }
}

function getWorker() {
    if (worker) return worker;
    if (typeof Worker === 'undefined') {
        throw new Error('Web Worker not supported');
    }
    // 用 import.meta.url 解析，页面部署在子路径时也能找到 worker
    worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = function(e) {
        const { taskId: id, direction, nodesEvaluated, lastCompletedDepth, error } = e.data || {};
        settle(id, { direction, nodesEvaluated, lastCompletedDepth, error });
    };
    // worker 内部未捕获异常或消息反序列化失败：所有等待中的任务立即失败
    worker.onerror = function(err) {
        for (const [id] of pending) {
            settle(id, { direction: null, nodesEvaluated: 0, error: err.message || 'worker error' });
        }
        resetWorker();
    };
    worker.onmessageerror = function() {
        for (const [id] of pending) {
            settle(id, { direction: null, nodesEvaluated: 0, error: 'worker message error' });
        }
        resetWorker();
    };
    return worker;
}

/**
 * 在 worker 线程中运行 AI 搜索
 * @param {number[][]} grid - 当前棋盘 (grid[x][y])
 * @param {number} depth - 搜索深度上限
 * @param {{timeLimitMs?: number}} [options] - 限时选项
 * @returns {Promise<{direction: number|null, nodesEvaluated: number, lastCompletedDepth?: number}>}
 */
export function runSearch(grid, depth, options = {}) {
    return new Promise((resolve) => {
        const id = ++taskId;
        const timer = setTimeout(() => {
            settle(id, { direction: null, nodesEvaluated: 0, lastCompletedDepth: 0, error: 'search timeout' });
            resetWorker();
        }, SEARCH_TIMEOUT);
        pending.set(id, { resolve, timer });

        try {
            const w = getWorker();
            w.postMessage({
                taskId: id,
                grid,
                depth,
                timeLimitMs: options.timeLimitMs || 0
            });
        } catch (e) {
            settle(id, { direction: null, nodesEvaluated: 0, lastCompletedDepth: 0, error: e.message });
        }
    });
}

/**
 * 终止 worker（页面关闭时调用）
 */
export function terminate() {
    if (worker) {
        worker.terminate();
        worker = null;
    }
    for (const [id] of pending) {
        settle(id, { direction: null, nodesEvaluated: 0, error: 'terminated' });
    }
}
