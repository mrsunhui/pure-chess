/**
 * 视觉基调：纸、石、朱砂、墨蓝。
 * 所有颜色集中在这里，方便整体调色；不要在绘制代码里写死颜色。
 */
export const THEME = {
  bgTop: '#F4F0E7',
  bgBottom: '#EAE4D8',
  paper: '#F7F2E8',
  ink: '#2A2723',
  inkSoft: 'rgba(42, 39, 35, 0.56)',
  inkFaint: 'rgba(42, 39, 35, 0.28)',
  hairline: 'rgba(42, 39, 35, 0.12)',

  boardLight: '#D8D2C6',
  boardDark: '#8B8477',
  boardEdge: 'rgba(42, 39, 35, 0.18)',
  boardShadow: 'rgba(40, 34, 27, 0.20)',

  lastMove: 'rgba(214, 176, 90, 0.28)',
  legalDot: 'rgba(42, 39, 35, 0.30)',
  captureRing: 'rgba(42, 39, 35, 0.50)',

  player: {
    main: '#B23A2E',
    deep: '#8E2A20',
    light: '#F5E2D9',
    detail: '#8E2A20',
    glow: 'rgba(178, 58, 46, 0.18)',
  },
  ai: {
    main: '#223B5C',
    deep: '#15283F',
    light: '#DCE4EE',
    detail: '#DCE4EE',
    glow: 'rgba(34, 59, 92, 0.18)',
  },

  capsule: 'rgba(40, 36, 31, 0.92)',
  capsuleText: '#F7F2E8',
  terminalCard: 'rgba(247, 242, 232, 0.97)',
  terminalBorder: 'rgba(42, 39, 35, 0.14)',
  terminalShadow: 'rgba(40, 34, 27, 0.24)',
  confirm: '#B23A2E',
};

export const FONT = {
  serif: '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif',
  sans: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  mono: '"SF Mono", "Menlo", "Consolas", monospace',
};

export const PIECE_COLORS = {
  w: THEME.player,
  b: THEME.ai,
};
