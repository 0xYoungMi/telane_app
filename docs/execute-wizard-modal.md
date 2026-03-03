# ExecuteWizardModal

当前 `ExecuteWizardModal` 是 fresh-only 的执行弹窗，用于第一次执行 run。下面内容基于当前代码逻辑整理，描述的是实际运行时行为，不是假设中的理想设计。

## 定位

- `ExecuteWizardModal` 只负责 fresh 执行。
- `resume` 已拆到单独的 `ExecuteResumeModal`。
- modal 分成两个 UI 阶段：
  - `Config`
  - `Executing`
- 执行逻辑由两个实例级 RxJS `Subject` 驱动：
  - `executeRunSubject`
  - `processTransactionsSubject`

## Config 阶段

用户可以在配置阶段设置：

- 是否使用 `scheduled`
- 是否使用 `concurrent`
- 是否使用 `access key`
- 是否使用自定义 `fee token`

### Scheduled 配置

当启用 `scheduled` 时，需要填写：

- `validAfter`
- `validBefore`

前端会实时校验：

- 时间格式是否合法
- `validAfter` 是否晚于当前时间
- `validBefore` 是否晚于当前时间
- `validBefore` 是否晚于 `validAfter`

如果不合法：

- `Start` 不会触发执行

### Access Key 配置

当启用 `useAccessKey` 时：

- 会从 IndexedDB 读取当前钱包最近的 access key
- 会读取链上 access key 状态
- 会读取当前 remaining limit
- 会根据：
  - run 金额
  - fee token
  - 是否同币支付
  计算本次执行所需额度

配置区域会展示：

- access key 到期时间
- token amount spending limit
- 当前 remaining limit
- 是否需要在执行前补额度

如果 access key 状态不满足执行条件：

- `Start` 不会触发执行

## 执行入口（RxJS 顶层结构）

当前执行主链由两个实例级 subject 驱动：

### 1. `executeRunSubject`

负责 Step 1：

- 点击 `Start` 时触发
- Step 1 retry 时触发

这条流的职责：

1. 把 UI 切到 `Executing`
2. 执行 `executeRun(...)`
3. Step 1 成功后，直接触发 `processTransactionsSubject.next()`

### 2. `processTransactionsSubject`

负责 Step 2：

- Step 1 成功后触发
- Step 2 retry 时触发

这条流的职责：

1. 读取当前 `WizardContext`
2. 生成本轮待处理的 `txSequence`
3. 把每个分片逐个展开成交易工作流
4. 按模式做：
   - `scheduled`
   - `direct + concurrent`
   - `direct + serial`
   三种分支处理

## `WizardContext` 的作用

当前 `WizardContext` 是每次 render 时同步写入 `wizardContextRef.current` 的“当前执行上下文”。

它保存的是本轮执行真正需要的输入：

- run 标识与 run 配置
- 当前连接地址和 chain
- 当前 items
- access key 相关状态
- `scheduled / validAfter / validBefore`
- `useConcurrentTx`
- 当前 `walletClient`
- 当前 `sendTransactionSync`
- 以及供流内调用的：
  - `dispatchTransactionEvent`
  - `submitBroadcastedTxsInBackground`

执行流在真正开始时会从 `wizardContextRef.current` 读取一次当前上下文，再进入本轮处理。

## Step 1：Executing Run

点击 `Start` 后：

1. 收起 `Execution Options`
2. 触发 `executeRunSubject.next()`

`executeRunSubject` 的处理逻辑：

1. 重置 UI 到执行态：
   - `phase = Executing`
   - Step 1 = `active`
   - Step 2 回到初始 pending
2. 校验当前连接钱包地址必须与 `runWalletAddress` 一致
3. 如果开启 `useAccessKey`：
   - 当前必须已有可用的 access key address
4. 调用：
   - `executeRun(runId, payload)`

提交的参数包括：

