# Access Key 授权可选流程（用户选择 + 过期时间）

目标：让用户在发起交易前**自行选择**是否使用 Access Key，以及授权的过期时间。根据选择决定是否执行 `signKeyAuthorization`。

---

## 流程概览

1. **用户选择**
   - 是否启用 Access Key（开关）
   - 过期时间（如：1 小时 / 1 天 / 自定义时间戳）

2. **根据选择执行逻辑**
   - **启用 Access Key** → 生成 access key 并签名 `signKeyAuthorization`
   - **不启用** → 直接使用主账户签名交易

3. **记录用户选择**（可选）
   - 存 localStorage 或服务端，用于复用

---

## 关键原则

- Access Key 只是“子密钥”，用于降低主账户频繁弹窗的频率。
- 不启用 Access Key 时，主账户仍然可以直接签名交易。
- 授权过期时间由用户控制，过期后自动失效。

---

## UI 示例（伪代码）

```tsx
const [useAccessKey, setUseAccessKey] = useState(true)
const [expiryHours, setExpiryHours] = useState(24)

// 示例选择器
<Switch checked={useAccessKey} onCheckedChange={setUseAccessKey} />
<Select value={expiryHours} onValueChange={setExpiryHours}>
  <SelectItem value={1}>1 hour</SelectItem>
  <SelectItem value={24}>24 hours</SelectItem>
  <SelectItem value={168}>7 days</SelectItem>
</Select>
```

---

## 执行示例（主账户 / Access Key 二选一）

> 说明：以下示例使用 `viem/tempo` Account 的 `signKeyAuthorization`。

```ts
import { Account } from 'viem/tempo'
import { WebCryptoP256 } from 'viem/tempo'

type AccessKeyChoice = {
  enabled: boolean
  expiryHours: number
}

async function buildAccountForExecution(
  rootAccount: Account.RootAccount,
  choice: AccessKeyChoice,
) {
  if (!choice.enabled) {
    return { account: rootAccount, keyAuthorization: undefined }
  }

  const expiry = Math.floor(Date.now() / 1000) + choice.expiryHours * 3600
  const keyPair = await WebCryptoP256.createKeyPair()
  const accessKey = Account.fromWebCryptoP256(keyPair, { access: rootAccount })

  const keyAuthorization = await rootAccount.signKeyAuthorization(accessKey, {
    expiry,
    // 可选：limits
    // limits: { ... }
  })

  return { account: accessKey, keyAuthorization }
}
```

---

## 交易示例（基于用户选择）

```ts
const choice = { enabled: useAccessKey, expiryHours }
const { account, keyAuthorization } = await buildAccountForExecution(rootAccount, choice)

const receipt = await sendTransactionSync.mutate({
  calls,
  account,
  keyAuthorization,
})
```

---

## 行为总结

- **启用 Access Key**：
  - 会额外生成 access key 并调用 `signKeyAuthorization`
  - 后续交易用 access key 签名

- **不启用 Access Key**：
  - 不做授权
  - 直接用主账户签名交易（弹 WebAuthn）

---

## 可选：持久化用户选择

```ts
localStorage.setItem('accessKeyChoice', JSON.stringify({ enabled, expiryHours }))