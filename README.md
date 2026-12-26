# @shanaiardor/dsh-swarm-mode

A multi-agent Swarm Mode bundle for **DeepSeek Harness (DSH)** with a Q-style Fat Whale (大肥鱼) Web dashboard.

> 中文说明在下方 / Chinese guide below.

## Features

- **Coordinated Multi-Agent Swarm**: A dedicated **Swarm mode (`蜂群模式`)** agent preset where the coordinator splits broad tasks into independent slices with disjoint write scopes, launches parallel workers, and routes reviews through a dedicated verifier.
- **Tool-Layer File Scope Guard**: Enforces per-worker write allowlists across `write`, `edit`, `apply_patch`, `multi_edit`, and `notebook_edit` (supporting exact files, directories, and globs such as `src/*.ts` or `src/**/*.test.ts`).
- **Subscription-Filtered Shared Board**: Workers and verifiers communicate through `swarm_post` and `swarm_status` with `@name`, `@verifiers`, `@workers`, and `@all` wake routing, rejection-limit deadlock escalation, and optional token budget caps.
- **Q-style Fat Whale Dashboard**: Right-column panel with three views — **Bubble Board**, **Member Cards + Inspector Drawer** (with direct notes, wake/sleep controls, and child-session navigation), and an **Aquarium Topology Graph** with timeline replay — supporting both light and dark DSH themes as well as English/Chinese localization.

## Compatibility

- Requires DeepSeek Harness `^0.3.0-rc.4` (`engines.dsh`).
- Zero third-party runtime dependencies; no build step required.

## Installation

### From npm

In DeepSeek Harness Web / Desktop: open **Plugins → Add plugin**, enter:

```text
@shanaiardor/dsh-swarm-mode
```

### From GitHub

In **Plugins → Add plugin**, enter:

```text
github:shanaiardor/dsh-swarm-mode
```

### From a local `.tgz` package or directory

In **Plugins → Add plugin**, enter the absolute path to the `.tgz` file or cloned folder.

## Usage

1. Start a new session and select **蜂群模式 (Swarm)** as the session mode, or open the **Swarm (`蜂群`)** tab from the composer whale toggle button.
2. Describe a multi-part task; the coordinator calls `swarm_start` and `swarm_plan` to launch workers and open the dashboard.
3. Monitor progress, intervene on individual workers, pause/resume, or inspect child sessions directly from the right-column panel.

## Configuration

Override any option in your profile's `cordis.patch.yml` under the `swarm-mode` entry:

```yaml
- id: swarm-mode
  name: '@shanaiardor/dsh-swarm-mode'
  config:
    maxWorkers: 4
    tokenBudget: 0          # 0 = unlimited; set a positive token cap to enable warnings & quota pause
    warnAt: 0.8
    maxRejectRounds: 3
    workerModel: null       # Optional "provider/model-id" override
    verifierModel: null
    workerPreset: null      # Defaults to "standard" when coordinator runs under "swarm"
    requireApproval: false  # Set true to require manual dashboard approval before launch
    fileScopeGuard: true
    monitorIdleMs: 120000
    reportIntervalMs: 180000
    watchdog:
      enabled: true
      inspectPort: 0        # Keep 0 unless debugging a Host event-loop freeze
```

---

## 中文简介

**大肥鱼蜂群模式**是面向 DeepSeek Harness（DSH）的多 Agent 协作插件包，内置：

1. **蜂群引擎与工具链**（`swarm_start`、`swarm_plan`、`swarm_post`、`swarm_status`、`swarm_control`）：协调者自动拆解任务、校验互不重叠的文件写边界并直接拉起并行 Worker，由验证者审查变更与测试；支持工具层文件边界硬拦截、连续打回熔断转人工以及可选的 Token 预算上限。
2. **「蜂群模式」Agent 预设**：安装插件后新建会话即可在模式列表中选择「蜂群模式」。
3. **Q 版大肥鱼三页看板**：右栏提供 **泡泡公告板**、**大肥鱼成员图鉴与单点叮嘱抽屉**、**海底水族馆通信拓扑图**，完整适配明暗双主题与中英文切换。

### 安装方式

在 DSH 左侧 **插件（Plugins） → 添加插件（Add plugin）** 中任选一种方式输入：

- **npm 安装**：`@shanaiardor/dsh-swarm-mode`
- **GitHub 安装**：`github:shanaiardor/dsh-swarm-mode`
- **本地目录 / 离线 `.tgz` 包**：填入目录或 `.tgz` 文件的绝对路径

## License

[MIT](./LICENSE)
