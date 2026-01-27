flowchart TD
    A[用户首次进入系统] --> B{是否已有组织?}

    B -- 否 --> C[打开 Onboarding 引导弹窗]
    B -- 是 --> Z[直接进入应用]

    C --> D{创建组织 / 加入组织?}

    D -- 创建组织 --> E[自动创建组织]
    D -- 加入组织 --> F[输入组织名称或 slug]
    F --> G[加入组织]

    E --> H[引导创建 Passkey]
    G --> H[引导创建 Passkey]

    H --> I[系统级 WebAuthn 创建 Passkey]
    I --> J[Passkey 创建成功]

    J --> K[显示成功状态 + 关闭按钮]
    K --> L[10 秒倒计时]
    L --> M[自动关闭 Onboarding 弹窗]