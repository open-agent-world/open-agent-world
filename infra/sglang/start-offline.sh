#!/usr/bin/env bash
# Open Agent World · 离线一键启动（SGLang LLM → 可选 sglang-omni 语音 → 生产版应用）
#
# 目标环境：断网评测机 / AMD Radeon PRO W7900D 48GB + 统一 SGLang ROCm 镜像。
# 默认 WORLD_OFFLINE=1：只校验本地权重，不下载、不联网（NEXT_TELEMETRY_DISABLED=1）。
# 完整流程：预检 → 生成应用环境变量 → 构建（如需要）→ 启动 SGLang LLM 并等待就绪
#          → 启动可选 ASR/TTS（失败自动降级为文本，不阻塞主流程）→ 启动应用并等待就绪。
#
# 用法：
#   bash infra/sglang/start-offline.sh --check     # 只做离线预检
#   bash infra/sglang/start-offline.sh --dry-run   # 预检并打印将执行的步骤
#   bash infra/sglang/start-offline.sh             # 正式启动（Ctrl+C 停止全部子进程）
# 选项：
#   --check | --dry-run | --no-build | --voice auto|on|off | --port <端口> | -h|--help
# 常用环境变量：
#   WORLD_OFFLINE=1|0          默认 1（不下载）；0 允许首次在线下载（需 *_MODEL_REPO）
#   WORLD_VOICE=auto|on|off    默认 auto：omni 与权重就绪才启动，失败降级文本
#   WORLD_CASCADE=0|1          默认 0；1 时额外启动 /v1/realtime 级联（需 omni.launch.yaml）
#   WORLD_PORT=3134           应用端口；WORLD_HOST=127.0.0.1
#   WORLD_REBUILD=1           强制 npm run build；WORLD_LOG_DIR 指定日志目录
#   SGLANG_ENV_FILE / SGLANG_OMNI_ENV_FILE 指定配置文件路径
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
SGLANG_ENV_FILE="${SGLANG_ENV_FILE:-$SCRIPT_DIR/sglang.env}"
OMNI_ENV_FILE="${SGLANG_OMNI_ENV_FILE:-$SCRIPT_DIR/omni.env}"

# 加载两份服务配置（不存在则使用默认值/进程环境变量）
for env_file in "$SGLANG_ENV_FILE" "$OMNI_ENV_FILE"; do
  if [[ -f "$env_file" ]]; then
    set -a
    # shellcheck disable=SC1090
    . "$env_file"
    set +a
  fi
done

# shellcheck source=lib-model.sh
. "$SCRIPT_DIR/lib-model.sh"

log() { printf '[world] %s\n' "$*" >&2; }
warn() { printf '[world] 警告：%s\n' "$*" >&2; }
die() { printf '[world] 错误：%s\n' "$*" >&2; exit 1; }

