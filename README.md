# Paseo 主线边栏（Mainline Sidebar）

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-%3E%3D0.20.0-6366F1.svg)](https://paseo.sh)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![React Native](https://img.shields.io/badge/React_Native-0.81-61DAFB.svg)](https://reactnative.dev/)

为 **[Paseo](https://paseo.sh)** 打造的侧边栏视图插件：只显示主线会话，按最近活跃的项目分组，点击直达原生会话页。界面跟随宿主主题与尺寸规格，支持英文与简体中文。

---

## 功能

### 主线聚焦
- 自动识别带 `paseo.main` 标签或标题以 `· 主` 结尾的交接主线；没有主线标记的会话沿父链归到最顶层祖先。
- 子会话卡在权限请求、报错或正在运行时，状态冒泡到所属主线；主线的排序和时间按整棵子树的最近活动计算。
- 当前打开的是子会话时，所属主线高亮，所属项目自动展开。
- 后台工作区里的会话不显示。
- 项目目录不是 git 仓库时，项目名后显示「无 git」小标签，提醒还没纳入版本管理。

### 分层与折叠
- 按项目排列时分三层：**已置顶 → 最近活跃（活跃项目、当前项目，加最近 6 个项目）→ 更早的项目（默认折叠）**。
- 项目可折叠，状态保存在本设备；折叠后项目图标右下角显示最紧急的状态。搜索、只看活跃或项目含当前会话时强制展开，此时折叠箭头不可点。
- 每个项目默认显示 5 条主线（活跃行和当前行始终显示），其余收进「显示更多」；按时间排列时每页 30 条。

### 状态
- 运行中：旋转的加载图标；需处理（含等待授权、报错）：铃铛轻摇两下后静止；空闲：弱化圆点。
- 顶部的需处理 / 运行中计数、主机切换上的指示用同一套铃铛和旋转图标；主机离线或出错时显示静态圆点。
- 所有动画共用模块级驱动，没有对应状态的行时自动停止。

### 主机、搜索与筛选
- 配置了多台主机时，顶部显示「全部」与各主机切换，带需处理 / 运行中 / 离线指示；只有一台主机时不显示。
- 主机离线或连接中且没有会话时，空状态说明连接状态。
- 搜索同时匹配项目名、会话标题、工作目录与主机名；选中单台主机搜不到时可一键改为在全部主机中搜索。
- 视图选项（设置图标）：「按项目 / 按时间」排列、「显示工作区」、「只看运行中与需处理」；活跃提示条上也能一键切换只看活跃。

### 工作区分组
- 项目内按工作区分组，只有一个工作区的项目也显示，层级为「项目 › 工作区 › 会话」，会话行比工作区标题缩进一级；工作区按其中最近的活动排序。
- 工作区标题前统一是文件夹图标，worktree（独立分支目录）是分支图标；名称与原生一致（工作区标题、名称或分支）。
- 点工作区标题打开该工作区，可在里面新建会话。
- 视图选项里的「显示工作区」可关闭分组，主线直接列在项目下；按设备保存。
- 按时间排列且开启分组时，副信息显示「项目 · 工作区」。

### 行操作
- 点会话行直接跳到原生会话页；会话行没有额外按钮。
- 项目标题右侧是菜单和折叠箭头：菜单里新建工作区、置顶 / 取消置顶。菜单按钮在桌面端悬停或键盘聚焦时显示，触屏端（`layout.compact` 或 iOS/Android）常驻显示，也可长按项目标题打开。

### 偏好
- 主机选择、排列方式、是否显示工作区、置顶、折叠按设备保存（`hub-prefs`，`scope: device`）。连续修改合并保存；保存冲突时重新读取后在最新值上重试一次，仍失败会提示并撤回。
- 偏好文档损坏或读取失败时，顶部提示条提供「重试」和「重置」。

---

## 安装与开启

```bash
paseo plugin install https://github.com/llt22/paseo-session-hub.git
```

1. 客户端与主机端均需 **Paseo `>= 0.20.0`**。
2. 打开 **Settings → Sidebar → Sidebar view**，选择「主线边栏」。侧边栏视图按设备保存，桌面端与手机端需各自选择一次。

---

## 目录结构

```text
session-hub/
├── client/
│   ├── mainline-sidebar-view.tsx  # 主视图：订阅数据、组装分层、顶部区域与菜单
│   ├── domain/                    # 纯函数
│   │   ├── agents.ts              # 主线识别、父会话、状态分类
│   │   ├── topology.ts            # 父链拓扑、子树状态冒泡、当前主线解析
│   │   ├── buckets.ts             # 项目分桶、分层、行数上限、项目身份色
│   │   ├── keys.ts                # 项目偏好 key（hostId::projectKey）与旧置顶 key 兼容
│   │   └── time.ts                # 相对时间
│   ├── components/
│   │   ├── agent-row.tsx          # 会话行
│   │   ├── project-section.tsx    # 项目标题行与其下的会话行
│   │   ├── section.tsx            # 分层标题、「显示更多」链接
│   │   ├── status-icon.tsx        # 状态图标与共享动画驱动
│   │   ├── host-switcher.tsx      # 主机切换
│   │   ├── menu.tsx               # 锚定在按钮旁的菜单浮层
│   │   ├── empty-state.tsx        # 空状态卡片、偏好异常提示条
│   │   ├── relative-time.tsx      # 时间文本（订阅分钟时钟）
│   │   └── interaction.ts         # 悬停/焦点显隐、菜单锚点测量
│   ├── theme.ts                   # 从宿主主题派生颜色、尺寸与样式
│   ├── i18n.ts                    # en / zh-CN 文案
│   ├── prefs.ts                   # 偏好读取与保存队列
│   └── clock.ts                   # 模块级分钟时钟
├── shared/
│   └── settings.ts                # 设备级偏好 Schema 与 ALL_HOSTS_ID
├── index.client.tsx               # 客户端入口（注册 addSidebarView）
├── paseo-plugin.json              # 插件清单（requirements.paseo >= 0.20.0）
├── package.json
└── tsconfig.json
```

界面只用 React Native 原语与 `@getpaseo/plugin/client/ui` 导出的组件，不依赖 DOM。

---

## 本地开发

```bash
bun run typecheck                 # 类型检查
paseo plugin reload session-hub   # 重新加载插件
paseo plugin logs session-hub     # 查看日志
```
