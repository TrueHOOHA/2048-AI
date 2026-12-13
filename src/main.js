import { GameCore } from './game/core.js';
import { GameAI } from './ai/main.js';
import { Renderer } from './ui/renderer.js';

const KEY_DIRECTIONS = {
    ArrowUp: 0, w: 0, W: 0,
    ArrowRight: 1, d: 1, D: 1,
    ArrowDown: 2, s: 2, S: 2,
    ArrowLeft: 3, a: 3, A: 3,
};

// 大于合并/生成动画时长，避免自动游戏时下一次重绘截断动画
const AUTO_PLAY_DELAY = 210;
const SWIPE_THRESHOLD = 24;

/**
 * 2048游戏主控制器
 * 协调游戏逻辑、AI和UI组件
 */
export class GameController {
    constructor() {
        this.game = new GameCore();
        this.ai = new GameAI(this.game);
        this.renderer = new Renderer(this.game);

        this.autoPlayTimer = null;
        this.autoPlaying = false;
        this.aiBusy = false;
        this.actionToken = 0;
        this.resizeTimer = null;

        this.init();
    }

    /**
     * 初始化游戏
     */
    init() {
        const restored = this.game.loadSaved();
        if (restored) {
            this.renderer.renderStatic();
        } else {
            this.game.reset();
            this.renderer.render(null);
        }

        this.bindEvents();
        this.ai.updateAlgorithmDisplay(this.ai.algorithm);
        this.checkGameStatus();
    }

    /**
     * 绑定事件
     */
    bindEvents() {
        this.bindKeyboardEvents();
        this.bindButtonEvents();
        this.bindAIControlEvents();
        this.bindTouchEvents();

        window.addEventListener('resize', () => {
            clearTimeout(this.resizeTimer);
            this.resizeTimer = setTimeout(() => this.renderer.refreshLayout(), 120);
        });
        window.addEventListener('beforeunload', () => this.stopAutoPlay());
    }

