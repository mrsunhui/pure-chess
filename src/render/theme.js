/**
 * 视觉基调：暖纸、石灰、陶土、炭黑。
 * 所有颜色集中在这里，方便整体调色；不要在绘制代码里写死颜色。
 */
export const THEME = {
  bgTop: '#F6F2EA',
  bgBottom: '#ECE6DB',
  paper: '#F8F3E9',
  ink: '#2A2723',
  inkSoft: 'rgba(42, 39, 35, 0.56)',
  inkFaint: 'rgba(42, 39, 35, 0.28)',
  hairline: 'rgba(42, 39, 35, 0.12)',

  boardLight: '#E3DCCF',
  boardDark: '#8F8A7E',
  boardEdge: 'rgba(42, 39, 35, 0.18)',
  boardShadow: 'rgba(40, 34, 27, 0.20)',

  lastMove: 'rgba(207, 171, 96, 0.24)',
  legalDot: 'rgba(42, 39, 35, 0.30)',
  captureRing: 'rgba(42, 39, 35, 0.50)',

  player: {
    main: '#9C4A33',
    deep: '#6F3122',
    light: '#F1E1D7',
    detail: '#6F3122',
    glow: 'rgba(156, 74, 51, 0.18)',
  },
  ai: {
    main: '#2F3330',
    deep: '#171A18',
    light: '#E8E2D7',
    detail: '#E8E2D7',
    glow: 'rgba(47, 51, 48, 0.18)',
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
