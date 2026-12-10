# Session Sidebar

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Paseo](https://img.shields.io/badge/Paseo-%3E%3D0.20.0-6366F1.svg)](https://paseo.sh)

[English](README.md) | 简体中文

![Session Sidebar](assets/screenshot-zh-CN.png)

[Paseo](https://paseo.sh) 原生侧边栏只列工作区，会话藏在工作区里面。想找某个会话，记不清它在哪个工作区，就只能一个个点开翻。

Session Sidebar 把会话按项目直接列在侧边栏：

- 会话就在眼前，点一下直接打开；也能按会话标题、项目名搜索。
- 会话派出去的子会话，都收进原来那一行，列表不会越积越长。
- 哪个在运行、哪个在等你授权、哪个报错了，这一行上直接能看到，子会话的状态也算在里面。

## 哪些会话会收到一起

列表里的每一行叫一条「主线」，子会话都收在它下面。规则如下：

- 带标签 `paseo.main=1`，或者标题以 `· 主` 结尾的会话是主线。
- 其他会话沿父会话链往上，归到最近的主线；链上没有主线时，归到最顶层的祖先。

自己标记主线：

```bash
paseo agent update <会话ID> --label paseo.main=1
```

## 功能

**状态往上冒**
- 运行中：旋转的加载图标。需处理（等待授权等）：橙黄色铃铛，出现时摇两下后停住。报错：同样的铃铛，红色。空闲：很淡的小圆点。
- 子会话在等授权、报错或运行中时，所属主线显示这个状态；排序和时间按整棵子树的最近活动算。
- 顶部用同样的图标显示「需处理」（含报错）和「运行中」的数量。两个数字各是一个按钮：点「需处理」只看等你的会话，点「运行中」只看在跑的，再点一下恢复全部。

**按项目整理**
- 项目分三层：**已置顶 → 最近活跃 → 更早的项目**（默认折叠）。最近活跃包括有活动的项目、当前所在项目，另外再放最多 6 个最近用过的项目。
- 每个项目显示 5 条主线，其余收进「显示更多」；活跃的和当前打开的始终显示。
- 项目目录不是 Git 仓库时，项目名后有「非 Git 仓库」小标签。
- 打开的是子会话时，所属主线高亮，所属项目自动展开。
- 会话标题过长时换行，最多显示两行。

**快速查找**
- 搜索匹配项目名、会话标题、工作目录和主机名。
- 连了多台主机时可以切换主机，每台主机带状态指示。
- 视图选项：按项目或按时间排列、显示工作区。

**工作区（默认关闭）**
- 打开「显示工作区」后，项目内按工作区分组；worktree 显示分支图标。点工作区标题打开该工作区，可以在里面新建会话。

**操作**
- 点会话行打开原生会话页。
- 项目标题右侧的菜单按钮（桌面端悬停时出现，触屏上一直显示）可以新建工作区、置顶项目。

## 安装

```bash
paseo plugin install https://github.com/llt22/paseo-session-hub.git
```

1. 需要 Paseo `>= 0.20.0`。
2. 打开 **Settings → Sidebar → Sidebar view**，选择 **Session Sidebar**。这个选择按设备保存，桌面端和手机端要各选一次。

## 隐私与限制

- 插件只在 Paseo 应用里运行，通过 Paseo 插件接口读取会话、工作区、项目和主机，不向任何地方发送数据。
- 偏好（主机、排列方式、置顶、折叠、工作区开关）保存在本设备。
- 项目颜色按项目名计算，可能和原生侧边栏不一样。
- 后台会话和后台工作区里的会话不显示。

## 开发

```bash
bun install
bun run typecheck                 # 类型检查
paseo plugin reload session-hub   # 改完重新加载
paseo plugin logs session-hub     # 查看日志
```

```text
client/
  mainline-sidebar-view.tsx   主视图：订阅数据、分层、顶部区域、菜单
  domain/                     纯函数：主线识别、父子拓扑、项目分桶、时间
  components/                 会话行、项目分组、状态图标、主机切换、菜单
  theme.ts  i18n.ts  prefs.ts  clock.ts
shared/settings.ts            设备偏好 Schema
index.client.tsx              入口：注册侧边栏视图
```

截图里的项目和会话都是虚构的。重新生成：用 Chrome 以 1280×800、2 倍缩放打开 `assets/screenshot-source/index.html?lang=zh`（英文用 `?lang=en`）截图。

界面只用 React Native 原语和 `@getpaseo/plugin/client/ui` 的组件，不依赖 DOM。插件 ID 保持 `session-hub`，已安装的用户和保存的偏好不受影响。

## 许可证

[MIT](LICENSE)
