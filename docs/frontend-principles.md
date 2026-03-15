# Telane 前端工程原则（Frontend Principles）

> 适用范围：Telane Web App  
> 目标：高密度信息、低歧义、可审计、可长期维护  
> 读者假设：专业工程师 / 财务 / 运营用户

---

## 0️⃣ 字体 / 分辨率 / 视觉基线（必须遵守）

### 字体（Typography）
- **Primary Font**：`Inter`
- **Fallback**：`system-ui, -apple-system, BlinkMacSystemFont`
- **不使用**：装饰性字体、等宽字体（除非展示 hash / address）

#### 字号约定
- Page Title：`20px / font-medium`
- Section Title：`14px / font-semibold`
- Table Header：`12px / font-medium`
- Table Cell：`12px / font-normal`
- Secondary / Hint：`11px / text-muted`

> 原则：**信息密度优先，可读性不靠放大字体解决**

---

### 分辨率 / 布局
- **目标分辨率**：`1440 × 900`
- **最小支持宽度**：`1200px`
- **布局方式**：
  - 固定宽度居中
  - 不做响应式断点
  - 允许横向滚动（Table）

---

### 行高 / 间距
- Table Row Height：`32px`
- Section Vertical Gap：`16–24px`
- Page Padding：`24px`

---

## 1️⃣ Desktop-first，拒绝伪兼容
- 仅支持桌面浏览器（Chrome / Safari / Firefox）
- 不做移动端适配
- 不为响应式牺牲信息密度
- 表格允许横向滚动，不允许折行破坏结构

---

## 2️⃣ Table 是核心，不是组件
- Table 是主要工作界面
- 所有关键操作围绕 Table 展开
- Table 的状态 = 系统状态的真实映射
- 不做花哨交互，只做可读交互

---

## 3️⃣ 状态驱动 UI，不做推断
- UI 不猜测状态
- UI 不提前乐观展示结果
- 后端返回什么状态，就展示什么状态
- 前端计算的 `ready` 仅用于 UX 提示
- 前端不缓存任何业务实体

---

## 4️⃣ 信息完整 > 视觉简洁
- 宁愿多一列，不合并关键字段
- 宁愿多一行解释，不用图标暗示
- 数字 / 地址 / 时间必须完整展示
- Tooltip 只用于补充，不用于隐藏关键信息

---

## 5️⃣ 错误必须就地暴露
- 错误显示在发生的行 / 单元格
- 不集中在 toast
- 不使用“操作失败”这类模糊提示
- 错误必须可定位、可理解、可复现

---

## 6️⃣ UI 不创造业务语义
- UI 不引入新状态
- UI 不发明中间状态
- UI 不包装业务流程
- 所有业务语义必须能在 API / DB 中找到对应

---

## 7️⃣ 极速模式是 UX 简化，不是逻辑捷径
- 极速模式 ≠ 少校验
- 极速模式 ≠ 少状态
- 只是减少确认步骤和跳转
- 后端逻辑一视同仁

---

## 8️⃣ 可解释性优先于效率
- 每一步状态变化要能解释
- 每一次失败要能复盘
- Timeline 是产品的一部分，不是日志

---

## 9️⃣ 不为未来可能牺牲当下清晰度
- 不提前设计多链 UI
- 不提前抽象多 Token 选择器
- 不提前支持复杂审批流
- 用真实需求驱动复杂度

---

## 🔟 代码与实现原则
- 不写聪明代码
- 不写省行数代码
- 不写“以后再懂”的代码
- 所有逻辑一眼可读

---

## 附：UI 技术约定
- UI 组件：shadcn/ui
- Table 逻辑：TanStack Table
- 样式：Tailwind（仅使用 spacing / color / typography）
- 不引入重型 UI 框架（MUI / AntD / Prime）

---
 
## 1️⃣1️⃣ Next.js（Client-driven）开发原则

### 页面与数据获取
- 页面使用 Client Component
- 数据通过 API 获取
- 前端状态仅限请求态 / UI 态
- 禁止在前端生成或推断业务状态（run / item / chain）

---

### 状态分层约定
- UI State：loading / submitting / dialog / hover / checkbox
- URL State：pagination / filter / sort
- Business State：只来自 API / DB

---

### 页面刷新视为正常行为
- 刷新页面重新获取真实状态
- 不依赖前端缓存维持“假连续性”

---

### URL 即状态入口
- 页面状态必须可通过 URL 重建
- 不依赖内存状态恢复页面
- 刷新 / 复制链接后行为一致

---

### 前端不承担一致性责任
- 不做跨页面状态同步
- 不做乐观更新
- 一切一致性由后端 / worker 保证
