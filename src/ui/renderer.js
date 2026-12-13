/**
 * 2048游戏渲染器
 * 每次重建DOM，用transform动画驱动移动/合并/生成
 */
const FALLBACK_STEP_DESKTOP = 105;
const FALLBACK_STEP_MOBILE = 76.5;
const MOVE_DURATION = 150;

export class Renderer {
    constructor(game) {
        this.game = game;
        this.tileContainer = document.querySelector('.tile-container');
        this.scoreContainer = document.getElementById('score');
        this.bestScoreContainer = document.getElementById('best-score');
        this.messageContainer = document.querySelector('.game-message');
        this.gameContainer = document.querySelector('.game-container');
        this.gridCells = Array.from(document.querySelectorAll('.grid-cell'));
        this.step = FALLBACK_STEP_DESKTOP;
        this.renderToken = 0;
        this.messageVisible = false;
        this.measureLayout();
    }

    /**
     * 从真实 DOM 布局计算一格的距离（瓦片宽 + 间隙），
     * 避免把 105/76.5 写死后与 CSS 断点不同步。
     */
    measureLayout() {
        const cell = document.querySelector('.grid-cell');
        if (!cell || !cell.parentElement) {
            this.step = window.innerWidth <= 720 ? FALLBACK_STEP_MOBILE : FALLBACK_STEP_DESKTOP;
            return;
        }

        const second = cell.parentElement.children[1];
        const rect = cell.getBoundingClientRect();
        const secondRect = second ? second.getBoundingClientRect() : null;

        let step = secondRect ? secondRect.left - rect.left : rect.width + 12;
        if (!step || !Number.isFinite(step)) {
            step = window.innerWidth <= 720 ? FALLBACK_STEP_MOBILE : FALLBACK_STEP_DESKTOP;
        }
        this.step = step;
    }

    _pos(x, y) {
        return { px: x * this.step, py: y * this.step };
    }

    render(prev = null, direction = 0) {
        if (!this.tileContainer) return;

        this.measureLayout();
        const token = ++this.renderToken;
        const { moves, spawns, merges } = this.computeDiff(prev, direction);

        this.tileContainer.innerHTML = '';

        const moveKeys = new Set(moves.map(m => `${m.x},${m.y}`));
        const spawnKeys = new Set(spawns.map(s => `${s.x},${s.y}`));
        const mergeKeys = new Set(merges.map(m => `${m.x},${m.y}`));

        // 静止瓦片：直接创建
        for (let x = 0; x < this.game.size; x++) {
            for (let y = 0; y < this.game.size; y++) {
                const v = this.game.grid.cells[x][y];
                if (v === 0) continue;
                const key = `${x},${y}`;
                if (moveKeys.has(key) || spawnKeys.has(key) || mergeKeys.has(key)) continue;
                this.tileContainer.appendChild(this._createTileEl(v, x, y));
            }
        }

        // 移动瓦片：先 offset 到源位置，再滑到目标
        for (const m of moves) {
            const tile = this._createSlidingTile(m.value, m.fromX, m.fromY, m.x, m.y);
            this.tileContainer.appendChild(tile);
        }

        // 合并瓦片：两块源瓦片先滑到目标位置，再弹跳生成合并后的数字
        for (const m of merges) {
            const destPos = this._pos(m.x, m.y);
            const sources = [];

            for (const src of m.srcs) {
                const srcPos = this._pos(src.x, src.y);
                const tile = this._createTileEl(src.val, src.x, src.y);
                tile.dataset.moving = '1';
                tile.style.transition = 'none';
                tile.style.transform = `translate(${srcPos.px - destPos.px}px, ${srcPos.py - destPos.py}px)`;
                this.tileContainer.appendChild(tile);
                sources.push(tile);
                void tile.offsetWidth;
                tile.style.transition = `transform ${MOVE_DURATION}ms ease-in-out`;
                tile.style.transform = 'translate(0, 0)';
            }

            setTimeout(() => {
                if (token !== this.renderToken) return;
                // 源瓦片已完成滑动，移除后才能让合并后的数字露出
                for (const tile of sources) tile.remove();
                const tile = this._createTileEl(m.value, m.x, m.y);
                tile.style.transition = 'none';
                tile.style.transform = 'scale(0.6)';
                this.tileContainer.appendChild(tile);
                void tile.offsetWidth;
                tile.style.transition = 'transform 0.12s ease-out';
                tile.style.transform = 'scale(1)';
            }, MOVE_DURATION);
        }

        // 生成瓦片：缩放出现
        for (const s of spawns) {
            const tile = this._createTileEl(s.value, s.x, s.y);
            tile.style.transition = 'none';
            tile.style.transform = 'scale(0)';
            tile.style.opacity = '0';
            this.tileContainer.appendChild(tile);
            void tile.offsetWidth;
            tile.style.transition = 'transform 0.2s ease-out, opacity 0.2s ease-out';
            tile.style.transform = 'scale(1)';
            tile.style.opacity = '1';
        }

        this.updateScore();
        this.updateAriaGrid();
    }

