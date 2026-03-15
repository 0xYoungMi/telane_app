

# Telane UI Style Contract（Tempo-Inspired, SaaS-Native）

> **目标声明（不可动摇）**  
> **外观像 Tempo**（字体 / 色彩 / 克制 / 账本感）  
> **结构仍然是 SaaS**（分区 / 状态 / 操作可达）  
>  
> 本文档是 **开发期硬性参考指标**，用于约束所有页面的 UI 决策，避免风格漂移。  
> 当实现存在争议时，以本文档为最终裁决依据。

---

## 0. 总体原则（最高优先级）

1. **账本感是“表达方式”，不是“页面结构”**
   - 可以借用账本的视觉语言
   - 不复制账本的线性阅读结构

2. **结构服从业务，风格服从 Tempo**
   - 布局：为 SaaS 任务效率服务
   - 视觉：为链上可信度服务

3. **克制优先于美观**
   - 宁可少一个视觉强化，也不多一个装饰元素

---

## 1. 页面结构（SaaS 骨架，不可反向）

### 1.1 允许的主结构
```
[ Context / Overview ]     ← 业务上下文（SaaS）
[ Status / Lifecycle ]     ← 状态表达（账本语义）
---------------------------------------------
[ Timeline / History ]     ← 历史感（账本语义）
---------------------------------------------
[ Items / Workspace ]     ← 操作区（SaaS）
```

### 1.2 禁止的结构
- ❌ 单列纵向“收据式”强制阅读
- ❌ 主操作只能通过滚动才能看到
- ❌ 多个 Primary Action 并列出现

---

## 2. 字体与排版（Tempo 风格核心）

### 2.1 字体分工（硬性）
- **Monospace（必须）**
  - 地址 / Hash / Tx / RunId / ItemId / TokenAddress
- **Sans-serif**
  - 说明文本 / 标签 / 状态描述

### 2.2 字号权重规则
- **终值字段（Final Value）**
  - 字号 ≥ Primary Button
  - 字重 ≥ Primary Button
- **状态文本**
  - 比说明文本更亮
  - 比终值字段更弱

---

## 3. 颜色系统（Tempo 克制原则）

### 3.1 基础色
- **灰阶优先**
  - 高对比黑 / 白 / 灰
- **彩色极少**
  - 只用于“语义”，不用于“装饰”

### 3.2 状态色规则
- 成功 / 失败：
  - 文本颜色 or 小圆点 + 文本
  - ❌ 禁止大面积背景色块
- 环境（Testnet / Mainnet）：
  - 永远存在
  - 永远是第三视觉层

---

## 4. 容器与组件（反 Dashboard 化）

### 4.1 容器规则
- **减少 Card / Shadow / 大圆角**
- **优先 Divider / 线性分隔**
- 页面更像：
  - 一份账单
  - 而不是一组 Widget

### 4.2 表格规则（非常重要）
- 行高偏紧
- 分隔线弱
- Hover 极弱或无
- ❌ 不引入“可编辑表格”的强暗示（checkbox / bulk）

---

## 5. 操作与交互（Operation Minimalism）

### 5.1 操作数量约束
- 每个页面 **最多一个 Primary Action**
- 其余操作：
  - Secondary Button
  - 或 Text Link

### 5.2 操作位置
- Primary Action：
  - 永远可达（无需滚动）
- 危险操作：
  - 永远显式确认
  - 不隐藏在 Icon-only 里

---

## 6. 状态与时间（账本式表达）

### 6.1 状态表达
- 状态是“事实描述”，不是“情绪提示”
- 使用文本语义（Executing / Submitted / Failed）

### 6.2 时间规则
- 时间用于建立因果顺序
- 字号小、对比弱
- 精度克制（不炫秒）

---

## 7. 信息层级裁决表（开发自检）

当你在写 UI 时，逐条自检：

| 问题 | 是 | 否 |
|---|---|---|
| 这是链上事实或终值吗？ | ⬆ 提升视觉权重 | ⬇ 弱化 |
| 这是只读但关键的信息吗？ | ⬆ 提升 | ❌ 不因不可点而弱化 |
| 这是操作吗？ | 限制为一个 Primary | ❌ 不并列 |
| 这是环境/上下文吗？ | 第三层显示 | ❌ 不抢主视觉 |
| 这是装饰吗？ | ❌ 删除 |  |

---

## 8. 明确的反模式（禁止）

- ❌ Stripe / Linear 风格的彩色 Dashboard
- ❌ Badge / Pill 滥用
- ❌ Icon-only 重要信息
- ❌ 组件炫技（复杂 Hover / 动画）

---

## 9. 一句话执行准则（给开发者）

> **让页面“看起来像账本”，但“用起来像 SaaS”。**  
>  
> **当犹豫时，选择更克制、更灰阶、更像 Tempo Explorer 的那一边；  
> 当效率受影响时，结构优先，风格让步。**

---

**本文件为 Telane UI 的长期约束文档。  
任何新页面 / 大改动，必须先对照本 Contract 自检。**

---

## 10. 统一文本样式规范表 (Single Source of Truth)

基于对 Header, Sidebar, Homepage, Layout, CreateOrgModal 的扫描，以下是文本样式现状分析与规范建议。

