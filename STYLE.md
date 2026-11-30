# Autosign 悬浮面板设计规范（STYLE.md）

本规范定义 `autoSign.js` 注入 PMS 页面时的悬浮工具栏、设置面板、位置模板复核、AI 视觉定位进度与落章预览、以及本地台账弹窗的统一视觉与交互约定。

## 1. 宿主隔离与作用域 Token 白名单

- **严禁污染宿主页面**：所有自定义属性与基础样式必须限定在 `[data-theme="autosign"]` 作用域下，**禁止**写入 `:root`、`html`、`body` 或裸标签选择器（`button`、`input`、`select`、`table`），避免与 PMS 宿主页面的 Element UI 冲突。
- **单一数据源**：所有颜色、字体、间距、圆角、阴影与动效参数集中声明在 `AUTO_SIGN_UI_STYLES` 的 `[data-theme="autosign"]` 区块内，由 `ensureAutoSignStyles()` 幂等注入 `<style data-auto-sign-styles="true">`；禁止在样式规则或 JS 中散落硬编码色值。

| 分类 | Token | 值 | 用途与对比度要求 |
| :--- | :--- | :--- | :--- |
| 表面 | `--as-surface` / `--as-surface-subtle` / `--as-surface-hover` | `#ffffff` / `#f5f7fb` / `#ebf0f7` | 面板主底、柔和分区/信息槽、悬停态 |
| 文字 | `--as-ink` / `--as-ink-muted` | `#162033` / `#475569` | 主正文（≥15:1）、说明与辅助信息（≥6.9:1） |
| 边框 | `--as-border` / `--as-border-control` | `#dce3ee` / `#7d8da3` | 分区细线、交互控件边框（对白底 ≥3:1） |
| 主操作 | `--as-primary` / `--as-primary-hover` / `--as-primary-ink` | `#1565c0` / `#0f52a0` / `#ffffff` | 单一主操作按钮（对比度 5.74:1） |
| 浅主色 | `--as-primary-soft` / `--as-primary-border` / `--as-primary-soft-ink` | `#eef5ff` / `#8db9f2` / `#124894` | 选中态、次重点工具动作（对比度 8.1:1） |
| 危险/停止 | `--as-danger` / `--as-danger-ink` / `--as-danger-soft` / `--as-danger-soft-ink` | `#c62828` / `#ffffff` / `#fef2f2` / `#991b1b` | 运行中“停止运行”、删除模板、取消 AI 定位（≥5.6:1） |
| 成功 | `--as-success-soft` / `--as-success-border` / `--as-success-ink` | `#eefaf2` / `#7ad99c` / `#166534` | 可用状态、预检通过、AI 命中（6.9:1） |
| 警告 | `--as-warning` / `--as-warning-soft` / `--as-warning-soft-ink` | `#a15c00` / `#fff8eb` / `#8a4b00` | 预警主按钮（5.4:1）、等待态/运行中只读提示（6.1:1） |
| 焦点环 | `--as-focus` | `#1565c0` | 2px 瞬时 `:focus-visible` 焦点环（≥4.5:1） |
| 间距 | `--as-space-1` ~ `--as-space-5` | `4px / 8px / 12px / 16px / 20px` | 严格遵守 4px 网格步进 |
| 圆角 | `--as-radius-sm` / `md` / `lg` / `pill` | `6px / 8px / 10px / 999px` | 控件 6px、面板与弹窗 10px、状态胶囊 999px |

## 2. 按钮与控件层级规则

同一视觉区域内只保留一个实心主操作按钮，避免高饱和按钮并排争夺注意力：

1. **主操作（`.as-btn--primary`）**：实心深钴蓝，用于核心推进动作（`运行`、`确认保存`、`确认落章`、`使用 AI 定位`、`测试连接 / 检测视觉能力`）。
2. **停止/强警示（`.as-btn--danger-solid` / `.as-btn--warning`）**：仅用于高优先级中断动作（运行中的`停止运行`、校对预警中的`暂停人工调整`）。
3. **次重点浅色动作（`.as-btn--soft`）**：浅蓝底深蓝字，用于学习模板、重新学习、查看台账、导出日志、九宫格当前选中项。
4. **中性次操作（`.as-btn--secondary`）**：白底深框，用于`设置`、`修改模板名称`、`手动定位`、`改为手动`、`导出 CSV`、`关闭`及步进器 `-`/`+`。
5. **危险描边（`.as-btn--danger`）**：红框红字，用于`删除当前模板`、`取消本次 AI 定位`、`取消`。
6. **轻弱动作（`.as-btn--ghost`）**：弱边框灰字，用于`本次不再提示`等次要退出选项。
7. **八态齐备**：所有按钮与表单控件统一支持默认、悬停（`@media (hover: hover)`）、按压（`translateY(1px)`）、瞬时 `:focus-visible` 焦点环、禁用态三通道（`opacity: 0.55` + `cursor: not-allowed` + 原生 `disabled`），且按钮文字 `white-space: nowrap` 防折行。

## 3. 布局、数据可读性与无障碍

- **禁止卡片套卡片**：设置面板外层为独立悬浮容器，内部各模块通过 `1px solid var(--as-border)` 分隔线与浅底区分，不再嵌套多层带边框圆角卡片。
- **数字等宽防抖动**：计时器（`0.8s`）、置信度百分比、坐标读数、步进器数值及台账时间列统一使用 `font-variant-numeric: tabular-nums`。
- **落章预览防遮挡**：PDF 画布上的 AI 预落章/预签名框将中心十字准星与底部白底铭牌分离，确保准星中心清晰可见且不遮挡文字。
- **可关闭与键盘支持**：设置面板顶部提供固定标题栏与带 44×44 扩展热区的关闭按钮（`×`），设置面板与本地台账弹窗均支持 `Escape` 键与点击遮罩/外部关闭。
- **窄窗口防溢出**：悬浮栏与侧边面板使用 `max-width: calc(100% - 16px)` 与 `max-height: calc(100dvh - ...)`，禁止使用 `100vw`。

## 4. 动效硬参数

- **只做合成层过渡**：仅过渡 `background-color`、`border-color`、`color`、`transform`、`opacity`，时长 `--as-dur-micro: 100ms` / `--as-dur-short: 160ms`，缓动 `cubic-bezier(0.2, 0, 0, 1)`。
- **进度条零重排**：AI 定位进度条使用 `width: 100%` + `transform-origin: left center` + `transform: scaleX(...)`，禁止对 `width` 做动画。
- **减少动态兜底**：统一提供 `@media (prefers-reduced-motion: reduce)` 规则，关闭全部过渡与按压位移；焦点环始终瞬时出现，不做淡入动画。

## 5. 反模式黑名单

- 禁止使用 `transition: all`，禁止动画化 `width`、`height`、`top`、`left`。
- 禁止使用低对比度原生框架色（如 `#409EFF`、`#67C23A`、`#faad14` 配白字，均低于 WCAG AA 4.5:1）。
- 禁止使用 `onmouseover` / `onmouseout` 改写内联样式替代 CSS 伪类。
- 禁止在统计栏或标签中拼接多枚中点（`A · B · C · D`）或以 Emoji 作为功能图标。
- 禁止在 VM 单测覆盖的悬浮函数内假设 `classList` 或 `document.head` 存在，必须保持最小 DOM 兼容。
