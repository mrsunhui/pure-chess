import { App } from '../app.js';
import { createWechatPlatform } from './wechat.js';

const app = new App(createWechatPlatform());
// 开发者工具/真机调试钩子；不参与游戏逻辑。
if (typeof globalThis !== 'undefined') globalThis.__pureChess = app;
app.start();
