# Paseo Session Hub（会话中心）

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-%3E%3D0.10.0--beta.1-6366F1.svg)](https://paseo.sh)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![React Native](https://img.shields.io/badge/React_Native-0.81-61DAFB.svg)](https://reactnative.dev/)

为 **[Paseo](https://paseo.sh)** 打造的全局会话管理中心，采用**主线卡片网格 + 右侧实时抽屉**架构，支持跨项目、多主机检索与调度 AI 编码会话。

---

## 核心特性

### 1. 主线卡片与状态分层
- **主线聚合**：默认「仅主线」聚合子会话，也可切换「全部」平铺查看所有会话；搜索同时匹配项目名、主线、子会话标题与模型。
- **状态直达**：顶部筛选标签支持「全部 / 运行中 / 需处理」；运行中与待审批/报错卡片自动置顶并高亮边框。
- **消息预览与浮层**：卡片直接展示最近一条用户或 AI 消息摘要；Web 端鼠标悬停长摘要可弹出完整内容浮层。
- **快捷归档**：支持卡片左滑（或触控板横滑）呼出「归档」按钮，也支持在顶部一键「归档 N 个已结束子会话」。

### 2. 项目标签栏与分组排序
- **项目标签快速切换**：顶部等宽网格展示项目标签，带运行中（绿点）/ 需处理（橙点）状态指示；默认收起为两行，超出时通过「展开更多」查看并支持内部滚动，选中后自动收起。
- **双排序模式**：支持「按项目」（置顶项目优先，附带项目统计与置顶按钮）和「按时间」（按最近活跃时间全局排序）。
- **项目中文名自动识别**：服务端扫描项目根目录的 `一页纸.md`、`docs/一页纸.md`、`README.md`、`CLAUDE.md`、`AGENTS.md` 首标题及 `package.json` / `pyproject.toml` 描述并缓存，也可在操作弹窗内手动覆盖中文别名。

### 3. 侧边实时对话抽屉
- **不离开看板直接对话**：点击卡片即可在右侧抽屉（窄屏下为弹窗）实时查看最新轮次消息、工具调用、报错通知与上下文压缩状态。
- **就地审批与续聊**：支持直接在抽屉内批准或拒绝待处理的权限请求；输入框支持 `Enter` 发送（`Shift + Enter` 换行）以及 Web 端 `Cmd + V` 粘贴图片或选取图片附件发送。
- **一键跳转原生会话**：点击卡片左下角「进入会话」（或 `Cmd/Ctrl + 点击`、鼠标中键）可直达 Paseo 原生完整会话页。

### 4. 多主机管理与跨项目分叉补丁
- **多 Host 切换**：存在多个已连接主机时，顶部自动出现主机切换栏，支持单机查看或跨主机汇总。
- **跨项目分叉（仅 macOS 桌面端）**：插件服务端会监听 `/Applications/Paseo.app` 的前端资源目录，向消息分叉菜单注入「分叉到其他项目...」选项。为避免匹配动态分块导致白屏，入口定位严格校验唯一 `var __BUNDLE_START_TIME__=` 启动标记并生成带内容哈希的 `index-custom-<hash>.js`（未唯一匹配时保留原页面不动）。

---

## 快捷操作

| 操作 | 方式 | 说明 |
| :--- | :--- | :--- |
| **全局呼出看板** | `Cmd + K` / `Ctrl + K` 或点击侧边栏「会话中心」 | 在 Command Center 输入 `hub`、`session`、`会话` 等关键词直达 |
| **打开对话抽屉** | 左键点击卡片正文 | 宽屏下右侧分栏打开，窄屏下弹窗打开；按 `Esc` 关闭 |
| **跳转完整会话页** | 点击「进入会话」按钮、`Cmd/Ctrl + 点击` 或鼠标中键 | 使用 Paseo 原生导航打开完整会话页 |
| **滑动归档** | 左滑卡片 / 触控板向左横滑 | 展开右侧红色「归档」按钮 |
| **工作区与项目操作** | 点击卡片右上角 `...` | 重命名所属工作区、设置项目中文别名、置顶/取消置顶项目、归档会话 |
| **查看与清理子会话** | 点击卡片右下角子会话标签 | 打开子会话列表弹窗，可跳转单个子会话或一键归档已结束子会话 |

---

## 安装方法

### 方式 1：从 GitHub 直接安装（推荐）

```bash
paseo plugin install https://github.com/llt22/paseo-session-hub.git
```

### 方式 2：本地源码安装

```bash
git clone https://github.com/llt22/paseo-session-hub.git ~/.paseo/plugins/session-hub
paseo plugin install ~/.paseo/plugins/session-hub
```

---

## 项目目录结构

```text
session-hub/
├── client/
│   ├── action-modal.tsx       # 会话操作弹窗（重命名工作区、项目别名、置顶、归档）
│   ├── children-modal.tsx     # 子会话列表与批量归档弹窗
│   ├── data-loader.ts         # 会话聚合、主线/子会话归组、多维过滤与排序
│   ├── host-switcher.tsx      # 多主机切换条
│   ├── hosts.ts               # 多主机 API 解析与状态汇总
│   ├── hub-header.tsx         # 顶部搜索栏、排序/范围切换、状态 Tab 与批量归档
│   ├── lite-markdown.tsx      # 抽屉内轻量 Markdown 渲染
│   ├── mainline-card.tsx      # 主线卡片组件（预览、悬停提示、左滑归档、子会话入口）
│   ├── model-formatter.ts     # 模型与 Provider 名称格式化
│   ├── observation.ts         # 实时事件监听与节流刷新
│   ├── project-tabs.tsx       # 项目标签等宽网格（两行折叠 / 展开更多）
│   ├── session-drawer.tsx     # 右侧实时对话抽屉（流式更新、权限审批、图片粘贴发送）
│   ├── session-hub-view.tsx   # 主看板容器（响应式分栏、悬停浮层、弹窗调度）
│   ├── session-preview.ts     # 卡片最新消息摘要提取与缓存
│   ├── theme.ts               # 明暗主题调色板
│   ├── time-ago.ts            # 相对时间格式化
│   ├── use-sessions.ts        # 数据查询、设备偏好持久化与变更操作 Hook
│   └── web.ts                 # Web 端辅助工具（浮层定位、中键/Esc 监听、图片粘贴读取）
├── server/
│   └── project-labels.ts      # 本地项目中文名称扫描器（60 秒缓存）
├── shared/
│   ├── constants.ts           # 全局常量与状态筛选 Tab 定义
│   ├── contracts.ts           # RPC 契约定义（projects.labels）
│   ├── settings.ts            # 设备级偏好设置 Schema（hub-prefs）
│   └── types.ts               # 核心领域类型定义
├── index.client.tsx           # 客户端入口（注册 Surface、侧边栏入口与 Cmd+K 指令）
├── index.server.ts            # 服务端入口（注册 RPC 与 macOS 跨项目分叉补丁守护）
├── paseo-plugin.json          # 插件元数据（要求 Paseo >= 0.10.0-beta.1）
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

插件偏好设置（选中主机、仅主线开关、排序模式、项目中文别名、置顶项目、当前选中项目标签）通过 Paseo `scope: "device"` 配置保存在本地设备中。

---

## 开源许可

本项目采用 [MIT License](LICENSE) 开源许可。