### 10.1 统一文本样式规范表 (Recommended Text Style Specification)

| 语义角色 (Semantic Role) | 推荐 Class 组合 | 允许 tempo-mono? | 备注 |
| :--- | :--- | :--- | :--- |
| **App Title** | `text-base font-bold tracking-tight text-foreground` | No | 如 Header 中的 "Telane" |
| **Modal / Card Title** | `tempo-text-card-title` | No | 如 CreateOrgModal 标题 |
| **Section Title** | `text-[13px] font-semibold text-foreground` | **Yes** | 侧边栏、表格上方的标题 |
| **Field Label (Small)** | `tempo-text-field-label` | **Yes** | 表单标签、Metrics 标签 |
| **Field Label (Inline)** | `text-[13px] tempo-muted` | **Yes** | 如首页顶部的 "Name:", "Slug:" |
| **Body / Description** | `tempo-text-body` | No | 解释性文本 |
| **Data Value / Numeric** | `text-[13px] font-medium tempo-numeric` | **Yes** (Numeric) | 表格数据、金额、统计数字 |
| **Address / Hash** | `text-[13px] tempo-numeric` | **Yes** (Numeric) | 钱包地址、哈希值 |
| **Nav Link / Action** | `tempo-text-action` | **Yes** (Nav) | 侧边栏链接、按钮文字 |
| **Status Tag** | `text-[10px] uppercase tracking-wide font-medium` | No | 状态胶囊或文本 |
| **Table Header** | `text-[13px] tempo-muted tracking-wider` | **Yes** | 表格列头 |

### 10.2 样式不一致清单 (Inconsistency List)

以下列出代码中偏离上述“推荐规范”或同一语义使用了不同样式的地方。

#### A. 标签 (Label) 样式混乱
存在 **10px, 11px, 12px, 13px** 多种尺寸，以及是否 **Uppercase/Mono** 的不一致。

*   **CreateOrgModal.tsx:48**
    *   使用: `text-[11px] uppercase tracking-wider tempo-muted tempo-mono font-medium`
    *   *差异*: 使用了 11px 和 tempo-mono。
*   **page.tsx:157 (Summary Metrics)**
    *   使用: `text-[10px] uppercase tracking-wider tempo-muted font-medium`
    *   *差异*: 使用了 10px，**未**使用 tempo-mono。
*   **header.tsx:182 (Org Select Trigger)**
    *   使用: `text-[10px] tempo-mono tempo-muted uppercase`
    *   *差异*: 顺序不同，无 tracking-wider。
*   **header.tsx:317 (Passkey Label)**
    *   使用: `text-[10px] text-muted-foreground font-medium uppercase tracking-widest`
    *   *差异*: 使用了 `text-muted-foreground` 而非 `tempo-muted`，tracking 为 `widest`。
*   **header.tsx:329 (Address Label)**
    *   使用: `text-[12px] tempo-numeric tempo-muted`
    *   *差异*: 使用了 12px 和 `tempo-numeric`（通常用于数字而非标签），未大写。

#### B. 区域标题 (Section Title) 不一致
*   **sidebar.tsx:22 ("Navigation")**
    *   使用: `text-[13px] tempo-muted tempo-mono`
    *   *差异*: 颜色为 Muted。
*   **page.tsx:178 ("Recent Runs")**
    *   使用: `text-[13px] tempo-mono font-semibold`
    *   *差异*: 颜色为默认 (Foreground)，字重为 Semibold。
*   **header.tsx:316 ("Execution Identity")**
    *   使用: `text-sm font-bold`
    *   *差异*: 使用了 text-sm 和 Bold，非 Mono。

#### C. 数据值 (Values) 与 数字 (Numeric) 不一致
*   **page.tsx:158 (Metrics Value)**
    *   使用: `text-[11px] font-bold tempo-numeric`
    *   *差异*: 尺寸较小 (11px)，字重 Bold。
*   **page.tsx:212 (Table Period)**
    *   使用: `text-[13px] font-medium tempo-numeric`
    *   *现状*: 符合推荐。
*   **header.tsx:342 (Address Display)**
    *   使用: `text-[15px] tempo-numeric text-foreground/90`
    *   *差异*: 尺寸较大 (15px)。
*   **page.tsx:114 (Org Name Value)**
    *   使用: `text-[13px] font-semibold tempo-mono`
    *   *差异*: 使用了 `tempo-mono` 而非 `tempo-numeric`（虽类似但语义不同），字重 Semibold。

#### D. 导航与按钮 (Nav & Action)
*   **sidebar.tsx:35 (Nav Link)**
    *   使用: `tempo-mono h-9 text-[13px] ... font-medium`
    *   *现状*: 使用了 Mono 字体。
*   **header.tsx:259 (Create New Org)**
    *   使用: `font-medium` (继承 text-sm)
    *   *差异*: 未使用 `text-[13px]` 或 Mono，与侧边栏不一致。

#### E. 状态文本 (Status)
*   **page.tsx:216 (Run Status)**
    *   使用: `text-[10px] font-medium uppercase tracking-wide`
    *   *现状*: 规范。
*   **header.tsx:390 (Network Status)**
    *   使用: `text-xs font-bold text-foreground`
    *   *差异*: 使用了 text-xs (12px) 和 Bold，未大写。
