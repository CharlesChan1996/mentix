# Mentix

[![CI](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml/badge.svg)](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@mentix/cli.svg)](https://www.npmjs.com/package/@mentix/cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

_[English](./README.md)_

**把一个真实的人直接拉进你正在进行的 AI agent 会话。不用下载文件，不用重新解释上下文。**

Mentix 让你在 AI agent 对话里直接 `@` 一个人。对方收到通知，打开一个链接，就能看到你正在做的事。你不需要导出任何东西，也不需要再讲一遍。

## 要解决的问题

很多人已经在用 AI agent 协作，但人和人之间的交接还靠手动。生成一份东西，下载下来，发给同事。对方再粘贴进自己的会话，还要你重新解释背景。Agent 待在中间，连接两个人的工作仍然由人来完成。

Mentix 想补上这个缺口。直接 @ 一个人的名字，对方收到提醒，进入共享的上下文。

## 目前已经跑通的部分

当前版本的范围刻意收得很窄：一个 agent 客户端，一条核心闭环，先做扎实。

- **四个 MCP 工具**：发起方的 agent 用 `mention_user` 邀请一个人，用 `get_replies` 读取回复。接收方的 agent 用 `open_mention` 把分享的对话带进自己的会话，用 `reply_to_mention` 回复。已在 [Hermes Agent](https://github.com/NousResearch/hermes-agent) 上测试，理论上能接入任何标准的 MCP stdio 客户端。
- **真实的会话上下文**：在 Hermes 里 @ 人时，会带上当前这段对话最近几轮的内容。Mentix 按会话 ID 找到这段对话，以只读方式从 Hermes 自己的会话库读取。工具调用和工具输出不会分享出去。
- **你来决定对方的权限**：和分享在线文档一样，对方可以拿到一份副本（默认），也可以直接在你的会话里协作。权限按每个邀请链接设置，由你来定，agent 无法设置。
- **回复回到 agent**：agent 用 `get_replies` 读到对方的回复，接着往下做。每条回复都标明作者和对应链接的权限。copy 权限下，agent 把回复当作评论，按回复内容行动前会先问你。
- **接收方不需要账号**：有邀请链接就能查看和回复。只有发起方需要登录（GitHub OAuth Device Flow）。
- **默认最小范围**：默认只分享最近几轮对话。发出前必须由发起方确认预览内容。
- **每一跳都做脱敏**：API Key、Token 和本地文件路径在离开你的机器前就会被清理，relay 端会再检查一遍。

0.2 版本做过真实 Hermes Agent 的端到端测试：一个会话 @ 了一个人，另一个 Hermes 会话打开链接并回复，第一个 agent 读到回复后接着往下做。0.1 版本还用真实的 GitHub 登录和两台独立机器测试过。

## 计划要做的事

- **relay 端身份校验**：完成后才适合运行公共 relay。
- **直接投递到 Hermes**：edit 权限的消息直接进入你的会话；点击通知后，自动新建一个带分享内容的会话。
- **支持更多客户端**：Codex、Claude Code 和其他 MCP 客户端，包括读取它们的会话历史。
- **relay 持久化存储**：relay 重启后，进行中的会话不会丢失。
- **更丰富的协作方式**：实时共同编辑、对方离线时走邮件或 IM 通知、接入会议和任务跟踪。

完整路线图见 [docs/architecture.md](./docs/architecture.md#roadmap)。

## 当前状态

项目刚起步，变化较快。0.2 版本有以下限制，使用前请留意：

- 目前没有公共 relay。`mentix relay` 可以在本机启动一个。要给其他人用，参考[自部署指南](./docs/self-hosting.md)。
- relay 直接采信客户端上报的身份。请只在可信网络中运行。详见 [SECURITY.md](./SECURITY.md)。
- relay 使用内存存储，重启会丢失进行中的会话。
- 回复进入你的 agent 后，是另一个人写的文字，可能会试图影响 agent 的行为。请保持 agent 客户端的审批提示开启，edit 权限只给你愿意让他用你终端的人。

## 两分钟体验

需要 Node.js 20 或更高版本。不需要 agent，也不需要 GitHub 账号。在一台电脑上开三个终端，一个人扮演两个角色。以下命令适用于 macOS、Linux 和 WSL。

```bash
npm install -g @mentix/cli
```

**终端 1：启动 relay。**

```bash
mentix relay
```

**终端 2：Alice 用测试身份登录，启动 daemon。** `MENTIX_HOME` 让测试身份和真实登录分开存放。

```bash
export MENTIX_HOME=/tmp/mentix-alice
mentix login --dev --name alice
mentix daemon start
```

**终端 3：Alice @ Bob。** 她的 agent 通过 MCP 发起的也是同一个调用。

```bash
mentix mention bob "Can you review the rollout plan before 3pm?"
```

终端 2 会展示即将分享的内容和 Bob 的权限，等你确认。输入 `y` 按 copy 权限发出，输入 `edit` 则给 Bob edit 权限。终端 3 会打印会话 ID 和邀请链接。

**终端 3：Bob 打开链接。** 他没有账号。

```bash
mentix attach "<邀请链接>" --name bob
```

输入回复后按回车。回复会出现在终端 2 Alice 的 daemon 里。Alice 用 `mentix reply <会话 ID> "..."` 回复。

## 快速开始

需要 Node.js 20 或更高版本。

**1. 部署一个 relay**，你和要邀请的人共用一个即可。在大家都能访问的任意一台机器上运行 `mentix relay` 就够了。如果是和同一局域网的同事试用，参考[局域网快速上手](./docs/self-hosting.md#quick-start-on-a-local-network)（英文）。然后所有人都指向它：

```bash
export MENTIX_RELAY_URL=wss://relay.example.com/ws
```

**2. 发起方：安装、登录、启动 daemon。**

```bash
npm install -g @mentix/cli
mentix login            # GitHub Device Flow 登录；本地测试可加 --dev
mentix daemon start     # 在单独的终端里保持运行
```

**3. 发起方：接入 agent。** 以 [Hermes Agent](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp) 为例，在 MCP 配置里加上：

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
    env:
      MENTIX_HISTORY_SOURCE: 'hermes'
```

`MENTIX_HISTORY_SOURCE: hermes` 会分享当前 Hermes 对话最近几轮的内容，需要 Node.js 22.13 或更高版本。不加这一项，就只分享 agent 写的那条说明。用 `hermes chat --pass-session-id` 启动 Hermes，agent 会知道自己的会话 ID，Mentix 就能准确分享当前这段对话；不加的话，分享的是最近有消息的那个会话。

其他支持标准 stdio MCP 的客户端，接入方式相同，但暂时不支持读取会话历史。具体配置字段请查对应客户端的文档。

**4. @ 一个人。** 让 agent 提及某个人，比如："请 octocat 帮忙看一下这个方案，等他回复。" daemon 会展示即将分享的内容，等你确认。对方在线会收到通知；不在线的话，你会拿到一个邀请链接，发给对方即可。

预览里还会显示对方的**权限**，和分享在线文档类似：

- `copy`（默认）：对方拿到一份副本，在自己的 agent 里接着做。对方的回复作为评论回到你的 agent。
- `edit`：对方直接在你的会话里协作。你的 agent 可以按对方的消息执行操作，但仍受 agent 客户端自身审批规则的约束。只授予你信得过、愿意让他用你终端的人。

用 `mentix config set access copy` 或 `edit` 设置默认权限。只想改某一次，在确认提示时输入 `edit` 或 `copy`，或者运行 `mentix approve --access edit`。agent 无法自行设置权限。

**5. 接收方：打开链接。** 不需要账号。在终端里：

```bash
npm install -g @mentix/cli
mentix attach "<邀请链接>" --name Bob
```

输入回复后按回车发送。

也可以在自己的 agent 里打开，前提是配置了 Mentix 的 MCP 服务器。接收方不需要运行 daemon，只要填 relay 地址和显示名：

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
    env:
      MENTIX_RELAY_URL: 'wss://relay.example.com/ws'
      MENTIX_DISPLAY_NAME: 'bob'
```

然后对 agent 说："打开这个 Mentix 链接：mentix://..."。agent 会用 `open_mention` 把分享的对话带进自己的会话，再用 `reply_to_mention` 回复。

**6. 发起方：读取回复。** 你的 agent 用 `get_replies` 读到回复后接着往下做。你也可以用 `mentix reply <会话 ID> "..."` 手动回复。

## 文档

- [架构说明](./docs/architecture.md)：组件、协议、设计原则、路线图
- [自部署指南](./docs/self-hosting.md)：部署 relay、配置项说明
- [安全策略](./SECURITY.md)：安全模型、已知限制、漏洞报告方式
- [贡献指南](./CONTRIBUTING.md)：开发环境搭建、PR 规范
- [更新日志](./CHANGELOG.md)

文档目前以英文为主。

## 参与贡献

如果你对以下任何一件事感兴趣，欢迎提 issue 或 PR：接入新的客户端、实现 relay 端身份校验、搭建持久化存储，或者试用后告诉我们哪里出了问题。项目还在早期，讨论方向和写代码一样有价值。请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 协议

[MIT](./LICENSE)
