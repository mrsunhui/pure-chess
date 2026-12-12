// 构建时由 esbuild 注入；Node 单元测试回退为 dev。
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
