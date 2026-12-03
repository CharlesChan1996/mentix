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

- **`mention_user` MCP 工具**：接入 [Hermes Agent](https://github.com/NousResearch/hermes-agent) 即可使用。工具本身没有 Hermes 专属代码，理论上能接入任何标准的 MCP stdio 客户端。
- **基于邀请链接的 @ 提及**：接收方不需要注册账号就能查看分享内容。只有发起方需要登录（GitHub OAuth Device Flow）。
- **默认最小范围**：默认只分享最近几轮对话。发出前必须由发起方确认预览内容。
- **双向回复**：会话建立后，双方可以来回交流。
- **每一跳都做脱敏**：API Key、Token 和本地文件路径在离开你的机器前就会被清理，relay 端会再检查一遍。

以上功能都做过端到端实测：真实的 Hermes Agent 自主调用工具，真实的 GitHub 登录，两台独立机器分别扮演发起方和接收方。

## 计划要做的事

- **relay 端身份校验**：完成后才适合运行公共 relay。
- **支持更多客户端**：Codex、Claude Code 和其他 MCP 客户端。
- **读取 agent 完整会话历史**：目前只携带调用工具时传入的那条消息。
- **更丰富的协作方式**：实时共同编辑、对方离线时走邮件或 IM 通知、接入会议和任务跟踪。

完整路线图见 [docs/architecture.md](./docs/architecture.md#roadmap)。

## 当前状态

项目刚起步，变化较快。0.1 版本有以下限制，使用前请留意：

- 目前没有公共 relay，需要自己部署。参考[自部署指南](./docs/self-hosting.md)。
- relay 直接采信客户端上报的身份。请只在可信网络中运行。详见 [SECURITY.md](./SECURITY.md)。
- relay 使用内存存储，重启会丢失进行中的会话。

## 快速开始

需要 Node.js 20 或更高版本。

**1. 部署一个 relay**，你和要邀请的人共用一个即可。如果是和同一局域网的同事试用，参考[局域网快速上手](./docs/self-hosting.md#quick-start-on-a-local-network)（英文）。然后所有人都指向它：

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
```

其他支持标准 stdio MCP 的客户端，接入方式相同。具体配置字段请查对应客户端的文档。

**4. @ 一个人。** 让 agent 提及某个人。daemon 会展示即将分享的内容，等你确认。确认后你会拿到一个邀请链接，发给对方即可。

**5. 接收方：打开链接。** 不需要账号：

```bash
npm install -g @mentix/cli
mentix attach "<邀请链接>" --name Bob
```

输入回复后按回车发送。发起方会在 daemon 里看到，并可以用 `mentix reply <session-id> "..."` 回复。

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
