# 本地 SGLang 推理服务

目标环境：AMD Radeon PRO W7900D 48GB、AMD 提供的统一 SGLang ROCm 镜像、**断网**评测机器。
本目录由本地推理负责人（架构文档第 7 节 D）维护，为角色对话（`api/companion`）、
自主生活 / Pi 工具调用（`api/house-agent`、`scripts/house-agent/decide.mjs`）提供本地 LLM，
并可选提供 sglang-omni 的 ASR / TTS / VAD 实时能力。

## 文件

| 文件 | 作用 |
| --- | --- |
| `start-offline.sh` | **离线一键启动**：预检 → 注入应用环境变量 → 构建 → SGLang LLM → 可选语音 → 应用，统一管理子进程与日志 |
| `start-sglang.sh` | 用本地权重拉起 SGLang OpenAI 兼容服务（首次缺失时下载） |
| `sglang.env.example` | LLM 启动参数模板；复制为 `sglang.env`（已被 `.gitignore` 忽略） |
| `smoke-test.mjs` | 按项目真实请求形状检查 LLM 服务契约的冒烟测试，零外部依赖 |
| `start-omni.sh` | 拉起 sglang-omni 语音服务（`asr` / `tts` / `cascade` 三种模式） |
| `omni.env.example` | 语音服务参数模板；复制为 `omni.env`（已被 `.gitignore` 忽略） |
| `omni.launch.yaml.example` | cascade（VAD + ASR + TTS 级联）配置模板，复制为 `omni.launch.yaml` |
| `smoke-speech.mjs` | ASR / TTS / VAD 实时能力冒烟测试，零外部依赖 |
| `lib-model.sh` | 公共函数：检查本地权重，首次缺失时调用下载器，之后直接复用本地权重 |
| `fetch-model.py` | 首次运行下载器：ModelScope 优先、Hugging Face 兜底；已就绪立即跳过 |

## 完整启动流程

### 0. 一次性前提（联网阶段准备）

```bash
# 项目依赖（离线机器无法再安装，必须提前准备好 node_modules）
npm ci
npm run house:setup        # scripts/house-agent 的 Pi 引擎依赖
```

准备两份服务配置：

```bash
cp infra/sglang/sglang.env.example infra/sglang/sglang.env
cp infra/sglang/omni.env.example   infra/sglang/omni.env   # 不用语音可不建
# 编辑 sglang.env：SGLANG_MODEL_PATH、SGLANG_MODEL_NAME、SGLANG_MODEL_REPO、
#                 工具/推理解析器、chat template、量化、显存比例（以 1/4《开赛教学》为准）
# 编辑 omni.env：  ASR/TTS 本地路径、仓库 ID、端口、mem-fraction 等
# 需要 VAD/实时级联时再复制并修改 omni.launch.yaml.example → omni.launch.yaml
```

### 1. 首次在线运行（下载模型，只在有网环境做一次）

本地还没有权重时，`start-sglang.sh` / `start-omni.sh asr|tts` 会根据 `*_MODEL_REPO`
自动调用 `fetch-model.py` 下载到 `*_MODEL_PATH`。下载需要 Python 环境里有
`modelscope` 或 `huggingface_hub`（或对应 CLI）。

```bash
# 先确认配置与命令
DRY_RUN=1 bash infra/sglang/start-sglang.sh
DRY_RUN=1 bash infra/sglang/start-omni.sh asr
DRY_RUN=1 bash infra/sglang/start-omni.sh tts

# 联网首次启动：WORLD_OFFLINE=0 允许缺失的权重先下载，再拉起整条链路
WORLD_OFFLINE=0 bash infra/sglang/start-offline.sh
# Ctrl+C 停止。之后权重已落在本地，后续启动全部走本地复用、不再联网。
```

> 若统一镜像已自带 Qwen4-35B Q4 等权重，把 `*_MODEL_PATH` 指向镜像内目录即可，
> 下载器检测到模型文件会自动跳过。1/11 实例的本地盘 1/15 24:00 会清空，
> 权重需提前备份到持久位置或确认评测镜像自带。

