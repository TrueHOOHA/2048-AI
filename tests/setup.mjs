// 测试环境没有 localStorage，用内存实现替代，避免 Node 的 Web Storage 警告
const store = new Map();

globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
};
