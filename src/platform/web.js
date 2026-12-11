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
  let tapHandler = null;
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

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (!tapHandler) return;
    const rect = canvas.getBoundingClientRect();
    tapHandler(event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const onResize = (handler) => {
    resizeHandler = handler;
    window.addEventListener('resize', handler);
    window.addEventListener('orientationchange', handler);
    window.visualViewport?.addEventListener('resize', handler);
  };

  const onTap = (handler) => {
    tapHandler = handler;
  };

  const onHide = (handler) => {
    hideHandler = handler;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') hideHandler?.();
    });
    window.addEventListener('pagehide', () => hideHandler?.());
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
    onTap,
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