    /**
     * 直接重建当前局面（用于撤销/读档），不播放动画
     */
    renderStatic() {
        if (!this.tileContainer) return;

        this.measureLayout();
        ++this.renderToken;
        this.tileContainer.innerHTML = '';

        for (let x = 0; x < this.game.size; x++) {
            for (let y = 0; y < this.game.size; y++) {
                const value = this.game.grid.cells[x][y];
                if (value !== 0) {
                    this.tileContainer.appendChild(this._createTileEl(value, x, y));
                }
            }
        }
        this.updateScore();
        this.updateAriaGrid();
    }

    /**
     * 把棋盘值写进 gridcell 的 aria-label，屏幕阅读器可直接读 4x4 棋盘
     */
    updateAriaGrid() {
        if (this.gridCells.length !== 16) return;
        for (let y = 0; y < 4; y++) {
            for (let x = 0; x < 4; x++) {
                const value = this.game.grid.cells[x][y];
                const cell = this.gridCells[y * 4 + x];
                if (cell) {
                    cell.setAttribute('aria-label', value === 0
                        ? `第 ${y + 1} 行第 ${x + 1} 列：空格`
                        : `第 ${y + 1} 行第 ${x + 1} 列：${value}`);
                }
            }
        }
    }

    _createSlidingTile(value, fromX, fromY, toX, toY) {
        const srcPos = this._pos(fromX, fromY);
        const destPos = this._pos(toX, toY);
        const tile = this._createTileEl(value, toX, toY);
        tile.dataset.moving = '1';
        tile.style.transition = 'none';
        tile.style.transform = `translate(${srcPos.px - destPos.px}px, ${srcPos.py - destPos.py}px)`;
        void tile.offsetWidth;
        tile.style.transition = `transform ${MOVE_DURATION}ms ease-in-out`;
        tile.style.transform = 'translate(0, 0)';
        setTimeout(() => {
            delete tile.dataset.moving;
            // 若滑动期间窗口尺寸变化，refreshLayout 会跳过移动中的瓦片，这里补一次定位
            if (!tile.isConnected) return;
            const pos = this._pos(toX, toY);
            tile.style.left = pos.px + 'px';
            tile.style.top = pos.py + 'px';
        }, MOVE_DURATION);
        return tile;
    }

    _createTileEl(value, x, y) {
        const pos = this._pos(x, y);
        const tile = document.createElement('div');
        tile.className = `tile tile-${value}`;
        tile.dataset.pos = `${x},${y}`;
        tile.textContent = value;
        tile.style.left = pos.px + 'px';
        tile.style.top = pos.py + 'px';
        if (value > 2048) tile.classList.add('tile-super');
        return tile;
    }