- `walletAddress`
- `feeTokenAddress`
- `scheduled`
- `validAfter`
- `validBefore`
- `concurrent`
- `useAccessKey`
- `accessKeyAddress`
- `accessKeyExpiresAt`
- `accessKeyTokenAmountLimit`

### Step 1 成功

- Step 1 标记为 `success`
- 立即 `processTransactionsSubject.next()`

### Step 1 失败

- Step 1 标记为 `failed`
- 保存错误文案
- 显示 `Retry`

## Step 2：Processing Transactions

Step 2 是当前 modal 的核心工作流，由 `processTransactionsSubject` 驱动。

### 总体结构

每次进入 Step 2 时：

1. 从 `wizardContextRef.current` 读取当前上下文
2. 按 `txSequence` 对 `items` 分组
3. 生成：
   - `sequences`
   - `sequencesToProcess`
4. 重置当前批次的 UI 计数
5. 把 `sequencesToProcess` 逐个展开到主工作流
6. 每个 sequence 依次经过：
   - 构造 payload
   - access key 前置处理
   - 获取 nonce
   - `prepareTransactionRequest`
   - 签名
   - 按模式缓存或立即广播
7. 使用：
   - `bufferCount(sequencesToProcess.length)`
   收齐本轮结果
8. 再进入：
   - `scheduled` 的统一提交
   - `concurrent` 的统一并发广播
   - `serial` 的成功收口

### 本轮待处理分片

前端会生成：

- `sequences`：所有 `txSequence`
- `sequencesToProcess`：本轮真正需要处理的分片

规则：

- `scheduled = true`
  - 本轮处理全部分片
- `scheduled = false`
  - 跳过已存在于 `broadcastedSequencesRef` 中的分片
  - 即只处理“尚未成功广播”的分片

这也是 retry 能跳过已成功分片的基础。

### Step 2 进入时的计数初始化

每轮开始时会发一个 `reset` 事件：

- `mode = scheduled / direct`
- `totalCount = 全部 sequence 数`
- `broadcastedCount = 已成功广播数`
- `failedCount = 0`

如果本轮 `sequencesToProcess.length === 0`：

- 直接进入完成态
- `scheduled` 显示 `Submitting to backend...`
- `direct` 显示当前已广播完成状态

## Step 2：单个 Sequence 的工作流

每个 `txSequence` 在主流里按顺序经过以下步骤。

### 1. 构造基础 transfer calls

对于当前 sequence：

- 找出该 sequence 下的全部 items
- 为每个 item 构造 `transferWithMemo`
- 得到当前 sequence 的 `calls`

同时会计算当前分片的：

- `nonceKey`

并生成当前 sequence 的基础 payload：

- `calls`
- `feeToken`
- `nonceKey`
- 若为 scheduled，还带：
  - `validAfter`
  - `validBefore`

### 2. Access Key 前置处理（仅第一次需要时执行）

如果当前启用了 `useAccessKey`，且本轮还没完成 access key 准备：

#### a. 检查 Access Key

- 阶段文案：`Checking access key status...`
- 优先使用当前上下文里的 `activeAccessKeyRecord`
- 否则从 IndexedDB 再次读取

如果 access key 不存在：

- 当前批次失败

#### b. 补额度（仅额度不足时）

如果：

- 不是新 access key
- 且 `needsAccessKeyLimitUpdate = true`

则：

- 阶段文案：`Updating access key limit...`
- 构造 `accountKeychain.updateSpendingLimit(...)`
- 调用 `sendTransactionSync.mutateAsync(...)`
- 等待 2 秒
- 本地更新 `remainingLimit`

#### c. 授权（仅新 access key 时）

如果：

- 当前是新 access key

则：

- 阶段文案：`Authorizing access key...`
- 构造 `accountKeychain.authorizeKey(...)`
- 调用 `sendTransactionSync.mutateAsync(...)`
- 等待 2 秒
- 本地更新：
  - `isNewAccessKey = false`
  - on-chain expiry
  - remaining limit

#### d. 构造本地 access key signer

