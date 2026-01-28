flowchart TD
    A[Open ExecuteWizardModal]

    A --> B{Wallet connected?}

    B -->|No| C[Guide user to connect wallet]
    C --> B

    B -->|Yes| D[Execute Run]

    D --> E[Prepare transaction]

    E --> F[Request wallet signature]

    F --> G{Signature result}

    G -->|Success| H[Submit transaction on-chain]

    G -->|Failed| I[Execution failed]

    H --> J{Transaction confirmed?}

    J -->|Yes| K[SubmitTx]

    J -->|No| I

    K --> L[Execution success]

    I --> M[Retry or close]