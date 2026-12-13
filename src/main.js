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
        this.resizeTimer = null;

        this.init();
    }

    /**
     * 初始化游戏
     */
    init() {
        this.game.reset();
        this.renderer.render(null);
        this.bindEvents();
        this.ai.updateAlgorithmDisplay(this.ai.algorithm);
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
     * 绑定按钮事件
     */
    bindButtonEvents() {
        document.querySelectorAll('[data-action="restart"]').forEach((button) => {
            button.addEventListener('click', () => this.restart());
        });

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
            aiMoveButton.addEventListener('click', () => {
                if (this.autoPlaying) this.stopAutoPlay();
                this.makeAIMove();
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

            const direction = Math.abs(dx) > Math.abs(dy)
                ? (dx > 0 ? 1 : 3)  // 右 / 左
                : (dy > 0 ? 2 : 0); // 下 / 上
            this.makeHumanMove(direction);
        }, { passive: true });
    }

    /**
     * 让 AI 走一步
     */
    makeAIMove() {
        if (this.game.isGameOver()) return false;

        const prevGrid = this.game.grid.clone();
        const direction = this.ai.makeOneMove();

        // AI 找不到合法移动（例如棋盘已无路可走），不要用假方向重绘
        if (direction === null) {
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
        if (this.autoPlaying || this.game.isGameOver()) return;

        this.autoPlaying = true;
        this.updateAIControlState();
        // 延后一帧，让按钮状态先渲染，再开始可能较慢的首次搜索
        this.autoPlayTimer = setTimeout(() => this.autoPlayTick(), 0);
    }

    autoPlayTick() {
        this.autoPlayTimer = null;
        if (!this.autoPlaying || this.game.isGameOver()) {
            this.stopAutoPlay();
            return;
        }

        const moved = this.makeAIMove();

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
        this.updateAIControlState();
    }

    updateAIControlState() {
        const moveButton = document.getElementById('ai-move');
        const autoButton = document.getElementById('ai-auto-play');
        const stopButton = document.getElementById('ai-stop');
        const gameOver = this.game.isGameOver();

        if (moveButton) moveButton.disabled = this.autoPlaying || gameOver;
        if (moveButton) moveButton.disabled = this.autoPlaying || gameOver;
        if (autoButton) autoButton.disabled = this.autoPlaying || gameOver;
        if (stopButton) stopButton.disabled = !this.autoPlaying;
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
        if (timeElement) timeElement.textContent = '0';
        if (nodesElement) nodesElement.textContent = '0';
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
