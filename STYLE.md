# Autosign 悬浮面板设计规范（STYLE.md）

本规范定义 `autoSign.js` 注入 PMS 桌面端页面时的悬浮控制条与签章设置面板的视觉与交互约定（仅面向桌面端，保障 ≥760px 窄桌面窗口可用）。

## 1. 宿主隔离与作用域 Token 白名单

- **严禁污染宿主页面**：所有自定义属性与样式规则必须显式限定在 `[data-theme="autosign"]` 作用域下，**禁止**写入 `:root`、`html`、`body` 或裸标签选择器（`button`、`input`、`select`、`table`），避免与 PMS 宿主页面的 Element UI 冲突。
- **单一数据源**：所有颜色、字体、间距、圆角、阴影与动效参数集中声明在 `AUTO_SIGN_UI_STYLES` 的 `[data-theme="autosign"]` 区块内，由 `ensureAutoSignStyles()` 幂等注入 `<style data-auto-sign-styles="true">`；禁止在 JS 中散落硬编码色值。

| 分类 | Token | 值 | 用途与对比度要求 |
| :--- | :--- | :--- | :--- |
| 表面 | `--as-surface` / `--as-surface-subtle` / `--as-surface-hover` | `#ffffff` / `#f5f7fb` / `#ebf0f7` | 面板主底、柔和分区槽、悬停态 |
| 文字 | `--as-ink` / `--as-ink-muted` | `#162033` / `#475569` | 主正文（≥15:1）、说明与辅助信息（≥6.9:1） |
| 边框 | `--as-border` / `--as-border-control` | `#dce3ee` / `#7d8da3` | 分区细线、交互控件边框（对白底 ≥3:1） |
| 主操作 | `--as-primary` / `--as-primary-hover` / `--as-primary-ink` | `#1565c0` / `#0f52a0` / `#ffffff` | 空闲态“运行”按钮（对比度 5.74:1） |
| 浅主色 | `--as-primary-soft` / `--as-primary-border` / `--as-primary-soft-ink` | `#eef5ff` / `#8db9f2` / `#124894` | 九宫格当前选中项、导出日志按钮（对比度 8.1:1） |
| 停止/错误 | `--as-danger` / `--as-danger-ink` / `--as-danger-soft` / `--as-danger-soft-ink` | `#c62828` / `#ffffff` / `#fef2f2` / `#991b1b` | 运行中“停止运行”、错误状态胶囊（≥5.6:1） |
| 成功 | `--as-success-soft` / `--as-success-border` / `--as-success-ink` | `#eefaf2` / `#7ad99c` / `#166534` | 成功状态胶囊（6.9:1） |
| 警告 | `--as-warning-soft` / `--as-warning-border` / `--as-warning-soft-ink` | `#fff8eb` / `#e9b963` / `#8a4b00` | 等待态胶囊、运行中只读提示（6.1:1） |
| 焦点环 | `--as-focus` | `#1565c0` | 2px 瞬时 `:focus-visible` 焦点环（≥4.5:1） |
| 间距 | `--as-space-1` ~ `--as-space-4` | `4px / 8px / 12px / 16px` | 严格遵守 4px 网格步进 |
| 圆角 | `--as-radius-sm` / `lg` / `pill` | `6px / 10px / 999px` | 控件 6px、容器 10px、进度胶囊/圆点 999px（状态胶囊 16px，窄桌面收敛至 10px） |

## 2. 按钮与控件层级规则

同一视觉区域内只保留一个实心主操作按钮：

1. **主操作（`.as-btn--primary`）**：实心深钴蓝，用于空闲态`运行`。
2. **停止中断（`.as-btn--danger-solid`）**：实心深红，用于运行态`停止运行`。
3. **次重点浅色动作（`.as-btn--soft` / `.as-btn--choice[data-active="true"]`）**：浅蓝底深蓝字，用于`导出日志`及九宫格当前选中项。
4. **中性次操作（`.as-btn--secondary` / `.as-btn--choice` / `.as-btn--stepper`）**：白底深框，用于`设置`、未选九宫格及步进器 `-`/`+`；运行中`设置`保持可点击与清晰边框，展开面板时无论空闲或运行统一使用浅蓝激活态（`[data-open="true"]` 优先级高于 `[data-running="true"]`）。
5. **状态齐备（区分禁用操作与只读回显）**：按钮统一支持默认、悬停（`@media (hover: hover)`）、按压（`translateY(1px)`）、瞬时 `:focus-visible` 焦点环与原生 `disabled`；不可操作按钮使用 `opacity: 0.55` + `cursor: not-allowed`，而运行中**当前生效配置回显**（九宫格选中项、勾选框）保持高可读对比（不叠加双层透明），避免难以辨认当前配置。

## 3. 布局、无障碍与动效硬参数

- **禁止卡片套卡片与同心圆角**：设置面板内部各区块用 `1px solid var(--as-border)` 分隔线与浅底区分，不嵌套多层圆角卡片；工具栏采用 `4px` 对称内边距配合 `6px` 按钮圆角构成 `10px` 同心外圆角。
- **步进器左锚线同行排布**：`查询间隔`、`文件加载超时` 采用“标题居左 + 步进器居右”单行排布，与其余区块保持统一左对齐基线，保证 `760×720` 窄桌面下无需滚动即可完整呈现面板；运行中只读提示条（带 `1px solid var(--as-warning-border)` 描边）置于标题栏正下方首屏可见。
- **数字等宽与胶囊层级**：步进器数值与顶部固定进度小胶囊（`.as-progress-pill`，如 `已签 12/45`、`已签 12/45 (+5)`）统一使用 `font-variant-numeric: tabular-nums`；进度胶囊平时保持中性浅底（全部清空完成时切换浅绿），把蓝/黄/红语义色专留给右侧状态胶囊，避免双蓝黏连或与可点击按钮撞色；窄桌面（`≤960px`）收窄状态胶囊上限并收敛圆角至 `10px`，避免遮挡宿主顶栏右侧信息。
- **虚拟落点预览**：在签字页切换九宫格位置时，通过独立固定层 `.as-pos-preview`（`pointer-events: none`）在画布上展示 2 秒半透明虚线框、蓝色中心点与铭牌，不改写宿主元素定位，选底行或贴近视口底边时铭牌自动翻至虚线框上方防出界，切选项/关面板/开始运行时立即清除。
- **可关闭与防遮挡**：设置面板顶部带固定标题栏与 44×44 扩展热区关闭按钮（`×`），支持 `Escape` 与点击外部关闭，打开时按工具栏实测底部位置动态定位 `top` 与 `max-height: calc(100dvh - ...)`，避免窄桌面折行重叠；禁止使用 `100vw`。
- **动效限制**：仅过渡 `background-color`、`border-color`、`color`、`transform`，时长 `--as-dur-micro: 100ms` / `--as-dur-short: 160ms`，缓动 `cubic-bezier(0.2, 0, 0, 1)`，并支持 `@media (prefers-reduced-motion: reduce)` 关闭全部过渡与位移。

## 4. 反模式黑名单

- 禁止使用 `transition: all` 或动画化布局属性（`width`、`height`、`top`、`left`）。
- 禁止使用低对比度框架色（如 `#409EFF`、`#67C23A`、`#faad14` 配白字）。
- 禁止使用 `innerHTML`、`onmouseover` / `onmouseout` 内联事件改样式。
- 禁止在工具栏或提示中使用 Emoji 作为功能图标或拼接多枚中点。
- 禁止假设 `document.head` 必存在，保持最小 DOM 兼容。
