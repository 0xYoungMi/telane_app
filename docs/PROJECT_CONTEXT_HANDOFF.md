# Payrun Web 项目逻辑交接（新会话首读）

## 1) 项目目标与核心页面
- 前端项目：`payrun-webapp`（Next.js App Router + TypeScript）。
- 核心页面：
  - `/runs`：Run 列表页（已改为分页，10/页，按 `runIndex DESC`）。
  - `/runs/[runId]`：Run 详情页（Overview / Timeline / Items / 各种动作按钮）。
- 核心执行弹窗：
  - `ExecuteWizardModal`：首次执行。
  - `ExecuteResumeModal`：失败或中断后的恢复执行。

## 2) Run 状态机（前端认知）
- 主要状态：`draft -> ready -> executing -> submitted -> settled`。
- 异常状态：`partial_failed`、`failed`。
- `failed` 下有不同 failureReason（例如 `executing_timeout`、`tx_failed`），前端按钮和文案依赖该信息。

## 3) getRun 数据模型（当前已合并 timeline）
前端当前以 `Run` 为最终类型，已包含：
- `allTxCount: number`
- `hasTimeoutRetry: boolean`
- `timelineNodes: RunTimelineNode[]`
- `transactionSnapshots`

说明：
- 之前 `getTimeline` 的逻辑已收敛进 `getRun` 返回，页面应优先使用 `run.timelineNodes`。
- timeline 渲染和按钮状态都依赖 `status + failureReason + hasTimeoutRetry`。

## 4) Run Detail 按钮规则（现状）
- Draft 页头已加入 `Update` / `Delete` 入口（样式已做 tempo-like 调整）。
- Clone 按钮：用于 `failed + all tx failed` 的场景（与 Resume 互斥逻辑已调整）。
- Restart 按钮：基于 timeout 失败场景，且需要结合 `hasTimeoutRetry` 避免重复重试。
- Refresh 行为：已做“按状态轻重刷新”优化（避免冗余请求）。

## 5) ExecuteWizardModal 关键约束
- Step 2 必须是 RxJS 主流程驱动，不接受伪 RxJS 的 imperative 流。
- 多模式组合（custom fee token / access key / concurrent / scheduled）已大量对齐与回归。
- concurrent 模式下的签名/广播阶段文案与失败收口做过修整。
- access key limit update 和 fee token 额度逻辑做过多次修复。

## 6) ExecuteResumeModal 关键约束
- Resume 特有逻辑保留（不要强行完全照抄 Wizard）：
  - `processSlot`（本轮子集槽位）是 Resume 语义的一部分。
- 但 nonce 获取时机、错误格式化、阶段文案等应尽量和 Wizard 一致。
- 已修复关键点：
  - `sequenceSlot` 必须按 **allSequences** 计算，不能按 ready 子集重排（否则 nonceKey 错位）。
  - Scheduled 过期时应回退到 direct signing/broadcast，不再带 valid window 参数。
  - close/finalizing 状态曾出现残留，已加 reset 保护。
- 当前仍需警惕：
  - Retry/Refresh 时计数摘要与 round 状态一致性。

## 7) Items 模块（Run Detail）
- 表格已去掉 `#` 列，`Seq/Status` 改成地址旁小标签。
- 分页：默认 25/页。
- 工具条目前为：`Add`（下拉）+ `Select` + `Clear`（右对齐）。
- Select 模式下支持批量删除：`Remove (n)`，并有二次确认 modal。
- 批量删除已切到 `patchItems`，不再循环调用单条删除。

## 8) 当前构建阻塞（高优先级）
`pnpm run build` 目前被 `@noble/curves@1.9.1` TypeScript 报错阻塞：
- 报错点：`.../node_modules/@noble/curves/src/...` 的 `.ts` import extension。
- 关键事实：`viem@2.47.1` 在 package.json 中写死依赖 `@noble/curves: 1.9.1`。
- 常规 `pnpm up --latest` 不会自动解决这条锁定。

建议新会话优先做：
1. 固定依赖策略（优先不动业务代码）。
2. 跑 `build` 打通。
3. 再继续 UI/流程微调。

## 9) 新会话建议执行顺序
1. `git status --short` / `git log --oneline -5`
2. `pnpm run build` 复现当前阻塞
3. 先解决依赖构建问题
4. 再处理页面交互优化（避免在坏构建上叠加改动）

## 10) 本文档用途
- 这是交接文档，不是最终产品文档。
- 新会话先读本文件，再读对应文件实现细节：
  - `src/app/runs/[runId]/page.tsx`
  - `src/components/execute/execute-wizard-modal.tsx`
  - `src/components/execute/execute-resume-modal.tsx`
  - `src/lib/api/runs.ts`

