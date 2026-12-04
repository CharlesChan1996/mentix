# @mentix/dsh

把一位真人请进你的 [DeepSeek Harness](https://deepseek.com/en/harness/)（DSH）会话。

你选一段对话，点分享，把链接发出去。同事在浏览器里打开链接，像看聊天记录一样读上下文，也可以在同一个页面里回复。在「可对话」模式下，对方的消息会交给你的 agent，agent 的回答出现在对方的页面里。

<p align="center">
  <img src="https://raw.githubusercontent.com/CharlesChan1996/mentix/main/docs/images/guest-chat-light.png" alt="对方打开的页面：共享的上下文、另一位访客的留言、agent 的回答和输入框" width="760">
</p>

English: [README.md](README.md)

## 安装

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

1. 对 AI 说：「把 Bob 拉进来看看这份方案」。
2. 打开 **Mentix** 栏，查看预览。预览是最近 3 轮对话，密钥和家目录路径已经去掉。
3. 选择权限，点 **确认共享**：
   - **只读 · 留言。** 对方可以看和留言。留言出现在你的面板里，由你决定什么时候交给 agent。
   - **可对话 · AI 回应。** 对方的消息会交给你的 agent，回答回到页面里。
4. 点 **复制链接**，发给 Bob。

链接在你确认之后才会生效。agent 不能替你确认。

## 多人在同一个对话里

同一个会话可以共享给多个人。这个会话的所有共享是同一场对话。每位访客在一条时间线上看到 agent、你和其他访客。自己的消息在右边，其他访客有各自的颜色和名字。后加入的人能看到之前说过的话。有人加入或离开时，所有人都会看到一条提示。

## 邀请链接

插件会在你的电脑上启动一个小的网页服务。链接形如：

```
http://192.168.1.23:18765/i/<token>
```

- 对方需要能访问你的电脑。在同一个局域网里，链接可以直接使用。
- 对方在另一个网络时，用内网穿透（Cloudflare Tunnel、Tailscale、ngrok）转发端口，并配置 `publicUrl`。
- Windows 弹出防火墙提示时，请允许 DSH 访问专用网络，否则页面打不开。

## 配置

插件不配置也能用。要改设置，在你的 profile 里给它的那一行加上 `config`：

```yaml
- id: mentix
  name: '@mentix/dsh'
  config:
    displayName: 'Alice' # 对方看到的名字，默认「DSH 用户」
    guestPort: 18765 # 首选端口，被占用时依次尝试后面 9 个
    publicUrl: '' # 端口通过穿透暴露时填写
```

共享记录保存在 `~/.mentix/shares.json`。

## 安全

- 每次共享都由你确认。新建的共享处于待确认状态，确认前链接什么都不显示。
- 共享的是最近的用户和 AI 文本快照。系统提示、工具调用和工具结果留在你的电脑上。
- 共享内容、对方的回复和转给 agent 的消息，都会去掉 API Key、Token、私钥和家目录路径。
- 对方可以读和发消息，不能在你的电脑上运行任何东西。
- 在可对话模式下，对方的消息会到达你的 agent。消息会标明来自一位真人，agent 也被告知运行命令前先问你。这是写给模型的指令。请保持审批提示开启，只对信任的人使用可对话模式。
- 每个共享有独立的随机 token。结束共享后链接立即失效。
- 页面不加载其他网站的内容，并设置了严格的安全响应头。

完整说明见 [SECURITY.md](https://github.com/CharlesChan1996/mentix/blob/main/SECURITY.md)。更详细的用法见 [docs/DETAIL.md](docs/DETAIL.md)。

## 已知限制

- 链接在你的电脑和 DSH 运行、并且对方能访问时可用。这个版本没有云端中转。
- 共享数据只保存在你电脑的 `~/.mentix` 里。
- 可对话模式共享的是一个会话。它是对话，不做实时协同编辑。
- 一个链接对应一个人。拿到链接的人看到的是那个人的页面。

## 接下来

这个版本自带一个小的网页服务。Mentix 0.3 会把它拆成一个独立的服务，由一个人在局域网里启动，大家共用。0.3 带来联系人、输入框里的 `@` 补全、通知，以及在接收方自己的 DSH 里打开的对话副本。计划见[项目 README](https://github.com/CharlesChan1996/mentix/blob/main/README.zh-CN.md#路线图mentix-03)。

## 欢迎反馈、Star 和 Fork

这个插件是 [Mentix](https://github.com/CharlesChan1996/mentix) 在 DSH 上的一部分。现在还很早期，反馈对它帮助很大。

- 试用之后，欢迎在 [issue](https://github.com/CharlesChan1996/mentix/issues) 里告诉我感受，一句话也可以。
- 觉得有用的话，点一个 [Star](https://github.com/CharlesChan1996/mentix)，能让更多人看到它。
- 欢迎 Fork，也欢迎给其他 Agent 工具写插件。

MIT 许可证。
