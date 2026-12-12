/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/openings.js
 * ZH: AI 第一手/第二手小开局库。
 * EN: Small opening book for the AI first and second replies.
 * Inputs / 输入: UCI move strings.
 * Outputs / 输出: candidate move arrays.
 * Reuse / 复用: Medium: replace for another engine/opening set.
 */

/**
 * 极小的开局回复库：只在 AI 第一手（ply=1）使用。
 * key 是白方第一手落点，value 是黑方常见应法（UCI）。
 * 目的不是背谱，是避免每盘第一步都像引擎。
 */
export const FIRST_REPLY_BOOK = {
  e4: ['e7e5', 'c7c5', 'e7e6', 'c7c6', 'g8f6', 'd7d5'],
  d4: ['d7d5', 'g8f6', 'e7e6', 'c7c5'],
  f3: ['d7d5', 'g8f6', 'c7c5', 'e7e6'],
  c4: ['e7e5', 'c7c5', 'g8f6', 'e7e6'],
  c3: ['d7d5', 'g8f6', 'e7e5'],
  e3: ['e7e5', 'd7d5', 'g8f6'],
  g3: ['d7d5', 'g8f6', 'e7e5'],
  b3: ['e7e5', 'd7d5', 'g8f6'],
  f4: ['e7e5', 'd7d5', 'g8f6'],
  d3: ['e7e5', 'd7d5', 'g8f6'],
};

/**
 * AI 第二手（黑方第 2 步）的极小线路库：key 是前三手 SAN，value 是黑方应法。
 * 只为减少「第二手就回到引擎味」，不是完整开局库。
 */
export const SECOND_REPLY_BOOK = {
  'e4 e5 Nf3': ['b8c6', 'g8f6', 'd7d6'],
  'e4 e5 Bc4': ['g8f6', 'b8c6'],
  'e4 e5 Nc3': ['g8f6', 'b8c6'],
  'e4 e5 f4': ['e5f4'],
  'e4 c5 Nf3': ['d7d6', 'b8c6', 'e7e6'],
  'e4 c5 Nc3': ['b8c6', 'd7d6'],
  'e4 e6 d4': ['d7d5'],
  'e4 c6 d4': ['d7d5'],
  'e4 e5 d4': ['e5d4'],
  'd4 d5 c4': ['e7e6', 'c7c6', 'g8f6'],
  'd4 d5 Nf3': ['g8f6', 'e7e6'],
  'd4 Nf6 c4': ['e7e6', 'g7g6'],
  'd4 d5 Bf4': ['g8f6', 'e7e6'],
  'Nf3 d5 d4': ['g8f6', 'e7e6'],
  'c4 e5 Nc3': ['b8c6', 'g8f6'],
};
