flowchart TD
    %% ====== 补充：Step 2 之前的完整入口流程（新增部分） ======
    U0["用户在 Run Detail 点击 Execute Run"] --> U1["打开 ExecuteWizardModal"]
    U1 --> U2["Step 1：钱包检查（自动）<br/>需要 address + chainId"]
    U2 -->|未连接钱包| U3["CTA：Connect Wallet<br/>(openConnectModal)"]
    U3 --> U2
    U2 -->|已连接| U4["检查钱包是否已绑定当前 org<br/>(API: hasBoundWallet(orgId, chainId, address))"]
    U4 -->|未绑定| U5["CTA：Bind / Switch Wallet<br/>(openBindModal)"]
    U5 --> U4
    U4 -->|已绑定| U6["Step 2：提交 executeRun（自动）<br/>(API: executeRun(runId, walletAddress))"]
    U6 --> A

    %% ====== 现有 mermaid（保持不变，只从 A 继续） ======
    A["Step 2 完成<br/>executeRun 已提交"] --> B{是否 Tempo 链?}

    B -- 否 --> Z["跳过 Step 3<br/>直接进入 Step 4<br/>EVM 钱包签名并上链"]

    B -- 是 --> C["Step 3（Tempo）开始"]

    C --> S1["尝试 sendTransactionSync<br/>(WebAuthn / AccessKey 由 SDK 内部处理)"]

    S1 -- 成功 --> N["Step 3 完成<br/>签名完成"]

    S1 -- NotFound / NotAllowed --> H["本机无可用 Passkey<br/>提示创建 Passkey"]

    H --> L["创建 Passkey<br/>navigator.credentials.create"]

    L --> S1

    N --> O["Step 4（Tempo）<br/>提交链上交易并等待回执"]