usage() {
  sed -n '2,21p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

CHECK_ONLY=0
DRY_RUN=0
NO_BUILD=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) CHECK_ONLY=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --no-build) NO_BUILD=1 ;;
    --voice)
      shift
      [[ $# -gt 0 ]] || die "--voice 需要 auto / on / off"
      WORLD_VOICE="$1"
      ;;
    --port)
      shift
      [[ $# -gt 0 ]] || die "--port 需要端口号"
      WORLD_PORT="$1"
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) die "未知参数 $1（--help 查看用法）" ;;
  esac
  shift
done

OFFLINE="${WORLD_OFFLINE:-1}"
VOICE="${WORLD_VOICE:-auto}"
CASCADE="${WORLD_CASCADE:-0}"
APP_HOST="${WORLD_HOST:-127.0.0.1}"
APP_PORT="${WORLD_PORT:-3134}"
REBUILD="${WORLD_REBUILD:-0}"
LLM_TIMEOUT="${WORLD_LLM_TIMEOUT:-300}"
VOICE_TIMEOUT="${WORLD_VOICE_TIMEOUT:-180}"
APP_TIMEOUT="${WORLD_APP_TIMEOUT:-180}"
LOG_DIR="${WORLD_LOG_DIR:-${TMPDIR:-/tmp}/open-agent-world-logs}"

SGLANG_PYTHON="${SGLANG_PYTHON:-python3}"
SGLANG_PORT="${SGLANG_PORT:-30000}"
SGLANG_MODEL_PATH="${SGLANG_MODEL_PATH:-}"
LLM_MODEL_NAME="${SGLANG_MODEL_NAME:-house-model}"
SGLANG_API_KEY="${SGLANG_API_KEY:-}"
OMNI_ASR_PORT="${OMNI_ASR_PORT:-18091}"
OMNI_TTS_PORT="${OMNI_TTS_PORT:-18092}"
OMNI_CASCADE_PORT="${OMNI_CASCADE_PORT:-18093}"
OMNI_ASR_MODEL_NAME="${OMNI_ASR_MODEL_NAME:-qwen3-asr}"
OMNI_TTS_MODEL_NAME="${OMNI_TTS_MODEL_NAME:-qwen3-tts}"
omni_cli=()
read -r -a omni_cli <<< "${SGLANG_OMNI_CLI:-sgl-omni}"

DIST_DIR="${DIVA_DIST_DIR:-.next}"
if [[ "$DIST_DIR" != /* ]]; then DIST_DIR="$ROOT_DIR/$DIST_DIR"; fi

case "$OFFLINE" in 1 | 0) ;; *) die "WORLD_OFFLINE 只能是 1 或 0" ;; esac
case "$VOICE" in auto | on | off) ;; *) die "WORLD_VOICE 只能是 auto / on / off" ;; esac
case "$CASCADE" in 0 | 1) ;; *) die "WORLD_CASCADE 只能是 0 或 1" ;; esac

# ---------- 预检 ----------
PREFLIGHT_FAILED=0
ok() { printf '  [ OK ]  %s\n' "$*" >&2; }
bad() {
  printf '  [FAIL]  %s\n' "$*" >&2
  PREFLIGHT_FAILED=1
}
soft() { printf '  [WARN]  %s\n' "$*" >&2; }

omni_cli_available() { command -v "${omni_cli[0]}" >/dev/null 2>&1; }
config_file_ok() { [[ -z "${1:-}" || -e "${1:-}" ]]; }
asr_weight_possible() {
  model_ready "${OMNI_ASR_MODEL_PATH:-}" ||
    [[ "$OFFLINE" == "0" && -n "${OMNI_ASR_MODEL_REPO:-}" && -n "${OMNI_ASR_MODEL_PATH:-}" ]]
}
tts_weight_possible() {
  model_ready "${OMNI_TTS_MODEL_PATH:-}" ||
    [[ "$OFFLINE" == "0" && -n "${OMNI_TTS_MODEL_REPO:-}" && -n "${OMNI_TTS_MODEL_PATH:-}" ]]
}
voice_possible() {
  omni_cli_available &&
    asr_weight_possible &&
    tts_weight_possible &&
    config_file_ok "${OMNI_ASR_CONFIG:-}" &&
    config_file_ok "${OMNI_TTS_CONFIG:-}"
}

preflight() {
  PREFLIGHT_FAILED=0
  log "离线预检（WORLD_OFFLINE=$OFFLINE，WORLD_VOICE=$VOICE，WORLD_CASCADE=$CASCADE）"

  if command -v node >/dev/null 2>&1; then ok "node $(node --version)"; else bad "未找到 node（需要 >= 22.19）"; fi
  if command -v npm >/dev/null 2>&1; then ok "npm $(npm --version)"; else bad "未找到 npm"; fi

  if [[ -d "$ROOT_DIR/node_modules/next" ]]; then
    ok "根目录依赖已安装（node_modules）"
  else
    bad "缺少 node_modules：离线前需在联网环境执行 npm ci 并保留依赖目录"
  fi
  if [[ -d "$ROOT_DIR/scripts/house-agent/node_modules/@earendil-works/pi-agent-core" ]]; then
    ok "house-agent 依赖已安装（Pi 引擎）"
  else
    bad "缺少 scripts/house-agent/node_modules：离线前需执行 npm run house:setup"
  fi

  if [[ -z "$SGLANG_MODEL_PATH" ]]; then
    bad "未设置 SGLANG_MODEL_PATH（LLM 本地权重目录）"
  elif model_ready "$SGLANG_MODEL_PATH"; then
    ok "SGLang LLM 本地权重就绪：$SGLANG_MODEL_PATH"
  elif [[ "$OFFLINE" == "0" && -n "${SGLANG_MODEL_REPO:-}" ]]; then
    ok "首次在线下载 LLM 权重：${SGLANG_MODEL_REPO} → $SGLANG_MODEL_PATH"
  elif [[ "$OFFLINE" == "1" ]]; then
    bad "SGLang LLM 本地权重缺失：$SGLANG_MODEL_PATH（离线启动不下载；请预先放置，或先在联网环境运行一次）"
  else
    bad "SGLang LLM 本地权重缺失且未设置 SGLANG_MODEL_REPO：$SGLANG_MODEL_PATH"
  fi
  if [[ "$OFFLINE" == "1" ]] && ! command -v "$SGLANG_PYTHON" >/dev/null 2>&1; then
    bad "未找到 SGLang Python：$SGLANG_PYTHON（统一镜像内应已提供 python3 + sglang）"
  fi

  if [[ "$VOICE" == "off" ]]; then
    ok "语音已关闭（WORLD_VOICE=off），按文本模式运行"
  else
    local voice_level="bad"
    if [[ "$VOICE" == "auto" ]]; then voice_level="soft"; fi
    if omni_cli_available; then
      ok "sglang-omni CLI 可用：${omni_cli[*]}"
    elif [[ "$voice_level" == "bad" ]]; then
      bad "未找到 sglang-omni CLI（${omni_cli[*]}）；WORLD_VOICE=on 需要它"
    else
      soft "未找到 sglang-omni CLI，auto 模式将跳过语音并降级为文本"
    fi
    if asr_weight_possible && config_file_ok "${OMNI_ASR_CONFIG:-}"; then
      ok "ASR 权重就绪：${OMNI_ASR_MODEL_PATH:-}"
    elif [[ "$voice_level" == "bad" && "$VOICE" == "on" ]]; then
      bad "ASR 权重缺失或配置不存在：${OMNI_ASR_MODEL_PATH:-<未设置 OMNI_ASR_MODEL_PATH>}"
    else
      soft "ASR 权重未就绪（${OMNI_ASR_MODEL_PATH:-未设置}），auto 模式下跳过语音"
    fi
    if tts_weight_possible && config_file_ok "${OMNI_TTS_CONFIG:-}"; then
      ok "TTS 权重就绪：${OMNI_TTS_MODEL_PATH:-}"
    elif [[ "$voice_level" == "bad" && "$VOICE" == "on" ]]; then
      bad "TTS 权重缺失或配置不存在：${OMNI_TTS_MODEL_PATH:-<未设置 OMNI_TTS_MODEL_PATH>}"
    else
      soft "TTS 权重未就绪（${OMNI_TTS_MODEL_PATH:-未设置}），auto 模式下跳过语音"
    fi
  fi

  if [[ "$CASCADE" == "1" ]]; then
    if [[ -n "${OMNI_CASCADE_CONFIG:-}" && -e "${OMNI_CASCADE_CONFIG:-}" ]] && voice_possible; then
      ok "cascade 配置就绪：$OMNI_CASCADE_CONFIG"
    else
      bad "WORLD_CASCADE=1 需要可用的语音服务与 OMNI_CASCADE_CONFIG（当前：${OMNI_CASCADE_CONFIG:-未设置}）"
    fi
  fi

  if [[ "$NO_BUILD" == "1" || -f "$DIST_DIR/BUILD_ID" ]]; then
    if [[ -f "$DIST_DIR/BUILD_ID" ]]; then ok "生产构建已存在：$DIST_DIR"; else soft "--no-build 但尚无生产构建，启动可能失败"; fi
  else
    ok "尚无生产构建（$DIST_DIR），启动时将运行 npm run build（离线可构建）"
  fi
  if node -e 'const p=Number(process.argv[1]);process.exit(Number.isInteger(p)&&p>0&&p<65536?0:1)' "$APP_PORT" 2>/dev/null; then
    ok "应用端口：http://${APP_HOST}:${APP_PORT}"
  else
    bad "应用端口无效：$APP_PORT"
  fi
  return "$PREFLIGHT_FAILED"
}

# ---------- HTTP 探测（只用 Node，避免依赖 curl） ----------
http_ok() {
  node -e 'fetch(process.argv[1],{signal:AbortSignal.timeout(1500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' "$1" >/dev/null 2>&1
}
model_available() {
  node -e '
    const [base, model] = process.argv.slice(1);
    fetch(base + "/models", { signal: AbortSignal.timeout(2000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body) => {
        const raw = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : [];
        const ids = raw.map((m) => (typeof m === "string" ? m : (m?.id ?? m?.name)));
        process.exit(ids.includes(model) ? 0 : 1);
      })
      .catch(() => process.exit(1));
  ' "$1" "$2" >/dev/null 2>&1
}
wait_for() {
  local timeout="$1"
  shift
  local tries=$((timeout * 2))
  local i=0
  while ! "$@"; do
    i=$((i + 1))
    if ((i >= tries)); then return 1; fi
    sleep 0.5
  done
  return 0
}

# ---------- 子进程管理 ----------
# 用 setsid 让每个子进程成为独立进程组（npm → sh → node/next 可整组停止）；
# 没有 setsid 的环境退回普通后台进程，清理时只杀直接子进程。
PIDS=()
SPAWNED_PID=""
spawn_bg() {
  local logfile="$1"
  shift
  if command -v setsid >/dev/null 2>&1; then
    setsid "$@" >>"$logfile" 2>&1 &
  else
    "$@" >>"$logfile" 2>&1 &
  fi
  SPAWNED_PID=$!
}
start_child() {
  local name="$1" logfile="$2"
  shift 2
  spawn_bg "$logfile" "$@"
  local pid="$SPAWNED_PID"
  PIDS+=("$pid")
  log "已启动 $name（pid $pid，日志 $logfile）"
}
terminate_tree() {
  local signal="$1" pid="$2"
  # 有独立进程组（setsid）时整组发送；否则先通知直接子进程，再通知进程本身
  if kill "-$signal" -- "-$pid" 2>/dev/null; then return 0; fi
  if command -v pkill >/dev/null 2>&1; then pkill "-$signal" -P "$pid" 2>/dev/null || true; fi
  kill "-$signal" "$pid" 2>/dev/null || true
}
cleanup() {
  local code=$?
  trap - EXIT INT TERM
  if ((${#PIDS[@]})); then
    for pid in "${PIDS[@]}"; do terminate_tree TERM "$pid"; done
    sleep 1
    for pid in "${PIDS[@]}"; do terminate_tree KILL "$pid"; done
    wait 2>/dev/null || true
  fi
  exit "$code"
}

# ---------- 应用环境变量 ----------
export_app_env() {
  local base="http://127.0.0.1:${SGLANG_PORT}/v1"
  export COMPANION_BASE_URL="$base"
  export COMPANION_MODEL="$LLM_MODEL_NAME"
  export HOUSE_AGENT_BASE_URL="$base"
  export HOUSE_AGENT_MODEL="$LLM_MODEL_NAME"
  export HOUSE_AGENT_API_KEY="${SGLANG_API_KEY:-local}"
  if [[ -n "$SGLANG_API_KEY" ]]; then export COMPANION_API_KEY="$SGLANG_API_KEY"; fi
  # 不自动拉起 llama.cpp 本地模型 / 视觉服务；不向外发送 Next.js 遥测
  export HOUSE_VISION=off
  export NEXT_TELEMETRY_DISABLED=1
  log "应用环境：COMPANION_BASE_URL=$COMPANION_BASE_URL COMPANION_MODEL=$COMPANION_MODEL HOUSE_AGENT_BASE_URL=$HOUSE_AGENT_BASE_URL HOUSE_AGENT_MODEL=$HOUSE_AGENT_MODEL HOUSE_VISION=off"
}

build_app() {
  if [[ "$NO_BUILD" == "1" ]]; then
    log "跳过构建（--no-build）"
    return 0
  fi
  if [[ "$REBUILD" != "1" && -f "$DIST_DIR/BUILD_ID" ]]; then
    log "复用已有生产构建：$DIST_DIR"
    return 0
  fi
  log "运行 npm run build（日志 $LOG_DIR/build.log）..."
  if ! (cd "$ROOT_DIR" && npm run build) >>"$LOG_DIR/build.log" 2>&1; then
    tail -n 30 "$LOG_DIR/build.log" >&2 || true
    die "npm run build 失败，完整日志：$LOG_DIR/build.log"
  fi
  [[ -f "$DIST_DIR/BUILD_ID" ]] || die "构建完成但未找到 $DIST_DIR/BUILD_ID（检查 DIVA_DIST_DIR）"
  log "构建完成：$DIST_DIR"
}

# ---------- 步骤 ----------
start_llm() {
  LLM_BASE="http://127.0.0.1:${SGLANG_PORT}/v1"
  if model_available "$LLM_BASE" "$LLM_MODEL_NAME"; then
    log "复用已在运行的 SGLang LLM：$LLM_BASE（$LLM_MODEL_NAME）"
    return 0
  fi
  start_child "SGLang LLM" "$LOG_DIR/llm.log" bash "$SCRIPT_DIR/start-sglang.sh"
  if wait_for "$LLM_TIMEOUT" model_available "$LLM_BASE" "$LLM_MODEL_NAME"; then
    log "SGLang LLM 就绪：$LLM_BASE（模型 $LLM_MODEL_NAME）"
  else
    tail -n 40 "$LOG_DIR/llm.log" >&2 || true
    die "SGLang LLM 未在 ${LLM_TIMEOUT}s 内就绪，完整日志：$LOG_DIR/llm.log"
  fi
}

VOICE_STATE="off"
start_voice() {
  if [[ "$VOICE" == "off" ]]; then
    log "语音已关闭（WORLD_VOICE=off）"
    return 0
  fi
  if [[ "$VOICE" == "auto" ]] && ! voice_possible; then
    warn "sglang-omni CLI 或 ASR/TTS 权重/配置未就绪，跳过语音（自动降级为文本模式）"
    return 0
  fi
  local asr_base="http://127.0.0.1:${OMNI_ASR_PORT}/v1"
  local tts_base="http://127.0.0.1:${OMNI_TTS_PORT}/v1"
  local asr_ok=1 tts_ok=1

  if model_available "$asr_base" "$OMNI_ASR_MODEL_NAME"; then
    log "复用已在运行的 ASR：$asr_base（$OMNI_ASR_MODEL_NAME）"
  else
    start_child "sglang-omni ASR" "$LOG_DIR/omni-asr.log" bash "$SCRIPT_DIR/start-omni.sh" asr
    if wait_for "$VOICE_TIMEOUT" model_available "$asr_base" "$OMNI_ASR_MODEL_NAME"; then
      log "ASR 就绪：$asr_base（模型 $OMNI_ASR_MODEL_NAME）"
    else
      asr_ok=0
      tail -n 30 "$LOG_DIR/omni-asr.log" >&2 || true
    fi
  fi

  if model_available "$tts_base" "$OMNI_TTS_MODEL_NAME"; then
    log "复用已在运行的 TTS：$tts_base（$OMNI_TTS_MODEL_NAME）"
  else
    start_child "sglang-omni TTS" "$LOG_DIR/omni-tts.log" bash "$SCRIPT_DIR/start-omni.sh" tts
    if wait_for "$VOICE_TIMEOUT" model_available "$tts_base" "$OMNI_TTS_MODEL_NAME"; then
      log "TTS 就绪：$tts_base（模型 $OMNI_TTS_MODEL_NAME）"
    else
      tts_ok=0
      tail -n 30 "$LOG_DIR/omni-tts.log" >&2 || true
    fi
  fi

  if [[ "$asr_ok" == "1" && "$tts_ok" == "1" ]]; then
    VOICE_STATE="on"
    log "语音服务就绪：ASR=$asr_base TTS=$tts_base"
  elif [[ "$VOICE" == "on" ]]; then
    die "WORLD_VOICE=on 但语音服务未全部就绪（ASR=$asr_ok TTS=$tts_ok），日志目录：$LOG_DIR"
  else
    VOICE_STATE="degraded"
    warn "语音服务未全部就绪（ASR=$asr_ok TTS=$tts_ok），继续以文本模式运行；日志目录：$LOG_DIR"
  fi
}

start_cascade() {
  if [[ "$CASCADE" != "1" ]]; then return 0; fi
  local base="http://127.0.0.1:${OMNI_CASCADE_PORT}"
  if http_ok "$base/v1/realtime/capabilities"; then
    log "复用已在运行的 cascade：$base"
    return 0
  fi
  start_child "sglang-omni cascade" "$LOG_DIR/omni-cascade.log" bash "$SCRIPT_DIR/start-omni.sh" cascade
  if wait_for "$VOICE_TIMEOUT" http_ok "$base/v1/realtime/capabilities"; then
    log "cascade 就绪：$base/v1/realtime/capabilities"
  elif [[ "$VOICE" == "on" ]]; then
    tail -n 30 "$LOG_DIR/omni-cascade.log" >&2 || true
    die "cascade 未在 ${VOICE_TIMEOUT}s 内就绪，完整日志：$LOG_DIR/omni-cascade.log"
  else
    tail -n 30 "$LOG_DIR/omni-cascade.log" >&2 || true
    warn "cascade 未就绪，跳过实时语音级联；其余服务继续"
  fi
}

start_app() {
  APP_URL="http://${APP_HOST}:${APP_PORT}/"
  if http_ok "$APP_URL"; then
    die "$APP_URL 上已有服务占用端口 ${APP_PORT}；请换 WORLD_PORT 或先停止旧进程"
  fi
  # 与 spawn_bg 相同：优先用 setsid 让 npm → sh → node/next 位于独立进程组，便于整组停止
  if command -v setsid >/dev/null 2>&1; then
    (cd "$ROOT_DIR" && exec setsid npm start -- -H "$APP_HOST" -p "$APP_PORT") >>"$LOG_DIR/app.log" 2>&1 &
  else
    (cd "$ROOT_DIR" && exec npm start -- -H "$APP_HOST" -p "$APP_PORT") >>"$LOG_DIR/app.log" 2>&1 &
  fi
  APP_PID=$!
  PIDS+=("$APP_PID")
  log "已启动应用（pid $APP_PID，日志 $LOG_DIR/app.log）"
  if ! wait_for "$APP_TIMEOUT" http_ok "$APP_URL"; then
    tail -n 40 "$LOG_DIR/app.log" >&2 || true
    die "应用未在 ${APP_TIMEOUT}s 内就绪：$APP_URL（日志 $LOG_DIR/app.log）"
  fi
  log "应用就绪：$APP_URL"
}

print_plan() {
  local api_key_display="local"
  if [[ -n "$SGLANG_API_KEY" ]]; then api_key_display="<SGLANG_API_KEY>"; fi
  local build_step="npm run build"
  if [[ "$NO_BUILD" == "1" || ( "$REBUILD" != "1" && -f "$DIST_DIR/BUILD_ID" ) ]]; then
    build_step="跳过（复用 $DIST_DIR）"
  fi
  local voice_step
  if [[ "$VOICE" == "off" ]]; then
    voice_step="跳过（WORLD_VOICE=off）"
  elif [[ "$VOICE" == "auto" ]] && ! voice_possible; then
    voice_step="跳过（auto：omni CLI/权重/配置未就绪，文本模式运行）"
  else
    voice_step="bash $SCRIPT_DIR/start-omni.sh asr / tts → 等待 :${OMNI_ASR_PORT}/v1/models 与 :${OMNI_TTS_PORT}/v1/models（auto 下失败降级文本）"
  fi
  log "将执行的步骤（--dry-run）："
  cat >&2 <<EOF
  1. 环境变量：COMPANION_BASE_URL=http://127.0.0.1:${SGLANG_PORT}/v1 COMPANION_MODEL=$LLM_MODEL_NAME
               HOUSE_AGENT_BASE_URL=http://127.0.0.1:${SGLANG_PORT}/v1 HOUSE_AGENT_MODEL=$LLM_MODEL_NAME
               HOUSE_AGENT_API_KEY=$api_key_display HOUSE_VISION=off NEXT_TELEMETRY_DISABLED=1
  2. 构建：$build_step
  3. 启动 SGLang：bash $SCRIPT_DIR/start-sglang.sh → 等待 http://127.0.0.1:${SGLANG_PORT}/v1/models 包含 $LLM_MODEL_NAME
  4. 语音（WORLD_VOICE=$VOICE）：$voice_step
  5. 应用：npm start -- -H $APP_HOST -p $APP_PORT → 等待 $APP_PORT/ 返回 200
  6. Ctrl+C 时停止以上全部子进程；日志目录：$LOG_DIR
EOF
}

# ---------- 主流程 ----------
if ! preflight; then
  die "离线预检未通过，请先修复上面的 [FAIL] 项"
fi
if [[ "$CHECK_ONLY" == "1" ]]; then
  log "离线预检通过（未启动服务）"
  exit 0
fi

mkdir -p "$LOG_DIR"
export_app_env

if [[ "$DRY_RUN" == "1" ]]; then
  print_plan
  exit 0
fi

trap cleanup EXIT INT TERM

build_app
start_llm
start_voice
start_cascade
start_app

log "全部就绪，按 Ctrl+C 停止全部服务"
log "应用地址：$APP_URL"
log "LLM：${LLM_BASE}（$LLM_MODEL_NAME） · 语音：${VOICE_STATE}"
log "冒烟测试：node infra/sglang/smoke-test.mjs --base-url ${LLM_BASE} --model ${LLM_MODEL_NAME}"
if [[ "$VOICE_STATE" == "on" ]]; then
  log "语音冒烟：node infra/sglang/smoke-speech.mjs --tts-url http://127.0.0.1:${OMNI_TTS_PORT}/v1 --asr-url http://127.0.0.1:${OMNI_ASR_PORT}/v1"
fi
log "日志目录：$LOG_DIR"

set +e
wait "$APP_PID"
code=$?
set -e
exit "$code"
