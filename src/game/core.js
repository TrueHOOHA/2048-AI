import { Grid } from './grid.js';

const MAX_HISTORY = 50;
const SAVE_KEY = 'savedGame';

/**
 * 2048游戏核心类
 * 负责处理游戏逻辑、移动操作和游戏状态管理
 */
export class GameCore {
    constructor(size = 4) {
        this.size = size;
        this.grid = new Grid(size);
        this.score = 0;
        this.over = false;
        this.won = false;
        // 达成 2048 后是否已选择继续游戏
        this.keepPlaying = false;
        this.bestScore = this.loadBestScore();
        // 撤销栈（不持久化）
        this.history = [];
    }

    /**
     * 读取最高分（localStorage 不可用时静默降级）
     */
    loadBestScore() {
        try {
            if (typeof localStorage === 'undefined') return 0;
            return parseInt(localStorage.getItem('bestScore') || '0', 10) || 0;
        } catch {
            return 0;
        }
    }

    /**
     * 重置游戏
     */
    reset() {
        this.grid = new Grid(this.size);
        this.score = 0;
        this.over = false;
        this.won = false;
        this.keepPlaying = false;
        this.history = [];
        
        // 添加初始瓦片
        this.grid.insertTileAtRandomEmptyPosition();
        this.grid.insertTileAtRandomEmptyPosition();
        this.saveState();
    }

    /**
     * 当前状态的浅快照（用于撤销/存档）
     */
    createSnapshot() {
        return {
            cells: this.grid.cells.map(column => column.slice()),
            score: this.score,
            over: this.over,
            won: this.won,
            keepPlaying: this.keepPlaying
        };
    }

    /**
     * 保存到 localStorage；隐私模式/配额满时静默失败
     */
    saveState() {
        try {
            if (typeof localStorage === 'undefined') return;
            localStorage.setItem(SAVE_KEY, JSON.stringify({
                version: 1,
                ...this.createSnapshot()
            }));
        } catch {
            // 忽略
        }
    }

    /**
     * 恢复上次保存的局面；无效存档返回 false
     */
    loadSaved() {
        try {
            if (typeof localStorage === 'undefined') return false;
            const raw = localStorage.getItem(SAVE_KEY);
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (!this.isValidState(data)) return false;

            this.grid.cells = data.cells.map(column => column.slice());
            this.score = data.score;
            this.over = !!data.over;
            this.won = !!data.won;
            this.keepPlaying = !!data.keepPlaying;
            this.history = [];
            this.updateBestScore();
            return true;
        } catch {
            return false;
        }
    }

    isValidState(data) {
        if (!data || data.version !== 1) return false;
        if (!Array.isArray(data.cells) || data.cells.length !== this.size) return false;
        if (!Number.isInteger(data.score) || data.score < 0) return false;

        let tiles = 0;
        for (const column of data.cells) {
            if (!Array.isArray(column) || column.length !== this.size) return false;
            for (const value of column) {
                if (!Number.isInteger(value) || value < 0) return false;
                if (value !== 0) {
                    // 只接受 2 的幂，避免损坏的存档喂给 AI/渲染器
                    if (value < 2 || value > (1 << 20) || (value & (value - 1)) !== 0) return false;
                    tiles++;
                }
            }
        }
        return tiles > 0;
    }

    /**
     * 撤销上一步；没有历史时返回 false
     */
    undo() {
        if (this.history.length === 0) return false;
        const snapshot = this.history.pop();
        this.grid.cells = snapshot.cells;
        this.score = snapshot.score;
        this.over = snapshot.over;
        this.won = snapshot.won;
        this.keepPlaying = snapshot.keepPlaying;
        this.saveState();
        return true;
    }

    canUndo() {
        return this.history.length > 0;
    }