### 2. 首次离线启动（评测机，断网）

```bash
bash infra/sglang/start-offline.sh --check     # 1) 离线预检：只校验，不下载、不启动
bash infra/sglang/start-offline.sh --dry-run   # 2) 预检并打印将执行的步骤（不启动）
bash infra/sglang/start-offline.sh             # 3) 正式启动，前台运行，Ctrl+C 停止全部服务
```

`start-offline.sh` 默认 `WORLD_OFFLINE=1`，按以下顺序执行：

1. **预检**：node/npm、`node_modules`、`scripts/house-agent/node_modules`、
   LLM 本地权重（`config.json` / `*.gguf` / `*.safetensors`）、语音 CLI 与权重（按模式）、
   生产构建、端口。任一 `[FAIL]` 即退出并说明修复方法；**不会联网下载**。
2. **注入应用环境变量**（覆盖 `.env.local`，无需手写）：
   - `COMPANION_BASE_URL=http://127.0.0.1:${SGLANG_PORT}/v1`，`COMPANION_MODEL=${SGLANG_MODEL_NAME}`
   - `HOUSE_AGENT_BASE_URL=同上`，`HOUSE_AGENT_MODEL=同上`，`HOUSE_AGENT_API_KEY=${SGLANG_API_KEY:-local}`
   - 设置了 `SGLANG_API_KEY` 时同时导出 `COMPANION_API_KEY`
   - `HOUSE_VISION=off`（不拉起 llama.cpp）、`NEXT_TELEMETRY_DISABLED=1`（不向外发遥测）
3. **构建**：`.next`（或 `DIVA_DIST_DIR`）没有 `BUILD_ID` 或 `WORLD_REBUILD=1` 时运行
   `npm run build`（离线可构建）；已有构建则复用。
4. **启动 SGLang LLM**：调用 `start-sglang.sh`，轮询 `/v1/models` 直到出现
   `SGLANG_MODEL_NAME`（默认最长 300s，`WORLD_LLM_TIMEOUT` 可调）；端口上已有同模型服务则复用。
5. **启动可选语音**（`WORLD_VOICE=auto|on|off`，默认 `auto`）：
   `auto` 仅在 sglang-omni CLI、ASR/TTS 权重与配置都就绪时拉起 `start-omni.sh asr` 与
   `tts` 并等待各自 `/v1/models`；任一步失败只告警并**降级为文本模式**，不阻塞主流程。
   `on` 要求语音必须就绪，否则启动失败；`off` 完全跳过。
   设 `WORLD_CASCADE=1` 时额外拉起 `start-omni.sh cascade` 并等待 `/v1/realtime/capabilities`。
6. **启动应用**：`npm start -- -H ${WORLD_HOST:-127.0.0.1} -p ${WORLD_PORT:-3134}`，
   轮询首页返回 200 后打印就绪摘要与冒烟命令，然后前台等待应用退出。
7. **清理**：Ctrl+C / 退出时按进程组（`setsid`）停止 LLM、语音与应用全部子进程。
   日志写入 `${WORLD_LOG_DIR:-/tmp/open-agent-world-logs}/`：`llm.log`、`omni-asr.log`、
   `omni-tts.log`、`omni-cascade.log`、`build.log`、`app.log`。

### 3. 手动分步启动（与一键等价，便于排查）

```bash
# 终端 A：LLM（默认 127.0.0.1:30000）
bash infra/sglang/start-sglang.sh

# 终端 B：语音（可选，默认 18091 / 18092）
bash infra/sglang/start-omni.sh asr
bash infra/sglang/start-omni.sh tts

# 终端 C：应用
export COMPANION_BASE_URL=http://127.0.0.1:30000/v1
export COMPANION_MODEL=house-model                      # 与 SGLANG_MODEL_NAME 一致
export HOUSE_AGENT_BASE_URL=http://127.0.0.1:30000/v1
export HOUSE_AGENT_MODEL=house-model
export HOUSE_AGENT_API_KEY=local                        # SGLANG_API_KEY 有值时填相同值，并设 COMPANION_API_KEY
export HOUSE_VISION=off
export NEXT_TELEMETRY_DISABLED=1
npm run build         # 已有 .next/BUILD_ID 可跳过
npm start -- -H 127.0.0.1 -p 3134
```

