#!/usr/bin/env bash
# Open Agent World · 本地 sglang-omni 语音服务启动脚本（骨架）
#
# 目标环境：AMD Radeon PRO W7900D 48GB / ROCm / 断网机器。
# sglang-omni 是独立的语音运行时（ASR / TTS，VAD 内建在 cascade 实时链路里）。
# 首次运行若本地没有对应权重，会从 OMNI_*_MODEL_REPO 下载到 OMNI_*_MODEL_PATH；
# 之后（以及断网评测机）检测到本地权重已就绪就直接复用，不访问网络。
# sglang-omni 本身需已随统一镜像提供或离线安装在镜像内。
# 参数写入 infra/sglang/omni.env（参考 omni.env.example，已被 git 忽略）。
#
# 用法：
#   bash infra/sglang/start-omni.sh asr       # 启动 ASR（OpenAI /v1/audio/transcriptions）
#   bash infra/sglang/start-omni.sh tts       # 启动 TTS（OpenAI /v1/audio/speech）
#   bash infra/sglang/start-omni.sh cascade   # 启动 VAD + ASR + TTS 级联与 /v1/realtime
#   DRY_RUN=1 bash infra/sglang/start-omni.sh asr   # 只打印命令（不下载）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${SGLANG_OMNI_ENV_FILE:-$SCRIPT_DIR/omni.env}"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

# shellcheck source=lib-model.sh
. "$SCRIPT_DIR/lib-model.sh"

log() { printf '[omni] %s\n' "$*" >&2; }
die() { printf '[omni] 错误：%s\n' "$*" >&2; exit 1; }

usage() {
  sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

MODE="${1:-}"
case "$MODE" in
  asr | tts | cascade) ;;
  -h | --help | help)
    usage
    exit 0
    ;;
  *)
    usage >&2
    die "第一个参数必须是 asr、tts 或 cascade"
    ;;
esac

DRY_RUN="${DRY_RUN:-0}"
if [[ "${2:-}" == "--dry-run" ]]; then DRY_RUN=1; fi

read -r -a cli <<< "${SGLANG_OMNI_CLI:-sgl-omni}"
PYTHON_BIN="${OMNI_PYTHON:-${SGLANG_PYTHON:-python3}}"
HOST="${OMNI_HOST:-127.0.0.1}"
EXTRA=()
MODEL_PATH=""
MODEL_REPO=""
MODEL_REVISION=""
DOWNLOAD_SOURCE="auto"

add_extra() {
  local extra="$1"
  if [[ -n "$extra" ]]; then
    local parts=()
    read -r -a parts <<< "$extra"
    EXTRA+=("${parts[@]}")
  fi
}

