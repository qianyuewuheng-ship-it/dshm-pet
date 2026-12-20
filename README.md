# dshm-pet 🐾

DSHM（DeepSeek Harness Mobile / DSHM）专属桌宠插件：基于 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的蓝色大肥鱼，适配 DSHM 的原生宠物窗口和 APP 内浮层。

## 特性

- **DSHM 开箱即用**：不需要 Electron，不需要桌面 DSH 环境；安装后由 DSHM 插件市场加载。
- **桌面 / APP 内无缝切换**：在设置里切换显示位置（桌面、APP 内、两边都显示）后立即生效，不需要重启 DSHM；原生窗口由 DSHM 自带的宠物窗口能力承载。
- **复用原有配置**：继续使用 `<DSH_HOME>/dsh-pet` 目录，旧 `dsh-pet` 的宠物、对话、形象设置不会丢。
- **原生登录适配**：插件会为 DSHM 的 WebView 自动完成宿主令牌登录，并把原生页面所需脚本改为按顺序加载。
- **完整保留上游能力**：透明动画、多只宠物（APP 内浮层）、对话、语音、时间感知、桌面互动等。
- **本地优先**：配置、素材和宠物状态都在本机；只有启用 AI 对话或语音功能时才会访问你配置的服务。

## 安装

1. 先卸载 DSHM 里旧的 **dsh-pet** 插件（`0.4.14` 及更早版本）。旧插件与本插件使用相同的 `/dsh-pet-7340`、`/dsh-pet-native` 路由，同时安装会冲突。
   - 卸载前如需备份，可复制 `<DSH_HOME>/dsh-pet/` 目录；通常直接卸载不会删除它。
2. 在 DSHM 的插件市场（dshmarket）中搜索 **dshm-pet**，进入「DSHM 专属」目录安装。
3. 安装完成后按 DSHM 提示加载/重启一次，使新插件生效。之后切换显示方式不需要重启。

也可以把仓库地址 <https://github.com/sol5766/dshm-pet> 填进 DSHM 的插件安装入口。

> 桌面端 DSH 插件市场条目使用 `npm: null`、仅 GitHub 仓库地址；仓库内已提交预构建的 `lib/` 和 `runtime/electron-helper/`，安装时不需要构建。

## 使用

打开 **DSHM 设置 → 桌宠**（或 DSH 页面中的桌宠设置）：

- **显示位置**：
  - `desktop`：只在 DSHM 原生桌面窗口显示；
  - `web`：只在 DSH 页面内显示；
  - `both`：桌面和页面内同时显示。
- 切换后，APP 内浮层通常在约 1 秒内同步，原生窗口会随 DSHM 的轮询自动显示/隐藏，无需重启。
- 原生桌面窗口当前承载列表中的第一只宠物；APP 内支持多只宠物同时显示。
- 可以在原生窗口内拖动宠物。

## 数据目录

- `<DSH_HOME>/dsh-pet/main-config.jsonc`：用户配置（JSONC）。
- `<DSH_HOME>/dsh-pet/logs.txt`：插件日志。
- DSHM 设备上默认 `DSH_HOME=/data/storage/el2/base/haps/entry/files/dsh/home`，因此数据在 `/data/storage/el2/base/haps/entry/files/dsh/home/dsh-pet/`。
- 数据目录名 `dsh-pet` 和路由名 `/dsh-pet-7340`、`/dsh-pet-native` 是 DSHM 原生宠物窗口约定的兼容名，虽然插件名已改为 `dshm-pet`，它们不会改名。

## 版本与兼容

- 插件版本：`0.4.14-dshm.2`（基于上游 `dsh-pet@0.4.14`）。
- 需要 DSHM 侧带原生宠物窗口（PetAbility）的版本；本仓库只提供 DSH 插件，不修改 DSHM 应用。
- 支持的 DSH 版本在 `package.json` 的 `dsh.compatibility.dshReleases` 中声明；当前开发与适配目标是 DSH `0.3.0-rc.2` / DSHM core `0.3.0-rc.2+dshm.40`。

## 与上游的差异

- 包名由 `dsh-pet` 改为 `dshm-pet`；Cordis patch 与浏览器模块 id 同步改为 `dshm-pet`。
- 大素材（`webm` / 字体 / 表情包 / 音效）改由 npm 别名依赖 `dshm-pet-assets`（`npm:dsh-pet@0.4.14`）供应：
  GitHub 归档用 `.gitattributes export-ignore` 跳过这些素材与开发文件，安装时只下载约 2MB 运行时代码，
  素材从 npm 镜像直接下载。这样从 DSHM 插件市场安装不会再因为 codeload 限速而卡住。
  仓库里仍保留完整素材供开发使用；宿主经由 `src/host/paths.ts` 的 `PACKAGE_ROOT_ASSETS` 统一解析素材根。
- 新增 `src/host/plugin/dshm-native.ts`：在 DSHM 上设置同进程模式、注册匿名 `/dsh-pet-native` 资源路由、改写 helper HTML，并注入宿主令牌引导脚本与实时事件流。
- `/dsh-pet-7340` 支持从 `<DSH_HOME>/host-ready.json` 读取令牌，允许 DSHM 原生 PetAbility 的 `?token=` 请求；同时保留 DSH 页面 Cookie 鉴权。
- `runtime/electron-helper/renderer.js` 支持原生 WebView 的隐藏/显示、配置轮询、SSE 推送和 `window.petBridge.reload()`，不再用 `window.close()` 响应“仅 APP 内显示”。
- 去掉了安装时自动构建（`prepack` 不再调用构建），预构建产物随仓库提交，避免 DSHM 端侧因缺少构建工具链而装不上。

## 开发

```bash
pnpm install
pnpm typecheck
pnpm run types
pnpm build        # 桌面端 DSH 环境重建 lib/
pnpm test
```

修改 `runtime/electron-helper/*.js` 或 `src/**/*.ts` 后需要重新构建并提交 `lib/` 与更新后的 runtime 文件；DSHM 端侧安装器只解包，不执行 npm 构建脚本。

## 许可与署名

- 代码：MIT（见 [LICENSE](LICENSE)），上游版权归 PC2005-cloud 及 dsh-pet 贡献者所有。
- 素材：沿用上游素材的使用限制，**禁止商用**；二创在公开渠道须署上游名并附上游链接。
- 本项目是非官方 DSHM 适配分支；DSHM 相关问题请同时提供 `<DSH_HOME>/dsh-pet/logs.txt` 与 DSHM 版本信息。
