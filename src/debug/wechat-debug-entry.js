/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/debug/wechat-debug-entry.js
 * ZH: 仅 debug 构建使用的微信入口；加载正常入口后安装 AI HUD。
 * EN: WeChat debug-only entry; boots the normal entry then installs the AI HUD.
 */

import '../platform/wechat-entry.js';
import { installAiHud } from './ai-hud.js';

const app = globalThis.__pureChess;
if (app) installAiHud(app);