case "$MODE" in
  asr)
    PORT="${OMNI_ASR_PORT:-18091}"
    MODEL_PATH="${OMNI_ASR_MODEL_PATH:-}"
    MODEL_REPO="${OMNI_ASR_MODEL_REPO:-}"
    MODEL_REVISION="${OMNI_ASR_MODEL_REVISION:-}"
    DOWNLOAD_SOURCE="${OMNI_ASR_DOWNLOAD_SOURCE:-${OMNI_DOWNLOAD_SOURCE:-auto}}"
    MODEL_NAME="${OMNI_ASR_MODEL_NAME:-qwen3-asr}"
    CONFIG="${OMNI_ASR_CONFIG:-}"
    MEM="${OMNI_ASR_MEM_FRACTION_STATIC:-}"
    EXTRA_RAW="${OMNI_ASR_EXTRA_ARGS:-}"
    [[ -n "$MODEL_PATH" ]] || die "请设置 OMNI_ASR_MODEL_PATH（本地权重目录，如 /models/Qwen3-ASR-1.7B）"
    cmd=("${cli[@]}" serve --model-path "$MODEL_PATH" --model-name "$MODEL_NAME" --host "$HOST" --port "$PORT")
    if [[ -n "$CONFIG" ]]; then
      [[ -e "$CONFIG" ]] || die "ASR 配置文件不存在：$CONFIG"
      cmd+=(--config "$CONFIG")
    fi
    if [[ -n "$MEM" ]]; then cmd+=(--mem-fraction-static "$MEM"); fi
    add_extra "$EXTRA_RAW"
    HINT="node infra/sglang/smoke-speech.mjs --asr-url http://${HOST}:${PORT}/v1"
    ;;
  tts)
    PORT="${OMNI_TTS_PORT:-18092}"
    MODEL_PATH="${OMNI_TTS_MODEL_PATH:-}"
    MODEL_REPO="${OMNI_TTS_MODEL_REPO:-}"
    MODEL_REVISION="${OMNI_TTS_MODEL_REVISION:-}"
    DOWNLOAD_SOURCE="${OMNI_TTS_DOWNLOAD_SOURCE:-${OMNI_DOWNLOAD_SOURCE:-auto}}"
    MODEL_NAME="${OMNI_TTS_MODEL_NAME:-qwen3-tts}"
    CONFIG="${OMNI_TTS_CONFIG:-}"
    MEM="${OMNI_TTS_MEM_FRACTION_STATIC:-}"
    EXTRA_RAW="${OMNI_TTS_EXTRA_ARGS:-}"
    [[ -n "$MODEL_PATH" ]] || die "请设置 OMNI_TTS_MODEL_PATH（本地权重目录，如 /models/Qwen3-TTS-12Hz-1.7B-Base）"
    cmd=("${cli[@]}" serve --model-path "$MODEL_PATH" --model-name "$MODEL_NAME" --host "$HOST" --port "$PORT")
    if [[ -n "$CONFIG" ]]; then
      [[ -e "$CONFIG" ]] || die "TTS 配置文件不存在：$CONFIG"
      cmd+=(--config "$CONFIG")
    fi
    if [[ -n "$MEM" ]]; then cmd+=(--mem-fraction-static "$MEM"); fi
    add_extra "$EXTRA_RAW"
    HINT="node infra/sglang/smoke-speech.mjs --tts-url http://${HOST}:${PORT}/v1"
    ;;
  cascade)
    PORT="${OMNI_CASCADE_PORT:-18093}"
    CONFIG="${OMNI_CASCADE_CONFIG:-}"
    EXTRA_RAW="${OMNI_CASCADE_EXTRA_ARGS:-}"
    [[ -n "$CONFIG" ]] || die "请设置 OMNI_CASCADE_CONFIG（launch.yaml，参考 omni.launch.yaml.example）"
    [[ -e "$CONFIG" ]] || die "级联配置不存在：$CONFIG"
    cmd=("${cli[@]}" serve --config "$CONFIG" --enable-realtime --host "$HOST" --port "$PORT")
    add_extra "$EXTRA_RAW"
    HINT="node infra/sglang/smoke-speech.mjs --realtime-url http://${HOST}:${PORT}"
    ;;
esac

cmd+=("${EXTRA[@]}")

# 打印命令时对 --api-key 的值打码
print_cmd() {
  local prev="" arg
  printf '%q' "${cmd[0]}"
  for arg in "${cmd[@]:1}"; do
    if [[ "$prev" == "--api-key" ]]; then
      printf ' %s' "'***'"
    else
      printf ' %q' "$arg"
    fi
    prev="$arg"
  done
  printf '\n'
}

if [[ "$DRY_RUN" == "1" ]]; then
  print_cmd
  exit 0
fi

command -v "${cli[0]}" >/dev/null 2>&1 ||
  die "未找到 ${cli[0]}。请确认统一镜像内已安装 sglang-omni（或设置 SGLANG_OMNI_CLI）；断网机器无法在线安装。"

probe_host="$HOST"
if [[ "$probe_host" == "0.0.0.0" || "$probe_host" == "::" ]]; then probe_host="127.0.0.1"; fi
if command -v curl >/dev/null 2>&1 &&
  curl -fsS --max-time 1 "http://${probe_host}:${PORT}/health" >/dev/null 2>&1; then
  die "http://${probe_host}:${PORT} 上已有语音服务在运行；如要重启请先停止旧进程"
fi

if [[ "$MODE" != "cascade" ]]; then
  # 首次运行下载，之后复用本地权重（DRY_RUN 已在上面提前退出，不会触发下载）
  ensure_model "$MODE" "$PYTHON_BIN" "$MODEL_PATH" "$MODEL_REPO" "$MODEL_REVISION" "$DOWNLOAD_SOURCE" ||
    die "本地权重未就绪：$MODEL_PATH（首次运行需配置 OMNI_${MODE^^}_MODEL_REPO 且有网络；断网机器请预先放好权重）"
else
  log "cascade 内的 asr/tts 权重路径由 profile 的 services 决定；首次下载请先分别运行 asr / tts 模式"
fi

log "模式：$MODE"
log "执行：$(print_cmd)"
log "就绪后可运行：$HINT"
exec "${cmd[@]}"
