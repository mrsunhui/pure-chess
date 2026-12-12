/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/platform/web.js
 * ZH: Web 平台适配：Canvas、DPR、Pointer、音效、存储、Worker。
 * EN: Web platform adapter: canvas, DPR, pointer input, audio, storage, worker.
 * Inputs / 输入: DOM APIs.
 * Outputs / 输出: platform interface consumed by App.
 * Reuse / 复用: Low: browser-specific.
 */

function readSafeArea() {
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    'width:0',
    'height:0',
    'visibility:hidden',
    'pointer-events:none',
    'padding-top:env(safe-area-inset-top)',
    'padding-bottom:env(safe-area-inset-bottom)',
  ].join(';');
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const safeTop = Number.parseFloat(style.paddingTop) || 0;
  const safeBottom = Number.parseFloat(style.paddingBottom) || 0;
  probe.remove();
  return { safeTop, safeBottom };
}

export function createWebPlatform(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let moveAudio = null;
  try {
    moveAudio = new Audio('audio/click.wav');
    moveAudio.preload = 'auto';
    moveAudio.volume = 0.32;
  } catch {
    moveAudio = null;
  }
  try {
    document.fonts?.load?.('900 36px "PureChess Display"').catch(() => {});
  } catch {
    /* ignore */
  }
  let resizeHandler = null;
  let hideHandler = null;
  let showHandler = null;

  const measure = () => {
    const rect = canvas.getBoundingClientRect();
    const { safeTop, safeBottom } = readSafeArea();
    return {
      width: Math.max(320, Math.round(rect.width)),
      height: Math.max(480, Math.round(rect.height)),
      dpr: Math.min(window.devicePixelRatio || 1, 3),
      safeTop,
      safeBottom,
    };
  };

  const prepare = ({ width, height, dpr }) => {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const createLayer = (width, height, dpr = window.devicePixelRatio || 1) => {
    try {
      const ratio = Math.min(dpr, 2);
      const layer = document.createElement('canvas');
      layer.width = Math.round(width * ratio);
      layer.height = Math.round(height * ratio);
      const layerCtx = layer.getContext('2d', { alpha: false });
      layerCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
      return { canvas: layer, ctx: layerCtx, width, height, dpr: ratio, ready: false };
    } catch {
      return null;
    }
  };

  let inputHandler = null;
  let activePointer = null;

  const pointOf = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    if (!inputHandler || activePointer !== null) return;
    activePointer = event.pointerId;
    inputHandler({ type: 'down', ...pointOf(event) });
  }, { passive: false });

  window.addEventListener('pointermove', (event) => {
    if (activePointer === null || event.pointerId !== activePointer) return;
    inputHandler?.({ type: 'move', ...pointOf(event) });
  });

  window.addEventListener('pointerup', (event) => {
    if (activePointer === null || event.pointerId !== activePointer) return;
    inputHandler?.({ type: 'up', ...pointOf(event) });
    activePointer = null;
  });

  window.addEventListener('pointercancel', (event) => {
    if (activePointer === null || event.pointerId !== activePointer) return;
    inputHandler?.({ type: 'cancel', ...pointOf(event) });
    activePointer = null;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const onResize = (handler) => {
    resizeHandler = handler;
    window.addEventListener('resize', handler);
    window.addEventListener('orientationchange', handler);
    window.visualViewport?.addEventListener('resize', handler);
  };

  const onInput = (handler) => {
    inputHandler = handler;
  };

  const onTap = (handler) => {
    inputHandler = (event) => {
      if (event.type === 'up') handler(event.x, event.y);
    };
  };

  const onHide = (handler) => {
    hideHandler = handler;
    const hide = () => {
      activePointer = null;
      hideHandler?.();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') hide();
    });
    window.addEventListener('pagehide', hide);
  };

  const onShow = (handler) => {
    showHandler = handler;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') showHandler?.();
    });
  };

  const storage = {
    get(key) {
      try {
        const raw = window.localStorage.getItem(`pure-chess.${key}`);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(`pure-chess.${key}`, JSON.stringify(value));
      } catch {
        /* 隐私模式或配额不足时静默失败 */
      }
    },
    remove(key) {
      try {
        window.localStorage.removeItem(`pure-chess.${key}`);
      } catch {
        /* ignore */
      }
    },
  };

  return {
    ctx,
    width: 390,
    height: 844,
    measure,
    prepare,
    createLayer,
    onTap,
    onInput,
    onResize,
    onHide,
    onShow,
    requestFrame: (callback) => window.requestAnimationFrame(callback),
    now: () => performance.now(),
    storage,
    playSound: () => {
      if (!moveAudio) return;
      try {
        moveAudio.currentTime = 0;
        const promise = moveAudio.play();
        if (promise && typeof promise.catch === 'function') promise.catch(() => {});
      } catch {
        /* ignore */
      }
    },
    vibrate: () => {
      try {
        navigator.vibrate?.(8);
      } catch {
        /* ignore */
      }
    },
    // 供调试/测试读取
    _handlers: { get resize() { return resizeHandler; }, get hide() { return hideHandler; }, get show() { return showHandler; } },
  };
}
