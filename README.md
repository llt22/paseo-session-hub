# Paseo 主线边栏（Mainline Sidebar）

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-%3E%3D0.18.0-6366F1.svg)](https://paseo.sh)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![React Native](https://img.shields.io/badge/React_Native-0.81-61DAFB.svg)](https://reactnative.dev/)

为 **[Paseo](https://paseo.sh)** 打造的自定义侧边栏视图插件，采用**最近活跃项目 → 主线会话**的渐进分层架构（多主机环境下自动附带主机切换），直接接管 Paseo 左侧边栏并直达右侧原生完整会话页。

---

## 核心特性

### 1. 多主机平铺切换
- **一键切主机**：存在多台已连接主机时，顶部平铺展示「全部」与各台主机胶囊，仅在主机存在需处理、运行中或离线状态时显示微弱指示点。
- **离线感知**：选中离线或重连中的主机时，明确展示当前连接状态；单主机搜不到目标时支持一键切换「在全部主机中搜索」。

### 2. 渐进分层与主线聚焦
- **三层结构**：按 **「已置顶 → 最近活跃（含活跃会话及最近 6 个项目）→ 更早的项目（默认折叠）」** 展示，避免历史会话刷屏。
- **严格主线口径**：与 Paseo 主线逻辑对齐，自动识别带 `paseo.main` 标签或 `· 主` 后缀的交接主线；子会话卡在权限请求（`permission`）或报错（`error`）以及运行中时，自动将状态冒泡到所属主线行提醒。
- **状态动效**：运行中会话以旋转图标指示，需处理会话以铃铛轻摇提醒，空闲与休眠会话以极轻静态圆点弱化展示。

### 3. 搜索、排序与快捷操作
- **中英文项目搜索**：保留原始项目名展示以拉高辨识度，同时后台扫描本地 `一页纸.md`、`docs/一页纸.md`、`README.md`、`CLAUDE.md`、`AGENTS.md` 首标题及 `package.json` / `pyproject.toml` 描述并缓存（60 秒），搜索时同时匹配项目原名、中文名与会话标题。
- **视图选项**：右上角选项菜单支持切换「按项目 / 按时间」排列以及「只看运行中与需处理」筛选；顶部活跃提示条支持一键切换过滤。
- **行级操作**：项目头悬停（手机端长按）支持新建工作区与置顶/取消置顶；会话行悬停（手机端长按）支持打开或二次确认归档。

### 4. macOS 跨项目分叉补丁（服务端）
- 插件服务端会监听 `/Applications/Paseo.app` 的前端资源目录，校验唯一 `var __BUNDLE_START_TIME__=` 启动标记并生成带内容哈希的 `index-custom-<hash>.js`，向消息分叉菜单注入「分叉到其他项目...」选项（未唯一匹配时保留原页面不动）。

---

## 安装与开启

### 安装

```bash
paseo plugin install https://github.com/llt22/paseo-session-hub.git
```

### 开启侧边栏视图

1. 确保 Paseo 客户端与主机端均已升级至 **`>= 0.18.0`**。
2. 打开 **Settings → Sidebar → Sidebar view**，选择 **「主线边栏（Mainline Sidebar）」**。
   > 注：侧边栏视图开关按设备独立保存，桌面端与手机端需各自切换一次。

---

## 项目目录结构

```text
session-hub/
├── client/
│   └── host-sidebar-view.tsx  # 主线边栏自定义侧边栏视图（跨端 RN 原语）
├── server/
│   └── project-labels.ts      # 本地项目中文名称扫描器（60 秒缓存）
├── shared/
│   ├── constants.ts           # 全局常量（ALL_HOSTS_ID）
│   ├── contracts.ts           # RPC 契约定义（projects.labels）
│   └── settings.ts            # 设备级偏好设置 Schema（hub-prefs）
├── index.client.tsx           # 客户端入口（注册 addSidebarView）
├── index.server.ts            # 服务端入口（注册 RPC 与 macOS 跨项目分叉补丁）
├── paseo-plugin.json          # 插件元数据（要求 Paseo >= 0.18.0）
├── package.json
└── tsconfig.json
```

---

## 本地开发

```bash
# 重新加载插件（即时编译生效）
paseo plugin reload session-hub

# 查看运行日志
paseo plugin logs session-hub

# 静态类型检查
bun run typecheck
```
