# Mentix

[![CI](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml/badge.svg)](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@mentix/dsh.svg)](https://www.npmjs.com/package/@mentix/dsh)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

_[English](./README.md)_

**把一位真人请进你的 AI agent 会话。对方打开一个链接，读到整段对话，并且能和你、和你的 agent 一起聊。**

不用导出，不用粘贴，不用重新解释背景。Mentix 目前以 [DeepSeek Harness](https://deepseek.com/en/harness/)（DSH）插件的形式发布。

<p align="center">
  <img src="./docs/images/guest-chat-light.png" alt="对方打开的页面：共享的上下文、另一位访客的留言、agent 的回答和输入框" width="760">
</p>
<p align="center"><sub>同事看到的页面。图中是一段示例对话。</sub></p>

现在还很早期。欢迎试用，用完告诉我感受，见[怎么帮忙](#欢迎试用也欢迎提意见)。

## 它能做什么

- **从 DSH 共享一段对话。** 你对 agent 说「把 Bob 拉进来」。输入框上方出现 **Mentix** 栏。你查看要共享内容的预览，确认，复制链接。
- **对方打开的是一个聊天页面。** 共享的上下文显示成对话，支持 Markdown 和代码块。对方不用注册，也不用安装任何东西。页面跟随设备的浅色或深色主题，手机上也能用。
- **两种参与方式。**
  - _只读 · 留言。_ 对方可以看和留言。由你决定什么时候交给 agent。
  - _可对话 · AI 回应。_ 对方的消息会交给你的 agent，回答出现在对方的页面里。
- **多人同时参与。** 同一个会话可以共享给很多人。他们、你和 agent 在同一条时间线上聊。
- **默认安全。** 每次共享都由你确认。默认只共享最近 3 轮。API Key、Token 和家目录路径会被去掉。

## 安装

需要 DSH 0.2 或更新的版本。

**从插件页安装**（DSH 桌面版和网页版）

1. 点侧边栏的 **Plugins（插件）**，再点 **Add plugin（添加插件）**。
2. 输入 `@mentix/dsh`，点 **Install（安装）**。
3. 点 **Enable now（立即启用）**。输入框上方会出现 **Mentix** 栏。没有出现时，重启 DSH。

DSH 用 pnpm 安装插件。插件页提示找不到 pnpm 时，运行一次 `npm install --global pnpm`。

**用命令行安装**（适用于 `dsh web` 和无界面运行）

```bash
npx @deepseek-ai/dsh plugin --profile web add @mentix/dsh
```

桌面版自己管理配置，命令行改不了它。桌面版请用上面的插件页。装完重启 DSH。

**用发布页的地址安装**（DSH 桌面版和网页版）

npm 慢或者打不开时，可以安装 GitHub 发布页上的插件文件。在 **Plugins（插件）** 页点 **Add plugin（添加插件）**，把下面这个地址填进去，代替包名：

```
https://github.com/CharlesChan1996/mentix/releases/download/v0.2.3/mentix-dsh-0.2.3.tgz
```

用命令行安装（适用于 `dsh web`）：

```bash
npx @deepseek-ai/dsh plugin --profile web add https://github.com/CharlesChan1996/mentix/releases/download/v0.2.3/mentix-dsh-0.2.3.tgz
```

也可以从[最新发布页](https://github.com/CharlesChan1996/mentix/releases/latest)下载 `mentix-dsh-0.2.3.tgz`，再用 `dsh plugin --profile web add ./mentix-dsh-0.2.3.tgz` 添加下载的文件。文件放在路径里没有空格的文件夹。

卸载：在插件页操作。用 `dsh web` 的话，也可以运行 `npx @deepseek-ai/dsh plugin --profile web remove @mentix/dsh`。

## 共享一段对话

1. 在 DSH 会话里对 agent 说：_「把 Bob 拉进来看看这份方案」_。
2. 打开输入框上方的 **Mentix** 栏，查看预览。预览是最近 3 轮对话。
3. 选择权限，点 **确认共享**。链接在你确认之后才会生效。agent 不能替你确认。
4. 点 **复制链接**，发给 Bob。
5. Bob 在浏览器里打开链接。在可对话模式下，他的消息会到达你的 agent，回答出现在他的页面里。
6. 聊完点栏里的 **结束共享**，链接立即失效。

### 谁能打开链接

插件会在你的电脑上启动一个小的网页服务。链接形如 `http://192.168.1.23:18765/i/<token>`。

- 在同一个局域网里，链接可以直接使用。
- 对方在另一个网络时，用内网穿透（Cloudflare Tunnel、Tailscale、ngrok）转发端口，并在插件配置里填 `publicUrl`。
- Windows 弹出防火墙提示时，请允许 DSH 访问专用网络，否则页面打不开。

完整说明和配置见 [`plugins/dsh`](./plugins/dsh/README.zh-CN.md)。

## 工作方式

```
 你的 DSH ── Mentix 插件 ──┬── Mentix 栏（预览、确认、链接、回复）
                           ├── agent 工具：share_to_friend、mentix_threads
                           └── 邀请页服务（你电脑上的一个小网页服务）
                                        │  http，一个人一个链接
                                        ▼
                                  对方的浏览器
```

插件读取会话，生成最近几轮的脱敏快照，放在邀请页上。在可对话模式下，它把对方的消息交给你的 agent，再把回答抄回页面。共享记录保存在 `~/.mentix/shares.json`。除了对方浏览器请求的内容，没有任何东西离开你的电脑。

更多见 [docs/architecture.md](./docs/architecture.md)。

## 安全

- 每次共享都由你确认。新建的共享处于待确认状态，确认前链接什么都不显示。
- 共享的是用户和 AI 的文本快照。系统提示、工具调用和工具结果留在你的电脑上。
- 共享内容、对方的回复和转给 agent 的消息，都会去掉 API Key、Token、私钥和家目录路径。
- 对方可以读和发消息，不能在你的电脑上运行任何东西。
- 在可对话模式下，对方的消息会到达你的 agent。消息会标明来自一位真人，agent 也被告知运行命令前先问你。这是写给模型的指令。请保持审批提示开启，只对信任的人使用可对话模式。
- 每个共享有独立的随机 token。链接走普通 HTTP，请在信任的网络里使用，或者在前面加一层带 HTTPS 的穿透。

完整说明见 [SECURITY.md](./SECURITY.md)。

## 当前状态

版本 0.2.3。能用，也还很年轻。

- 链接在你的电脑和 DSH 运行、并且对方能访问时可用。
- 还没有联系人、输入框里的 `@` 补全和通知。链接由你发给对方。
- 插件自带一个小的网页服务。这是第一个版本，服务和插件是一体的。

## 路线图：Mentix 0.3

Mentix 0.3 把它拆成一个服务和一组插件。

- **Mentix 服务。** 一个人用一条命令（`npx @mentix/server`）为整个网络启动。它保存人员目录、联系人、共享的时间线、收件箱和邀请页。
- **插件，每个 agent harness 一个。** 插件连到服务，在输入框里加上联系人的 `@` 补全和分享卡片，通知接收方，并把共享的对话在接收方自己的应用里打开成一个会话。
- **顺序。** 先做 DSH，接着是 Hermes Agent，再往后通过 MCP 支持 Claude Code 和 Codex。
- 插件会自动在局域网里找到服务。用户装两样东西：每个网络装一次服务，每台电脑装一个插件。
- 公网服务排在局域网版本跑通之后。

这些是计划，没有日期。设计见 [docs/architecture.md](./docs/architecture.md#mentix-03-a-server-and-plugins)。

## 仓库结构

这个结构就是 0.3 要用的结构。标注「计划」的目录现在还不存在。

| 路径              | 内容                                             | 状态                                |
| ----------------- | ------------------------------------------------ | ----------------------------------- |
| `plugins/dsh`     | `@mentix/dsh`，DeepSeek Harness 插件             | **已发布**（0.2.3，自带邀请页服务） |
| `packages/common` | `@mentix/common`，共享的类型、脱敏和签名工具     | 已发布，0.3 里会扩充                |
| `packages/server` | `@mentix/server`，Mentix 服务                    | 0.3 计划                            |
| `packages/client` | `@mentix/client`，插件连接服务用的 SDK           | 0.3 计划                            |
| `plugins/hermes`  | Hermes Agent 插件                                | 计划                                |
| `plugins/mcp`     | 给 Claude Code、Codex 等 MCP 客户端用的 MCP 服务 | 计划                                |
| `docs`            | 架构说明，维护者的发布说明                       |                                     |

## 早期版本

Mentix 0.2 是一个命令行工具、一个 MCP 服务和一个中继：`@mentix/cli`、`@mentix/mcp-server` 和 `@mentix/relay-server`，版本都是 0.2.0。它们还在 npm 上，源码在 [`v0.2.0` 标签](https://github.com/CharlesChan1996/mentix/tree/v0.2.0)里。它们不再在这里继续开发。DSH 插件和 Mentix 0.3 会接替它们。

## 欢迎试用，也欢迎提意见

Mentix 还很早期。真实的使用是它变好最快的方式，每一点帮助都很重要。

- **试一试。** 装上插件，把一段对话分享给一位同事，看看能不能省掉一轮复制粘贴。
- **提意见。** 遇到问题、哪一步看不懂、有新的想法，都欢迎开一个 [issue](https://github.com/CharlesChan1996/mentix/issues)。"我试了，卡在这里"是最有用的反馈之一。对方向有疑问，也欢迎直接说。
- **点个 Star。** 想关注后续进展，可以点 Star。这也能让我知道，有人遇到了同样的问题。
- **Fork 下来改。** 给其他 Agent 工具（Hermes、Claude Code、Codex、Cursor）写插件，在 macOS 或 Linux 上测试，或者改进文档，都很有帮助。可以从 [CONTRIBUTING.md](./CONTRIBUTING.md) 和 [plugins/README.md](./plugins/README.md) 开始。

谢谢你读到这里。

## 许可证

[MIT](./LICENSE)
