**本流程已冻结，不再讨论、不再重构。**
# Execute Run 执行向导（冻结版 · 最小阻力流程）

本文档记录 **已经最终确认并冻结的 Execute Run 执行流程**。  
目标是：在真实用户心理与工程可控性之间取得最优平衡，避免多设备 / passkey / 钱包语义混乱。

---

## 0. 触发时机与总体原则

- 用户点击 **Execute Run** 后，进入 **同一个执行向导 Modal**
- 从这一刻开始，用户心理预期就是：**我要付款了**
- 后续所有检查 / 失败 / 补齐，都被视为“执行流程的一部分”

---

## 1. 钱包检查（自动）

### 检查内容
- 钱包是否已连接
- 当前钱包是否已绑定到该 org + chain

### 行为
- 自动检查
- 不拆分多步骤
- 不通过时，仅展示一个按钮：
  - “绑定钱包 / 切换钱包”

### 约束
- 不自动反复弹出 connect modal
- 仅在用户点击按钮时触发连接
- 执行向导允许用户关闭（取消执行）

---

## 2. 提交 Execute Run（自动）

### 行为
- 前端调用后端 executeRun
- 后端将 run 从 draft 推进到 executing，并锁定 run（防并发/重复执行）
- 返回后续执行所需的上下文（按当前后端实际返回为准；此处不引入 “passkey intent” 概念）

### 语义
- executeRun 是“进入执行流程”的事实
- 不等同于链上提交
- executing 阶段必须可取消/可超时回收

---

## 3. 执行签名准备与签名（Tempo / 非 Tempo 分流）

本步骤是整个向导最关键的一步：

- **Tempo 链**：
  - 直接尝试调用 `sendTransactionSync`，由 SDK 内部完成所有 Access Key 授权与 WebAuthn 交互。
  - 若调用成功，直接进入下一步。
  - 若捕获到 `NotFound` 或 `NotAllowed` 错误，提示用户创建 Passkey。
  - 用户创建 Passkey 后，自动重试 `sendTransactionSync`。
  - 用户最多需进行两次确认：一次创建 Passkey，一次确认签名。

- **非 Tempo 的普通 EVM 链**：
  - 直接进入“提交链上交易”的钱包签名流程（由钱包完成签名）
  - **不做**以下任何事情：
    - Access Key 授权检查
    - passkey 检查 / 创建
    - WebAuthn

### 语义

- Access Key 授权、keyAuthorization 由 SDK 内部完成
- 业务代码不再显式判断、查询或管理 Access Key
- Tempo 路径的签名能力完全由 SDK 透明处理
- 向导不引入任何 passkey 心智负担

---

## 4. 上报 txHash / receipt 给后端（自动）

- 后端接收链上事实
- 推进 run 状态机
- 记录审计日志

---

## 5. 冻结结论

- 执行流程以 **Execute Wizard** 为唯一入口
- 不再区分“Preflight / Execute”两个阶段
- 所有能力补齐都发生在“我要付款”的语境中
- WebAuthn 只在 **真正需要签名时** 才触发，由 SDK 内部控制
- 多设备场景下不会产生假阳性

**本流程已冻结，后续功能只能在此语义下扩展。**