    computeDiff(prev, direction) {
        const moves = [];
        const spawns = [];
        const merges = [];
        const size = this.game.size;
        const movedGrid = Array.from({ length: size }, () => new Array(size).fill(0));

        const buildLines = () => {
            const lines = [];
            if (direction === 0) {
                for (let x = 0; x < size; x++) {
                    const c = []; for (let y = 0; y < size; y++) c.push({ x, y });
                    lines.push({ cells: c });
                }
            } else if (direction === 1) {
                for (let y = 0; y < size; y++) {
                    const c = []; for (let x = size - 1; x >= 0; x--) c.push({ x, y });
                    lines.push({ cells: c });
                }
            } else if (direction === 2) {
                for (let x = 0; x < size; x++) {
                    const c = []; for (let y = size - 1; y >= 0; y--) c.push({ x, y });
                    lines.push({ cells: c });
                }
            } else {
                for (let y = 0; y < size; y++) {
                    const c = []; for (let x = 0; x < size; x++) c.push({ x, y });
                    lines.push({ cells: c });
                }
            }
            return lines;
        };

        if (!prev) {
            for (let x = 0; x < size; x++)
                for (let y = 0; y < size; y++)
                    if (this.game.grid.cells[x][y] !== 0)
                        spawns.push({ value: this.game.grid.cells[x][y], x, y });
            return { moves, spawns, merges };
        }

        for (const line of buildLines()) {
            const prevTiles = [];
            for (const c of line.cells) {
                if (prev[c.x][c.y] !== 0) prevTiles.push({ x: c.x, y: c.y, val: prev[c.x][c.y] });
            }
            if (prevTiles.length === 0) continue;

            const result = [];
            let i = 0;
            while (i < prevTiles.length) {
                const t = prevTiles[i];
                if (i + 1 < prevTiles.length && prevTiles[i + 1].val === t.val) {
                    result.push({ val: t.val * 2, srcs: [t, prevTiles[i + 1]] });
                    i += 2;
                } else {
                    result.push({ val: t.val, srcs: [t] });
                    i += 1;
                }
            }

            for (let j = 0; j < result.length; j++) {
                const r = result[j];
                const dest = line.cells[j];
                movedGrid[dest.x][dest.y] = r.val;
                if (r.srcs.length === 1) {
                    const s = r.srcs[0];
                    if (s.x !== dest.x || s.y !== dest.y) {
                        moves.push({ fromX: s.x, fromY: s.y, x: dest.x, y: dest.y, value: r.val });
                    }
                } else {
                    merges.push({ value: r.val, x: dest.x, y: dest.y, srcs: r.srcs });
                }
            }
        }

        for (let x = 0; x < size; x++)
            for (let y = 0; y < size; y++)
                if (this.game.grid.cells[x][y] !== 0 && movedGrid[x][y] === 0)
                    spawns.push({ value: this.game.grid.cells[x][y], x, y });

        return { moves, spawns, merges };
    }

    /**
     * 窗口尺寸变化后重新计算位置（不重新播放动画）
     */
    refreshLayout() {
        if (!this.tileContainer) return;
        this.measureLayout();

        for (const tile of this.tileContainer.children) {
            if (!tile.dataset.pos) continue;
            // 正在滑动的瓦片由 transform 控制，跳过
            if (tile.dataset.moving === '1') continue;
            const [x, y] = tile.dataset.pos.split(',').map(Number);
            const pos = this._pos(x, y);
            tile.style.left = pos.px + 'px';
            tile.style.top = pos.py + 'px';
        }
    }

    updateScore() {
        if (this.scoreContainer) this.scoreContainer.textContent = this.game.getScore();
        if (this.bestScoreContainer) this.bestScoreContainer.textContent = this.game.getBestScore();
    }

    showMessage(message, type = '') {
        if (this.messageContainer) {
            const wasVisible = this.messageVisible;
            this.messageContainer.style.display = 'flex';
            this.messageContainer.classList.remove('game-won', 'game-over');
            if (type) this.messageContainer.classList.add(type);
            const p = this.messageContainer.querySelector('p');
            if (p) p.textContent = message;
            this.messageVisible = true;

            // 弹窗出现时把焦点放到主操作，键盘用户可以立即继续/重开
            if (!wasVisible) {
                const target = type === 'game-won'
                    ? this.messageContainer.querySelector('.continue-button')
                    : this.messageContainer.querySelector('[data-action="restart"]');
                if (target) target.focus({ preventScroll: true });
            }
        }
    }

    hideMessage() {
        if (this.messageContainer) {
            const wasVisible = this.messageVisible;
            this.messageContainer.style.display = 'none';
            this.messageVisible = false;
            if (wasVisible && this.gameContainer) {
                this.gameContainer.focus({ preventScroll: true });
            }
        }
    }
}