打开 <http://127.0.0.1:3134/>。开发版用 `npm run dev -- -H 127.0.0.1 -p 3134`（开发/生产不能同时占用同一端口）。

### 4. 启动后验证

```bash
# LLM 契约：models / 流式对话 / 工具调用 / 图像输入
node infra/sglang/smoke-test.mjs \
  --base-url http://127.0.0.1:30000/v1 --model house-model \
  --report evals/model/smoke-$(date +%F-%H%M).json

# 语音契约（语音启动成功时）：TTS 非流式/流式、ASR 回环、VAD/实时能力
node infra/sglang/smoke-speech.mjs \
  --tts-url http://127.0.0.1:18092/v1 --asr-url http://127.0.0.1:18091/v1 \
  --realtime-url http://127.0.0.1:18093 \
  --report evals/model/speech-smoke-$(date +%F-%H%M).json
```

### 5. 常用变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `WORLD_OFFLINE` | `1` | `1` 绝不下载/联网；`0` 允许首次缺失权重自动下载（需 `*_MODEL_REPO`） |
| `WORLD_VOICE` | `auto` | `auto` 就绪才启用、失败降级文本；`on` 强制要求；`off` 关闭 |
| `WORLD_CASCADE` | `0` | `1` 时额外启动 `/v1/realtime` 级联（需 `OMNI_CASCADE_CONFIG`） |
| `WORLD_HOST` / `WORLD_PORT` | `127.0.0.1` / `3134` | 应用监听地址与端口 |
| `WORLD_REBUILD` | `0` | `1` 强制重新 `npm run build` |
| `WORLD_LOG_DIR` | `/tmp/open-agent-world-logs` | 各子进程与构建日志目录 |
| `WORLD_LLM_TIMEOUT` / `WORLD_VOICE_TIMEOUT` / `WORLD_APP_TIMEOUT` | `300` / `180` / `180` | 各阶段就绪等待秒数 |
| `SGLANG_ENV_FILE` / `SGLANG_OMNI_ENV_FILE` | `sglang.env` / `omni.env` | 服务配置文件路径 |
| `DIVA_DIST_DIR` | `.next` | 构建与启动共用的 Next.js 输出目录 |

## 启动 SGLang（单项说明）

```bash
cp infra/sglang/sglang.env.example infra/sglang/sglang.env
# 编辑 sglang.env：至少填 SGLANG_MODEL_PATH 和 SGLANG_MODEL_NAME
DRY_RUN=1 bash infra/sglang/start-sglang.sh   # 先确认命令（不下载）
bash infra/sglang/start-sglang.sh             # 前台启动
```

`sglang.env` 里的参数映射为 `python3 -m sglang.launch_server` 启动参数：
`SGLANG_MODEL_PATH` → `--model-path`，`SGLANG_MODEL_REPO` → 首次下载的仓库 ID，
`SGLANG_TOOL_CALL_PARSER` → `--tool-call-parser`，`SGLANG_REASONING_PARSER` → `--reasoning-parser`，
`SGLANG_EXTRA_ARGS` 原样透传。**以下占位项待 1 月 4 日《开赛教学》和真机实测后填写**：
工具解析器、推理解析器、chat template、量化方式、显存比例。启动参数以统一镜像内 SGLang 版本为准。

### 首次下载与后续本地复用

`start-sglang.sh` 和 `start-omni.sh asr|tts` 在拉起服务前都会调用 `lib-model.sh` 的 `ensure_model`：

