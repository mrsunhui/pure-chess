/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/version.js
 * ZH: 版本号注入；构建时写入 __APP_VERSION__。
 * EN: Version injection; __APP_VERSION__ is provided at build time.
 * Inputs / 输入: Build define.
 * Outputs / 输出: APP_VERSION 常量。
 * Reuse / 复用: High: trivial.
 */

// 构建时由 esbuild 注入；Node 单元测试回退为 dev。
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