完成前置步骤后：

- 用 IndexedDB 的 `keyPair`
- 构造 `accessKeyAccount`

后续所有分片都复用这一轮的 access key signer，不会每个分片重复授权。

### 3. 获取最新 nonce

进入签名阶段前，会先：

- 阶段文案：
  - serial direct：`Processing tx x of N`
  - 其他模式：`Signing N transactions...`

然后调用：

- `Actions.nonce.getNonce(publicClient, { account, nonceKey })`

拿到当前分片的最新 nonce。

### 4. 准备签名参数

拿到 nonce 后：

1. 把 `nonce` 转成 `prepareTransactionRequest` 需要的 `number`
2. 调用：
   - `prepareTransactionRequest(publicClient, ...)`

统一补齐签名前参数。

要求：

- `preparedRequest.gas` 必须存在
- `preparedRequest.maxFeePerGas` 必须存在

否则：

- 当前批次直接失败

### 5. Scheduled 模式下的签名前放大

如果当前是 `scheduled`：

- `gas = ceil(gas * 1.5)`
- `maxFeePerGas = maxFeePerGas * 3`

`maxPriorityFeePerGas` 保持 `prepareTransactionRequest` 的结果。

### 6. 签名

#### access key 签名

如果启用了 `useAccessKey`：

- 直接使用本地 signer：
  - `accessKeyAccount.signTransaction(preparedSigningRequest)`

#### wallet 签名

否则：

- 使用当前 `walletClient.signTransaction(...)`
- 传入：
  - `txPayloadBase`
  - `nonce`
  - `chain`
  - `gas`
  - `maxFeePerGas`
  - `maxPriorityFeePerGas`

得到当前分片的：

- `serializedTransaction`

## Step 2：按模式分流

签名完成后，按当前模式分三类处理。

### 1. `scheduled`

当前分片不会立即广播，而是先缓存成结果项。

当本轮所有分片收齐后：

- 阶段文案：`Submitting to backend...`
- 统一调用：
  - `submitScheduledTxRequests(runId, { entries, concurrent })`

每条 entry 包含：

- `txSequence`
- `nonceKey`
- `nonce`
- `validAfter`
- `validBefore`
- `serializedTransaction`
- 是否 access key 签名
- access key address（如有）
- fee token 信息

成功后：

- Step 2 = `success`

### 2. `direct + concurrent`

当前分片也不会立即广播，而是先缓存成结果项。

当本轮所有分片收齐后：

1. 阶段文案：
   - `Broadcasting N transactions...`
2. 用：
   - `Promise.allSettled(...)`
   并发执行所有 `sendRawTransaction`

#### fulfilled

对于成功分片：

- 记入 `broadcastedSequencesRef`
- 统一更新一次 `broadcastedCount`
- 把所有成功的 `{ txSequence, txHash }` 聚合起来
- 一次性调用：
  - `submitBroadcastedTxsInBackground(fulfilledEntries)`

#### rejected

对于失败分片：

- 记入 `failedSequencesRef`
- 更新 `failedCount`

如果存在任何失败：

- 抛出第一个失败原因
- 当前这一轮内层流失败
- Step 2 = `failed`
- 出现 `Retry`

如果全部成功：

- 更新完成文案
- Step 2 = `success`

### 3. `direct + serial`

这是最重要的直接执行模式。

行为是：

1. 当前分片签好后
2. 立即 `sendRawTransaction`
3. 成功后立刻：
   - 记入 `broadcastedSequencesRef`
   - 更新 `broadcastedCount`
   - 立刻调用：
     - `submitBroadcastedTxsInBackground([{ txSequence, txHash }])`
4. 再处理下一个分片

也就是说：

- 不是“先全部签完，再逐个广播”
- 而是“签一笔，发一笔，提交一笔，再下一笔”

如果某一笔失败：

- 当前这一轮立刻中断
- 后续分片不会继续执行
- 已成功分片保留成功
- Step 2 = `failed`
- 出现 `Retry`