    /**
     * 滑动一行/列
     */
    slideLine(line) {
        // 过滤零值
        const filteredLine = line.filter(tile => tile !== 0);
        
        // 合并相同值
        for (let i = 0; i < filteredLine.length - 1; i++) {
            if (filteredLine[i] === filteredLine[i + 1]) {
                filteredLine[i] *= 2;
                filteredLine[i + 1] = 0;
                this.score += filteredLine[i];
                
                // 检查是否达到2048
                if (filteredLine[i] === 2048) {
                    this.won = true;
                }
            }
        }
        
        // 过滤零值并补零
        const result = filteredLine.filter(tile => tile !== 0);
        while (result.length < this.size) {
            result.push(0);
        }
        
        return result;
    }

    /**
     * 移动操作
     * direction: 0-上, 1-右, 2-下, 3-左
     */
    move(direction) {
        if (this.over) return false;
        // 达成 2048 后需要先确认“继续游戏”
        if (this.won && !this.keepPlaying) return false;
        
        const snapshot = this.createSnapshot();
        let moved = false;
        
        if (direction === 0) { // 上
            for (let x = 0; x < this.size; x++) {
                const column = [];
                for (let y = 0; y < this.size; y++) {
                    column.push(this.grid.cells[x][y]);
                }
                const result = this.slideLine(column);
                for (let y = 0; y < this.size; y++) {
                    this.grid.cells[x][y] = result[y];
                    if (!moved && result[y] !== column[y]) {
                        moved = true;
                    }
                }
            }
        } else if (direction === 1) { // 右
            for (let y = 0; y < this.size; y++) {
                const row = [];
                for (let x = this.size - 1; x >= 0; x--) {
                    row.push(this.grid.cells[x][y]);
                }
                const result = this.slideLine(row);
                for (let x = this.size - 1; x >= 0; x--) {
                    this.grid.cells[x][y] = result[this.size - 1 - x];
                    if (!moved && result[this.size - 1 - x] !== row[this.size - 1 - x]) {
                        moved = true;
                    }
                }
            }
        } else if (direction === 2) { // 下
            for (let x = 0; x < this.size; x++) {
                const column = [];
                for (let y = this.size - 1; y >= 0; y--) {
                    column.push(this.grid.cells[x][y]);
                }
                const result = this.slideLine(column);
                for (let y = this.size - 1; y >= 0; y--) {
                    this.grid.cells[x][y] = result[this.size - 1 - y];
                    if (!moved && result[this.size - 1 - y] !== column[this.size - 1 - y]) {
                        moved = true;
                    }
                }
            }
        } else if (direction === 3) { // 左
            for (let y = 0; y < this.size; y++) {
                const row = [];
                for (let x = 0; x < this.size; x++) {
                    row.push(this.grid.cells[x][y]);
                }
                const result = this.slideLine(row);
                for (let x = 0; x < this.size; x++) {
                    this.grid.cells[x][y] = result[x];
                    if (!moved && result[x] !== row[x]) {
                        moved = true;
                    }
                }
            }
        }
        
        if (moved) {
            this.history.push(snapshot);
            if (this.history.length > MAX_HISTORY) this.history.shift();
            this.grid.insertTileAtRandomEmptyPosition();
            this.updateBestScore();
            this.saveState();
        }
        
        return moved;
    }

