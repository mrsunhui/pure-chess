# M4 第一版：隐藏档位与人类失误层

- 日期：2026-12-11
- 目标：不做难度菜单，让 AI 在局间悄悄接近用户水平；同时减少「引擎味」。
- 状态：**第一版可运行，参数未用真人数据校准。**

## 1. 为什么不是 Elo / UCI_Elo

PRD v1.0 的方案是 `UCI_LimitStrength + UCI_Elo`。M0 选用的 asm.js Stockfish 10 只有
`Skill Level 0–20`，没有 `UCI_Elo`。因此 M4 改成：

- 内部维护一个 1–10 的隐藏档位；
- 档位映射到 `Skill Level` + 人类失误层参数；
- 每局结束更新一次，局中不动；
- 用户永远看不到数字，也没有设置入口。

这不是「Elo 实现」，是一个可校准的档位启发式。以后换支持 `UCI_Elo` 的构建，
`UciEngine` 的 `setOption` 仍然可以直接用。

## 2. 档位模型

公式（`src/core/level.js`）：

```
skill = round(1 + (level - 1) * 19 / 9)        // 1..20
temperature = 10 + (10 - level) * 9            // cp
maxLoss = 24 + (10 - level) * 28               // cp
blunderChance = (10 - level) * 0.012
multipv = 4
depth = 8
movetime = 1200ms（安全上限）
analyzeMs = 1200ms
```

`depth=8`、`movetime=1200ms` 是安全上限；AI 搜索和 CPL 分析用同一个固定深度，减少深度差。微信端会按设备 benchmark 降到 depth 6/7（同改分析深度）。

| level | Skill | 温度 | 最大损失 | 失误概率 |
|---|---|---|---|---|
| 1 | 1 | 91 | 276 | 10.8% |
| 4（初始） | 7 | 64 | 192 | 7.2% |
| 7 | 14 | 37 | 108 | 3.6% |
| 10 | 20 | 10 | 24 | 0% |

初始 level = 4。更新幅度刻意小：一局说明不了太多。

## 3. CPL 管道

### 3.1 取分

- 用户回合开始时，后台用 `MultiPV 1`、depth 8 / 1200ms 上限分析当前局面，得到**用户视角**最优分；
这一步的 CPL 会按当前 AI 档位折算回 level 4 基准（3.5%/档，夹在 0.8–1.12），避免“对手越强 → CPL 越高 → 档位越高”的反馈。
  `beforeUser`；用户可以想很久，分析在后台跑，不影响 UI。
- 用户落子后，AI 搜索得到**AI 视角**最优分 `afterAi`（`HumanEngine.lastEval`）。
- 用户走子后的用户视角评分 = `-afterAi`。

```
CPL = clamp(max(0, beforeUser - (-afterAi)), 0, 1000)
    = clamp(max(0, beforeUser + afterAi), 0, 1000)
```

`beforeUser` / `afterAi` 都是 UCI 行棋方视角的评分，所以符号相反，相加即损失。

### 3.2 抗噪

- **跳过开局前 6 个半回合**：开局背谱和深浅搜索差会严重污染 CPL。
- 一局内多个样本，**样本 ≥ 6 时去掉首尾 10% 再平均**（`averageCpl`）。
- 单步 CPL 上限 1000，避免一步杀/将死分把平均拉爆。
- 分析和 AI 搜索都使用固定 depth 8；仍会受 1200ms 时间上限影响，但深度差已基本消除。

### 3.3 ACPL → 观察档位

| ACPL | 观察 level |
|---|---|
| ≤ 20 | 10 |
| ≤ 35 | 9 |
| ≤ 55 | 8 |
| ≤ 80 | 7 |
| ≤ 110 | 6 |
| ≤ 150 | 5 |
| ≤ 200 | 4 |
| ≤ 270 | 3 |
| ≤ 380 | 2 |
| 其它 | 1 |

这是一张粗表，必须用真人数据重标。

### 3.4 局间更新

```
observed = acplToLevel(acpl)          // 没有可靠分析时用当前 level
acpl = adjustCplForOpponent(rawAcpl, opponentLevel)  // 折算回 level 4
next = level * 0.55 + observed * 0.45
next += win ? +0.15 : loss ? -0.15 : 0
next = clamp(next, 1, 10)             // 保留一位小数
```

- 只在对局真正终局时更新；中途新对局/认输式离开不更新。
- level 存本地一个数字，用户不可见、无界面。
- 下一局生效，局中不变。

## 4. 人类失误层

`src/core/human-engine.js`：

1. 让 Stockfish 用 `MultiPV 4` 给候选着法；
2. 按 `exp(-cpLoss / temperature)` 采样；
3. 只保留 cp 损失 ≤ `maxLoss` 的候选；
4. 以 `blunderChance` 概率把上限放宽 1.8 倍；
5. AI 第一手用一个小开局库（`src/core/openings.js`），避免每盘第一步都像引擎。

它不是 Maia，也不假装是。目标不是「人类棋谱级拟人」，而是把 Stockfish 的
「限强式变弱」改成「偶尔像人一样下错，但不会每步乱走」。

## 5. 局限 / 风险

- **未用真人校准**：所有阈值是拍的；必须用真实用户对局回归。
- **时间上限**：depth 8 通常能到，但慢设备可能被 1200ms 截断。
- **对手修正系数**：3.5%/档是启发式，真人校准后应重标。
- **对手依赖**：同一用户面对不同水平 AI，CPL 会变；现在只在固定档位内比较。
- **样本少**：一局 20–40 个样本，噪声大；0.55/0.45 平滑只是缓冲，不是统计保证。

首个可靠对局采用快速定位：observed 权重 0.75、胜负 ±0.2；之后恢复 0.55/0.45、±0.15。

可靠定义为：该局至少 **3 个有效 CPL 样本**。没有可靠样本时（本地引擎、分析未完成、超短局），不消耗唯一的定位局，只按胜负轻推档位。
- **开局库只有第一手**：第二手之后仍可能进入引擎式开局。
- **Skill Level 语义**：Stockfish 的 Skill Level 不是人类 Elo，不能直接对外宣称。
- **level 小数**：`skill` 取整后，3.5 和 4 可能同 Skill，但温度和失误率不同。

## 6. 验证计划

1. 找 10–20 位不同水平用户，各下 5–10 局；记录 ACPL、胜负、主观「像不像人」。
2. 用 ACPL 分桶，重标 `acplToLevel` 和 `profileForLevel`。
3. 对比「固定 Skill 6」与「档位 + 失误层」的 ACPL/失误率/对局时长。
4. 真机验证 depth 8 / 1200ms 分析对帧率、发热、电量的影响；必要时降到 depth 7 或缩短上限。
5. 虚拟玩家离线压力测试见 `docs/m4-calibration.md`；它只能验证算法，不代表真人。
6. 只有在数据支持后才把 level 与「大约多少分」关联；对用户仍然不显示数字。

## 7. 代码位置

- `src/core/level.js`：档位、CPL、更新、参数。
- `src/core/human-engine.js`：MultiPV 采样、开局库、后台分析。
- `src/core/uci-engine.js`：MultiPV 搜索与 info 解析。
- `src/core/engine.js`：主引擎失败后的兜底与 API 转发。
- `src/app.js`：回合分析、CPL 累计、局间更新、隐藏 level 持久化。