Retry 后：

- 已成功分片因已在 `broadcastedSequencesRef` 中，会被跳过
- 未成功分片会重新进入本轮待处理集合
- 在 serial 语义下，效果等同于“从失败分片继续”

## `bufferCount(sequencesToProcess.length)` 的作用

当前 Step 2 使用：

- `bufferCount(sequencesToProcess.length)`

来收集本轮的结果项。

它的作用是：

- 不依赖主 `Subject` 完成
- 只按“本轮待处理分片数量”收齐当前批次结果

这样：

- `scheduled` 可以在收齐后统一提交后台
- `concurrent` 可以在收齐后统一并发广播
- `serial` 也可以在本轮全部处理完后做统一成功收口

## 错误处理

当前错误处理是：

- 把 `catchError(...)` 挂在“本轮内层 sequence 流”的末尾
- 而不是挂在长期存在的 `processTransactionsSubject` 主流上

这意味着：

- 当前一轮失败时，只结束这一轮
- 不会杀死外层主流
- `Retry` 仍然可以通过再次 `processTransactionsSubject.next()` 启动新的一轮

### 错误文案

错误最终会经过：

- `formatTransactionStageError(transactionStage, error)`

按当前阶段归类，例如：

- `Failed while checking access key status. ...`
- `Failed while updating access key limit. ...`
- `Failed while authorizing access key. ...`
- `Failed while submitting scheduled transactions. ...`
- `Failed while broadcasting transactions. ...`

同时，底层错误信息会先做裁剪：

- 优先提取 `Details: ...`
- 去掉冗长的：
  - `URL`
  - `Request body`
  - `Version`

避免整段 RPC 原始文本直接进 UI。

## Retry 语义

### Step 1 Retry

- 重新触发 `executeRunSubject.next()`
- 会再跑一轮新的 Step 1

### Step 2 Retry

- 先把 Step 2 的 failed 计数和错误状态重置为 pending
- 再触发 `processTransactionsSubject.next()`
- 外层主流仍然存活，所以会启动新的一轮 Step 2

direct 模式下：

- 已成功分片会因 `broadcastedSequencesRef` 被跳过
- 只重试未成功分片

## UI 展示语义

### Step 1

- `active`：执行 run 中
- `success`：run 已成功进入执行
- `failed`：执行 run 失败

### Step 2

文案会随阶段变化：

- `Checking access key status...`
- `Updating access key limit...`
- `Authorizing access key...`
- `Signing N transactions...`
- `Processing tx x of N`
- `Broadcasting N transactions...`
- `Submitting to backend...`

在 direct 模式下，还会显示：

- `x / total broadcasted`
- `y pending`
- 如果 `failedCount > 0`
  - `z failed`

## Close / Refresh 行为

- `Refresh status`
  - 手动调用 `refreshRun()`

- `Close`
  - 统一走关闭逻辑
  - 先 `refreshRun()`
  - 再关闭 modal

- 当 Step 1 和 Step 2 都成功：
  - 会进入自动倒计时关闭
  - 倒计时结束同样会先 `refreshRun()` 再关闭

## 当前代码下需要注意的现实点

### 1. 它已经是实例级 subject，不再是模块级全局流

- 每个 modal 实例各自持有：
  - `executeRunSubject`
  - `processTransactionsSubject`
  - 对应 subscription

避免了旧版本“模块级共享流”带来的实例串线问题。

### 2. 订阅建立在组件生命周期中

- RxJS 订阅在 `useEffect` 中建立
- 组件卸载时会 `unsubscribe()`

这样不会在 render 阶段直接做订阅副作用。

### 3. `WizardContext` 是 render 时同步更新的当前快照

- 每次 render 都会覆盖 `wizardContextRef.current`
- 这让流在启动时能读到最新上下文
- 但也意味着：如果未来继续扩展执行流，需要继续留意“执行中的流读取最新 context”这一设计边界