    /**
     * 更新最佳分数
     */
    updateBestScore() {
        if (this.score > this.bestScore) {
            this.bestScore = this.score;
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('bestScore', this.bestScore);
                }
            } catch {
                // 忽略存储失败（隐私模式/配额已满）
            }
        }
    }

    /**
     * 达成 2048 后继续游戏
     */
    continueAfterWin() {
        if (this.won) {
            this.keepPlaying = true;
            this.saveState();
        }
    }

    /**
     * 检查是否有可用移动
     */
    hasAvailableMoves() {
        // 先找空格，避免 isFull() 分配整个空位数组
        for (let x = 0; x < this.size; x++) {
            for (let y = 0; y < this.size; y++) {
                if (this.grid.cells[x][y] === 0) return true;
            }
        }
        
        // 检查横向
        for (let y = 0; y < this.size; y++) {
            for (let x = 0; x < this.size - 1; x++) {
                if (this.grid.cells[x][y] === this.grid.cells[x + 1][y]) {
                    return true;
                }
            }
        }
        
        // 检查纵向
        for (let x = 0; x < this.size; x++) {
            for (let y = 0; y < this.size - 1; y++) {
                if (this.grid.cells[x][y] === this.grid.cells[x][y + 1]) {
                    return true;
                }
            }
        }
        
        return false;
    }

    /**
     * 检查游戏状态
     */
    checkGameStatus() {
        if (this.won && !this.keepPlaying) {
            return 'won';
        } else if (!this.hasAvailableMoves()) {
            this.over = true;
            return 'over';
        }
        return 'playing';
    }

    /**
     * 获取当前网格状态
     */
    getGrid() {
        return this.grid.clone();
    }

    /**
     * 获取当前分数
     */
    getScore() {
        return this.score;
    }

    /**
     * 获取最佳分数
     */
    getBestScore() {
        return this.bestScore;
    }

    /**
     * 检查游戏是否结束
     */
    isGameOver() {
        return this.over || (this.won && !this.keepPlaying);
    }

    /**
     * 模拟移动（用于AI）
     */
    simulateMove(grid, direction) {
        const newGrid = grid.map(column => column.slice());
        let moved = false;
        let scoreDelta = 0;
        
        const slideLine = (line) => {
            const filteredLine = line.filter(tile => tile !== 0);
            const result = [];
            
            for (let i = 0; i < filteredLine.length; i++) {
                if (i < filteredLine.length - 1 && filteredLine[i] === filteredLine[i + 1]) {
                    result.push(filteredLine[i] * 2);
                    scoreDelta += filteredLine[i] * 2;
                    i++; // 跳过下一个元素
                } else {
                    result.push(filteredLine[i]);
                }
            }
            
            while (result.length < this.size) {
                result.push(0);
            }
            
            return result;
        };
        
        if (direction === 0) { // 上
            for (let x = 0; x < this.size; x++) {
                const column = [];
                for (let y = 0; y < this.size; y++) {
                    column.push(newGrid[x][y]);
                }
                const result = slideLine(column);
                for (let y = 0; y < this.size; y++) {
                    newGrid[x][y] = result[y];
                    if (!moved && result[y] !== column[y]) {
                        moved = true;
                    }
                }
            }
        } else if (direction === 1) { // 右
            for (let y = 0; y < this.size; y++) {
                const row = [];
                for (let x = this.size - 1; x >= 0; x--) {
                    row.push(newGrid[x][y]);
                }
                const result = slideLine(row);
                for (let x = this.size - 1; x >= 0; x--) {
                    newGrid[x][y] = result[this.size - 1 - x];
                    if (!moved && result[this.size - 1 - x] !== row[this.size - 1 - x]) {
                        moved = true;
                    }
                }
            }
        } else if (direction === 2) { // 下
            for (let x = 0; x < this.size; x++) {
                const column = [];
                for (let y = this.size - 1; y >= 0; y--) {
                    column.push(newGrid[x][y]);
                }
                const result = slideLine(column);
                for (let y = this.size - 1; y >= 0; y--) {
                    newGrid[x][y] = result[this.size - 1 - y];
                    if (!moved && result[this.size - 1 - y] !== column[this.size - 1 - y]) {
                        moved = true;
                    }
                }
            }
        } else if (direction === 3) { // 左
            for (let y = 0; y < this.size; y++) {
                const row = [];
                for (let x = 0; x < this.size; x++) {
                    row.push(newGrid[x][y]);
                }
                const result = slideLine(row);
                for (let x = 0; x < this.size; x++) {
                    newGrid[x][y] = result[x];
                    if (!moved && result[x] !== row[x]) {
                        moved = true;
                    }
                }
            }
        }
        
        return {
            grid: newGrid,
            moved: moved,
            scoreDelta: scoreDelta
        };
    }
}