1. **本地权重已就绪**（目录下有 `config.json` / `*.gguf` / `*.safetensors`）：直接复用，
   不访问网络——第二次及以后启动、以及断网评测机都走这条路径。
2. **本地没有可用权重**（首次运行）：读取对应 `*_MODEL_REPO`（`SGLANG_MODEL_REPO`、
   `OMNI_ASR_MODEL_REPO`、`OMNI_TTS_MODEL_REPO`），调用 `fetch-model.py` 下载到本地目录；
   ModelScope（`modelscope` 包 / `modelscope download` CLI）优先，Hugging Face
   （`huggingface_hub` / `huggingface-cli` / `hf`）兜底；`*_DOWNLOAD_SOURCE` 可强制来源。
   下载器只下载，不量化、不改权重；完成后再次校验模型文件才启动服务。
3. **没有本地权重也没有配置 `*_MODEL_REPO`，或断网下载失败**：报错退出并说明原因。
   `DRY_RUN=1`、`start-offline.sh --check/--dry-run` 与 `WORLD_OFFLINE=1` 预检都不会触发下载。

注意：

- 第一次下载需要有网络，并确保 Python 环境里有 `modelscope` 或 `huggingface_hub`（或对应 CLI）。
- 1/11 实例有网但 1/16 评测机断网，所以权重应放在 1/15 之前能备份/持久化的位置，
  或把路径指向统一镜像自带权重（如 Qwen4-35B Q4）。
- `cascade` 模式不调用下载器：它启动的 asr/tts 服务命令写在 `omni.launch.yaml` 里，
  首次请先分别运行 `start-omni.sh asr` / `tts` 把权重下到 profile 引用的目录。

## 对接项目（.env.local）

`start-offline.sh` 会自动导出以下环境变量；手动启动或开发时也可写入项目根目录 `.env.local`
（`.env.*` 已被忽略）：

```dotenv
COMPANION_BASE_URL=http://127.0.0.1:30000/v1
COMPANION_MODEL=house-model
HOUSE_AGENT_BASE_URL=http://127.0.0.1:30000/v1
HOUSE_AGENT_MODEL=house-model
HOUSE_AGENT_API_KEY=local
# SGLANG_API_KEY 有值时：HOUSE_AGENT_API_KEY 与 COMPANION_API_KEY 填相同值
```

## 冒烟测试（LLM）

```bash
node infra/sglang/smoke-test.mjs \
  --base-url http://127.0.0.1:30000/v1 --model house-model \
  --report evals/model/smoke-$(date +%F-%H%M).json
```

也可直接使用 `.env.local` 里的 `HOUSE_AGENT_BASE_URL` / `HOUSE_AGENT_MODEL` / `HOUSE_AGENT_API_KEY`。
依次检查四项：

1. **`GET /v1/models`**：服务在线，模型名与 `.env.local` 一致。
2. **流式对话**：SSE 流式 `content` 非空，输出首 token 与总耗时。
3. **工具调用**：按 `decide.mjs` 的请求形状发送 `tools` + `tool_choice: "required"` +
   `parallel_tool_calls: false` + `stream: true`，检查返回的 `tool_calls` 名称、参数 JSON 与 schema。
4. **图像输入**：发送一张内置 64×64 纯红 PNG，检查模型能响应 `image_url` 内容。
   “她的一天”每轮都带截图；若模型为纯文本模型，请用 `--skip-image` 并在模型档案中注明。

退出码 0 表示没有失败项；`--skip-image` 只跳过第 4 项。`--image <path>` 可换用真实截图测试。

### 已知兼容性注意点

- `scripts/house-agent/decide.mjs:54` 与 `src/app/(backend)/api/house-agent/route.ts:36-52`
  目前写死只识别 llama.cpp 的 `qwen3-vl-4b @ 127.0.0.1:18090`（并用 llama.cpp 的
  `capabilities: ["multimodal"]` 判断视觉就绪）。切到 SGLang 后这些分支不会生效，
  需在真机验证后决定是否抽取为可配置的模型 profile。