    /**
     * 绑定键盘事件
     */
    bindKeyboardEvents() {
        document.addEventListener('keydown', (e) => {
            // Ctrl/Cmd + Z 撤销（输入控件内保留浏览器原生行为）
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !this.isFormField(e.target)) {
                e.preventDefault();
                this.undo();
                return;
            }

            // 不要抢走输入控件（下拉框/滑块）的方向键
            if (this.isFormField(e.target)) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            const direction = KEY_DIRECTIONS[e.key];
            if (direction === undefined) return;
            if (this.game.isGameOver()) return;

            // 阻止方向键滚动页面
            e.preventDefault();

            // 自动游戏时玩家操作：先停掉 AI，避免双走
            if (this.autoPlaying) this.stopAutoPlay();
            if (this.aiBusy) return;

            this.makeHumanMove(direction);
        });
    }

    isFormField(target) {
        return target instanceof Element &&
            !!target.closest('input, select, textarea, [contenteditable="true"]');
    }

    /**
     * 执行一次玩家移动
     */
    makeHumanMove(direction) {
        if (this.game.isGameOver()) return false;

        const prevGrid = this.game.grid.clone();
        const moved = this.game.move(direction);

        if (moved) {
            this.renderer.render(prevGrid, direction);
            this.checkGameStatus();
        }
        return moved;
    }

    /**
     * 撤销上一步
     */
    undo() {
        // 无条件停止/取消可能正在进行的 AI 搜索
        this.stopAutoPlay();
        if (this.game.undo()) {
            this.renderer.renderStatic();
            this.checkGameStatus();
        }
        this.updateAIControlState();
    }

    /**
     * 绑定按钮事件
     */
    bindButtonEvents() {
        document.querySelectorAll('[data-action="restart"]').forEach((button) => {
            button.addEventListener('click', () => this.restart());
        });

        const undoButton = document.getElementById('undo');
        if (undoButton) {
            undoButton.addEventListener('click', () => this.undo());
        }

        const continueButton = document.getElementById('continue-game');
        if (continueButton) {
            continueButton.addEventListener('click', () => {
                this.game.continueAfterWin();
                this.renderer.hideMessage();
                this.checkGameStatus();
            });
        }
    }

    /**
     * 绑定AI控制事件
     */
    bindAIControlEvents() {
        // 算法选择
        const algorithmSelect = document.getElementById('ai-algorithm');
        if (algorithmSelect) {
            algorithmSelect.addEventListener('change', (e) => {
                this.ai.setAlgorithm(e.target.value);
                this.ai.updateAlgorithmDisplay(e.target.value);
            });
        }

        // 搜索深度
        const depthSlider = document.getElementById('ai-depth');
        const depthValue = document.getElementById('depth-value');
        if (depthSlider && depthValue) {
            depthValue.textContent = depthSlider.value;
            this.ai.setDepth(parseInt(depthSlider.value, 10));

            depthSlider.addEventListener('input', () => {
                depthValue.textContent = depthSlider.value;
                this.ai.setDepth(parseInt(depthSlider.value, 10));
            });
        }

        // AI移动按钮
        const aiMoveButton = document.getElementById('ai-move');
        if (aiMoveButton) {
            aiMoveButton.addEventListener('click', async () => {
                if (this.autoPlaying) this.stopAutoPlay();
                await this.makeAIMove();
            });
        }

        // AI自动游戏按钮
        const aiAutoPlayButton = document.getElementById('ai-auto-play');
        if (aiAutoPlayButton) {
            aiAutoPlayButton.addEventListener('click', () => this.startAutoPlay());
        }

        // 停止AI按钮
        const aiStopButton = document.getElementById('ai-stop');
        if (aiStopButton) {
            aiStopButton.addEventListener('click', () => this.stopAutoPlay());
        }

        this.updateAIControlState();
    }

    /**
     * 绑定触摸滑动（移动端）
     */
    bindTouchEvents() {
        const board = document.querySelector('.game-container');
        if (!board) return;

        let startX = 0;
        let startY = 0;
        let tracking = false;

        board.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1 || this.game.isGameOver()) {
                tracking = false;
                return;
            }
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            tracking = true;
        }, { passive: true });

        board.addEventListener('touchcancel', () => {
            tracking = false;
        }, { passive: true });

        board.addEventListener('touchend', (e) => {
            if (!tracking) return;
            tracking = false;
            if (this.game.isGameOver()) return;

            const touch = e.changedTouches[0];
            if (!touch) return;
            const dx = touch.clientX - startX;
            const dy = touch.clientY - startY;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) return;

            // 玩家滑动时接管，停掉自动游戏
            if (this.autoPlaying) this.stopAutoPlay();
            if (this.aiBusy) return;

            const direction = Math.abs(dx) > Math.abs(dy)
                ? (dx > 0 ? 1 : 3)  // 右 / 左
                : (dy > 0 ? 2 : 0); // 下 / 上
            this.makeHumanMove(direction);
        }, { passive: true });
    }

    /**
     * 让 AI 走一步（Deep 模式会异步走 Worker）
     */
    async makeAIMove() {
        if (this.game.isGameOver() || this.aiBusy) return false;

        const token = ++this.actionToken;
        const prevGrid = this.game.grid.clone();
        this.aiBusy = true;
        this.updateAIControlState();

        let direction = null;
        try {
            direction = this.ai.algorithm === 'deep'
                ? await this.ai.decideMoveAsync()
                : this.ai.decideMove();
        } catch (err) {
            console.error('AI search failed', err);
        } finally {
            if (token === this.actionToken) {
                this.aiBusy = false;
                this.updateAIControlState();
            }
        }

        // 搜索期间被重开/撤销/停止：结果作废
        if (token !== this.actionToken) return false;

        if (direction === null || direction === undefined) {
            this.checkGameStatus();
            return false;
        }

        const moved = this.game.move(direction);
        if (!moved) {
            this.checkGameStatus();
            return false;
        }

        this.renderer.render(prevGrid, direction);
        this.checkGameStatus();
        return true;
    }

    /**
     * 启动自动游戏：用 setTimeout 链式调度，保证一步算完再排下一步
     */
    startAutoPlay() {
        if (this.autoPlaying || this.aiBusy || this.game.isGameOver()) return;

        this.autoPlaying = true;
        this.updateAIControlState();
        // 延后一帧，让按钮状态先渲染，再开始可能较慢的首次搜索
        this.autoPlayTimer = setTimeout(() => this.autoPlayTick(), 0);
    }

    async autoPlayTick() {
        this.autoPlayTimer = null;
        if (!this.autoPlaying || this.game.isGameOver()) {
            this.stopAutoPlay();
            return;
        }

        const moved = await this.makeAIMove();

        // 胜利/失败/手动停止/无合法移动后不再排队
        if (!moved || !this.autoPlaying || this.game.isGameOver()) {
            this.stopAutoPlay();
            return;
        }
        this.autoPlayTimer = setTimeout(() => this.autoPlayTick(), AUTO_PLAY_DELAY);
    }

    stopAutoPlay() {
        if (this.autoPlayTimer) {
            clearTimeout(this.autoPlayTimer);
            this.autoPlayTimer = null;
        }
        this.autoPlaying = false;
        // 让仍在等待的异步搜索作废，并解除按钮锁定
        this.actionToken++;
        this.aiBusy = false;
        this.updateAIControlState();
    }

    updateAIControlState() {
        const moveButton = document.getElementById('ai-move');
        const autoButton = document.getElementById('ai-auto-play');
        const stopButton = document.getElementById('ai-stop');
        const undoButton = document.getElementById('undo');
        const gameOver = this.game.isGameOver();

        if (moveButton) moveButton.disabled = this.autoPlaying || this.aiBusy || gameOver;
        if (autoButton) autoButton.disabled = this.autoPlaying || this.aiBusy || gameOver;
        if (stopButton) stopButton.disabled = !this.autoPlaying;
        if (undoButton) undoButton.disabled = this.autoPlaying || this.aiBusy || !this.game.canUndo();
    }

    /**
     * 检查游戏状态
     */
    checkGameStatus() {
        const status = this.game.checkGameStatus();

        switch (status) {
            case 'won':
                this.stopAutoPlay();
                this.renderer.showMessage('恭喜，你赢了！', 'game-won');
                break;
            case 'over':
                this.stopAutoPlay();
                this.renderer.showMessage('游戏结束！', 'game-over');
                break;
            case 'playing':
                this.renderer.hideMessage();
                break;
        }

        this.updateAIControlState();
    }

    /**
     * 重新开始游戏
     */
    restart() {
        this.stopAutoPlay();
        this.game.reset();
        this.renderer.render(null);
        this.renderer.hideMessage();
        this.ai.updateAlgorithmDisplay(this.ai.algorithm);
        this.updateAIControlState();

        const timeElement = document.getElementById('ai-time');
        const nodesElement = document.getElementById('nodes-evaluated');
        const depthElement = document.getElementById('search-depth');
        if (timeElement) timeElement.textContent = '0';
        if (nodesElement) nodesElement.textContent = '0';
        if (depthElement) depthElement.textContent = '0';
    }
}

// 当DOM加载完成后初始化游戏
document.addEventListener('DOMContentLoaded', () => {
    const controller = new GameController();
    // 方便调试与自动化测试：?debug=1 时暴露控制器
    if (new URLSearchParams(location.search).has('debug')) {
        globalThis.__game2048 = controller;
    }
});
