// 测试环境没有 localStorage，用内存实现替代，避免 Node 的 Web Storage 警告
globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
};