- `decide.mjs` 声明 `contextWindow: 16384`，所以 `SGLANG_CONTEXT_LENGTH` 默认 16384；
  调大时需同步修改代码。
- pi-ai 以 `delta.tool_calls` 流式接收工具调用。若工具调用测试 FAIL，优先检查
  `SGLANG_TOOL_CALL_PARSER` 与模型 chat template 是否匹配；若 `content` 里混有
  `<think>`，检查 `SGLANG_REASONING_PARSER`。

## 语音服务（sglang-omni，可选）

sglang-omni 是独立于 SGLang 主服务的语音运行时，需在镜像内已安装（断网机器不能在线安装）。
ROCm 支持仍在实验阶段：W7900D 上有验证记录的是 **Qwen3-ASR-1.7B、Whisper、Qwen3-TTS 1.7B Base**，
cascade 的 VAD/实时链路风险较高。语音只是增强项，**跑不起来必须能一键退回文本输入**——
`start-offline.sh` 的 `WORLD_VOICE=auto` 已实现自动降级。

```bash
cp infra/sglang/omni.env.example infra/sglang/omni.env
# 编辑 omni.env 和 omni.launch.yaml（cascade 用），再 dry-run 确认命令
DRY_RUN=1 bash infra/sglang/start-omni.sh asr
bash infra/sglang/start-omni.sh asr        # 默认 127.0.0.1:18091，OpenAI /v1/audio/transcriptions
bash infra/sglang/start-omni.sh tts        # 默认 127.0.0.1:18092，OpenAI /v1/audio/speech
bash infra/sglang/start-omni.sh cascade    # 默认 127.0.0.1:18093，/v1/realtime + VAD/turn_detection
# 复用已有 SGLang LLM（30000 端口）时，cascade 应在 omni.env 设：
# OMNI_CASCADE_EXTRA_ARGS="--session_nodes.llm.base_url http://127.0.0.1:30000/v1 --session_nodes.llm.model house-model"
```

**风险与显存**：单张 48GB 卡要先给 LLM 留够权重与 KV cache，用 `rocm-smi` 量出峰值余量后再决定
ASR/TTS 的显存比例（`OMNI_*_MEM_FRACTION_STATIC` 是占整卡的静态比例，不是绝对值，注意叠加）。
`omni.launch.yaml.example` 基于上游 0.3.x 的 `qwen3-asr-qwen3-tts-base-clone` 改写，
字段以镜像内版本为准；VAD 没有独立端点，内建在 cascade 的 `turn_detection` 节点与 `/v1/realtime` 中。

### 语音冒烟测试

```bash
node infra/sglang/smoke-speech.mjs \
  --tts-url http://127.0.0.1:18092/v1 --asr-url http://127.0.0.1:18091/v1 \
  --realtime-url http://127.0.0.1:18093 \
  --report evals/model/speech-smoke-$(date +%F-%H%M).json
```

- **TTS 非流式**：`POST /v1/audio/speech`，解析 RIFF/WAVE 头（采样率/声道/位深/时长），输出耗时与 RTF，并保存 WAV。
- **TTS 流式**：`stream: true`，记录首字节延迟与总时长；`--skip-stream` 跳过。
- **ASR 转写**：`POST /v1/audio/transcriptions`，默认用 TTS 输出回环（打印文字覆盖率），
  `--audio <wav>` 可改用固定录音。Qwen3-TTS Base 需要 `--ref-audio` / `--ref-text`，
  VoiceDesign 需要 `--task-type VoiceDesign --instructions ...`，CustomVoice 需要 `--voice ...`。
- **VAD / 实时能力**：仅在提供 `--realtime-url` 时检查 `GET /v1/realtime/capabilities`
  （cascade 预期返回 `interaction: turn_based`）；只确认级联就绪，真实轮次音频协议以 1/4 文档和真机为准。

模型名未指定时从各服务 `/v1/models` 取第一个；`--tts-model` / `--asr-model` 可覆盖。
