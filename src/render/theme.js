/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/render/theme.js
 * ZH: 视觉主题：颜色、字体、棋子色。
 * EN: Visual theme: colors, fonts, piece palettes.
 * Inputs / 输入: None.
 * Outputs / 输出: THEME/FONT/PIECE_COLORS.
 * Reuse / 复用: Low-medium: product-specific brand.
 */

/**
 * 视觉基调：暖纸、石灰、米白、墨黑；朱砂只用于交互强调。
 * 所有颜色集中在这里，方便整体调色；不要在绘制代码里写死颜色。
 */
export const THEME = {
  bgTop: '#DDD5C7',
  bgBottom: '#D8D0C1',
  paper: '#F8F3E9',
  ink: '#2A2723',
  inkSoft: 'rgba(42, 39, 35, 0.56)',
  inkFaint: 'rgba(42, 39, 35, 0.28)',
  hairline: 'rgba(42, 39, 35, 0.12)',

  boardLight: '#ECE6D8',
  boardDark: '#71777A',
  boardEdge: 'rgba(42, 39, 35, 0.18)',
  boardShadow: 'rgba(40, 34, 27, 0.20)',

  lastMove: 'rgba(207, 171, 96, 0.24)',
  selection: '#B08A4A',
  selectionGlow: 'rgba(176, 138, 74, 0.14)',
  check: '#B23A2E',
  checkGlow: 'rgba(178, 58, 46, 0.18)',
  legalDotOuter: 'rgba(247, 242, 232, 0.92)',
  legalDotInner: 'rgba(42, 39, 35, 0.72)',
  captureRingOuter: 'rgba(247, 242, 232, 0.92)',
  captureRingInner: 'rgba(42, 39, 35, 0.78)',

  // UI 强调色：不用于棋子本体，只用于选中/将军/终局文字。
  player: {
    main: '#B23A2E',
    deep: '#8E2A20',
    light: '#F5E2D9',
    detail: '#8E2A20',
    glow: 'rgba(178, 58, 46, 0.18)',
  },
  ai: {
    main: '#3A5568',
    deep: '#22384A',
    light: '#DCE4EE',
    detail: '#DCE4EE',
    glow: 'rgba(58, 85, 104, 0.18)',
  },
  // 棋子本体：米白 vs 墨黑，靠明度分边。
  pieces: {
    w: {
      main: '#F4EDE2',
      deep: '#2B2A26',
      light: '#E3D9C9',
      detail: '#2B2A26',
      strokeScale: 1.25,
      halo: 1,
      haloColor: 'rgba(248, 243, 233, 0.92)',
    },
    b: {
      main: '#2B2A26',
      deep: '#141311',
      light: '#F4EDE2',
      detail: '#F4EDE2',
      strokeScale: 1.05,
      halo: 2,
      haloColor: 'rgba(248, 243, 233, 0.94)',
    },
  },

  capsule: 'rgba(40, 36, 31, 0.92)',
  capsuleText: '#F7F2E8',
  terminalCard: 'rgba(247, 242, 232, 0.97)',
  terminalCardTop: '#FCF8F0',
  terminalCardBottom: '#F3EBDF',
  drawAccent: '#B08A4A',
  terminalBorder: 'rgba(42, 39, 35, 0.14)',
  terminalShadow: 'rgba(40, 34, 27, 0.24)',
  confirm: '#B23A2E',
};

export const FONT = {
  display: '"PureChess Display", "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif',
  action: '"PureChess Action", "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif',
  serif: '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif',
  sans: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  mono: '"SF Mono", "Menlo", "Consolas", monospace',
};

export const PIECE_COLORS = {
  w: THEME.pieces.w,
  b: THEME.pieces.b,
};
