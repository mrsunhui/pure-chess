/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/platform/wechat.js
 * ZH: 微信小游戏平台适配：Canvas、触摸、DPR、存储、音效、生命周期。
 * EN: WeChat mini-game platform adapter: canvas, touch, DPR, storage, audio, lifecycle.
 * Inputs / 输入: wx APIs.
 * Outputs / 输出: platform interface consumed by App.
 * Reuse / 复用: Low: WeChat-specific.
 */

/**
 * 微信小游戏平台适配层。
 *
 * 与 Web 层保持同一接口，App 与渲染器不知道自己在哪个平台。
 * 引擎 Worker / 分包加载会在这里接入；M1 先用同进程本地 AI。
 */
export function createWechatPlatform(wxApi = wx) {
  const readInfo = () => {
    const info = wxApi.getWindowInfo ? wxApi.getWindowInfo() : wxApi.getSystemInfoSync();
    const width = info.windowWidth;
    const height = info.windowHeight;
    const dpr = Math.min(info.pixelRatio || 1, 3);
    const screenHeight = info.screenHeight || height;
    return {
      width,
      height,
      dpr,
      safeTop: info.safeArea ? Math.max(0, info.safeArea.top) : 0,
      safeBottom: info.safeArea ? Math.max(0, screenHeight - info.safeArea.bottom) : 0,
    };
  };

  let viewport = readInfo();
  const canvas = wxApi.createCanvas();
  const ctx = canvas.getContext('2d');
  let moveAudio = null;
  try {
    moveAudio = wxApi.createInnerAudioContext();
    moveAudio.src = 'audio/click.wav';
    moveAudio.volume = 0.35;
    moveAudio.obeyMuteSwitch = true;
  } catch {
    moveAudio = null;
  }

  const createLayer = (width, height, dpr = viewport.dpr) => {
    try {
      const ratio = Math.min(dpr, 2);
      let layer;
      if (typeof wxApi.createOffscreenCanvas === 'function') {
        layer = wxApi.createOffscreenCanvas({
          type: '2d',
          width: Math.round(width * ratio),
          height: Math.round(height * ratio),
        });
      } else if (typeof wxApi.createCanvas === 'function') {
        // 小游戏里首次 createCanvas 是屏幕画布，后续调用是离屏画布。
        layer = wxApi.createCanvas();
      }
      if (!layer) return null;
      layer.width = Math.round(width * ratio);
      layer.height = Math.round(height * ratio);
      const layerCtx = layer.getContext('2d');
      if (typeof layerCtx.setTransform === 'function') {
        layerCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      } else {
        layerCtx.scale(ratio, ratio);
      }
      return { canvas: layer, ctx: layerCtx, width, height, dpr: ratio, ready: false };
    } catch {
      return null;
    }
  };

  const applySize = () => {
    canvas.width = Math.round(viewport.width * viewport.dpr);
    canvas.height = Math.round(viewport.height * viewport.dpr);
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    } else {
      ctx.scale(viewport.dpr, viewport.dpr);
    }
  };
  applySize();

  let inputHandler = null;
  let resizeHandler = null;
  let hideHandler = null;
  let showHandler = null;

  const touchPoint = (event) => {
    const touch = event.touches?.[0] || event.changedTouches?.[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  wxApi.onTouchStart((event) => {
    const point = touchPoint(event);
    if (point) inputHandler?.({ type: 'down', ...point });
  });

  wxApi.onTouchMove((event) => {
    const point = touchPoint(event);
    if (point) inputHandler?.({ type: 'move', ...point });
  });

  wxApi.onTouchEnd((event) => {
    const point = touchPoint(event);
    if (point) inputHandler?.({ type: 'up', ...point });
  });

  wxApi.onTouchCancel?.(() => {
    inputHandler?.({ type: 'cancel', x: 0, y: 0 });
  });

  const frame = (callback) => {
    if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
    if (typeof canvas.requestAnimationFrame === 'function') return canvas.requestAnimationFrame(callback);
    return setTimeout(() => callback(Date.now()), 16);
  };

  const storage = {
    get(key) {
      try {
        const value = wxApi.getStorageSync(`pure-chess.${key}`);
        return value || null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        wxApi.setStorageSync(`pure-chess.${key}`, value);
      } catch {
        /* ignore */
      }
    },
    remove(key) {
      try {
        wxApi.removeStorageSync(`pure-chess.${key}`);
      } catch {
        /* ignore */
      }
    },
  };

  return {
    ctx,
    get width() { return viewport.width; },
    get height() { return viewport.height; },
    measure: () => ({ ...viewport }),
    prepare: () => {
      applySize();
    },
    createLayer,
    onTap: (handler) => {
      inputHandler = (event) => {
        if (event.type === 'up') handler(event.x, event.y);
      };
    },
    onInput: (handler) => {
      inputHandler = handler;
    },
    onResize: (handler) => {
      resizeHandler = handler;
      wxApi.onWindowResize?.(() => {
        viewport = readInfo();
        applySize();
        resizeHandler?.();
      });
    },
    onHide: (handler) => {
      hideHandler = handler;
      wxApi.onHide?.(() => hideHandler?.());
    },
    onShow: (handler) => {
      showHandler = handler;
      wxApi.onShow?.(() => showHandler?.());
    },
    requestFrame: frame,
    now: () => Date.now(),
    storage,
    playSound: () => {
      if (!moveAudio) return;
      try {
        moveAudio.stop();
        moveAudio.play();
      } catch {
        /* ignore */
      }
    },
    vibrate: () => {
      try {
        wxApi.vibrateShort?.({ type: 'light' });
      } catch {
        /* ignore */
      }
    },
  };
}
