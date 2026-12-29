# open-agent-world

**Open Agent World · 星灯小屋** 是本机运行的 3D 伙伴项目。伙伴能在双层日式住宅和庭院中活动、交谈、使用家具、表演舞蹈和拍照。池塘里的锦鲤、尾波与光影由 Three.js 实时绘制。

[使用手册](COMPANION.md) · [自主生活与视觉](docs/house-day.md) · [锦鲤与雨景实测](docs/villa-qa/koi/README.md) · [来源声明](NOTICE) · [许可证](LICENSE)

![夕阳下的木桥与伙伴莉莉娅](docs/screenshots/dusk-portrait.png)

*本机实机截图 · 2560 × 1440。图中的莉莉娅模型需自行取得授权，公开版未包含该模型。*

![木桥与锦鲤](docs/villa-qa/koi/bridge.jpg)

## 本机启动

使用 Node.js 22.19 或更高版本和 npm。以下命令在项目根目录执行。

```powershell
npm ci
npm run house:setup
npm run dev -- -H 127.0.0.1 -p 3134
```

打开 [星灯小屋](http://127.0.0.1:3134/)。已使用过小屋的用户请沿用原浏览器、主机名和端口。开发和生产服务不能同时占用同一端口。

- **对话**　新装的 Windows x64 电脑可先运行 `npm run model:setup` 准备本机模型。在已有模型的设备上直接启动即可。
- **自主生活**　`house:setup` 安装独立的智能体依赖。本地视觉模型可用安装了 requests 的 Python 执行 `python scripts/house-agent/fetch-vision.py` 准备。详细配置见自主生活说明。
- **动效**　在「房间与光线 → 氛围动效」中选择「开启」即可观看水流和鱼群。「跟随系统」会遵循设备减少动态效果的偏好。
- **生产版**　依次运行 `npm run build` 和 `npm start -- -H 127.0.0.1 -p 3134`。若指定了 `DIVA_DIST_DIR`，构建和启动须使用同一目录。
- **数据**　新存档写入 `open-agent-world`。没有新记录时兼容读取旧角色、对话与偏好、舞蹈列表和触摸绑定。保留导入的 VRM、动作库和原始存档。相册仍保存在系统图片目录下的「星灯小屋」。旧模型供应商密钥不会迁入新库。

本项目按本机单用户设计。请将服务绑定到回环地址。推理文件、个人配置、照片和构建缓存不应提交。

## 离线推理启动（SGLang / sglang-omni）

断网评测环境可用本地 SGLang 提供对话与智能体推理，可选 sglang-omni 提供 ASR / TTS / VAD。相关脚本与完整说明见 [`infra/sglang/README.md`](infra/sglang/README.md)。

```bash
cp infra/sglang/sglang.env.example infra/sglang/sglang.env   # 填模型路径与仓库 ID 等
cp infra/sglang/omni.env.example infra/sglang/omni.env       # 可选：语音服务
# 首次在有网环境下载模型（只下一次，之后复用本地权重）
WORLD_OFFLINE=0 bash infra/sglang/start-offline.sh
# 断网机器上启动：先预检 / 演练，再正式启动
bash infra/sglang/start-offline.sh --check
bash infra/sglang/start-offline.sh --dry-run
bash infra/sglang/start-offline.sh
```

`start-offline.sh` 会预检依赖与本地权重（离线不下载）、注入 `COMPANION_BASE_URL` / `HOUSE_AGENT_*` 等应用环境变量、按需构建、启动 SGLang 与可选语音（`WORLD_VOICE=auto` 失败自动降级为文本）、启动生产版应用并等待就绪，Ctrl+C 时停止全部子进程。也可单独使用 `start-sglang.sh`、`start-omni.sh asr|tts|cascade`，以及契约冒烟测试 `smoke-test.mjs`、`smoke-speech.mjs`。环境变量示例见根目录 [`.env.example`](.env.example)。

## 代码结构

| 路径                                                     | 职责                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------- |
| `src/app`                                              | 小屋、触摸动作编辑、来源声明，以及对话、自主生活、相册接口 |
| `src/features/Stage`、`src/features/CharacterViewer` | 小屋界面、资源工具和角色画布                               |
| `src/libs/environment`、`stageNav`、`vrmViewer`    | 建筑、水景、导航、相机与角色渲染                           |
| `src/libs/dialogue`、`houseAgent`、`album`         | 伙伴对话、日程决策、相册                                   |
| `src/store`、`src/utils/storage.ts`                  | 本机状态、持久化与旧存档兼容                               |
| `scripts`、`scripts/house-agent`                     | 启动、模型准备、资源处理、场景验收和智能体运行时           |
| `infra/sglang`                                       | 本地 SGLang / sglang-omni 推理、离线一键启动与冒烟测试     |
| `public`                                               | 角色、舞蹈、动作及场景资源和各自的来源文件                 |

## 检查与维护

`npm run check` 依次检查源码引用、TypeScript、Vitest 测试和智能体测试。引用检查覆盖 Next.js 页面、路由及测试的静态导入和字面量动态导入。运行时字符串和着色器逻辑仍需场景验证。项目保留已有的 Three.js 和 UI 版本组合，由锁文件与项目级 npm 配置固定安装方式。

## 代码与素材来源

本项目从 [Lobe Vidol](https://github.com/lobehub/lobe-vidol/tree/fa50051cfeafc8e7d5eef6717e68c6f165201d1e) 派生，保留 Copyright © 2024 LobeHub 和原始 [Apache License 2.0](LICENSE)。变更与历史包元数据差异见 [NOTICE](NOTICE)。

请保留 [Hanami 动作声明](public/vrma/NOTICE.md)、[场景模型署名](public/environments/CREDITS.md)、[材质来源](public/assets/villa-surfaces/SOURCES.md) 以及每个角色和舞蹈随附的作者说明。外部资产、模型权重、音乐和第三方依赖分别遵循自身条款。部分资源路径与 ID 保留上游名称，以兼容旧存档和来源追溯。

公开版包含 MimiMechanism 和三套 VRoid 示例角色。禁止再分发的模型和未确认授权的舞曲仅在本机使用。自行取得授权后，按 `src/constants/characters.ts` 中的路径放置角色，按 `public/assets/market/dances/index.json` 中的路径放置舞曲文件，重启开发服务或重新构建即可识别。相应舞蹈集成测试需要本地素材。

仓库初始化时的 [MIT 声明](LICENSES/open-agent-world-initial-MIT.txt) 单独保留，应用代码继续遵循 Apache 2.0。
