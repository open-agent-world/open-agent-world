#!/usr/bin/env bash
# Open Agent World · 本地 SGLang 推理服务启动脚本（骨架）
#
# 目标环境：AMD Radeon PRO W7900D 48GB / AMD 提供的统一 SGLang ROCm 镜像 / 断网机器。
# 首次运行时若本地没有权重，会从 SGLANG_MODEL_REPO 下载到 SGLANG_MODEL_PATH；
# 之后（以及断网评测机）检测到本地权重已就绪就直接使用，不访问网络。
# 解析器名、chat template、量化参数等以 1 月 4 日《开赛教学》和镜像内 SGLang 版本为准，
# 写入 infra/sglang/sglang.env（参考 sglang.env.example，已被 git 忽略）。
#
# 用法：
#   cp infra/sglang/sglang.env.example infra/sglang/sglang.env   # 按需修改
#   bash infra/sglang/start-sglang.sh                            # 前台启动
#   DRY_RUN=1 bash infra/sglang/start-sglang.sh                  # 只打印命令（不下载）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${SGLANG_ENV_FILE:-$SCRIPT_DIR/sglang.env}"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

# shellcheck source=lib-model.sh
. "$SCRIPT_DIR/lib-model.sh"

log() { printf '[sglang] %s\n' "$*" >&2; }
die() { printf '[sglang] 错误：%s\n' "$*" >&2; exit 1; }

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

SGLANG_PYTHON="${SGLANG_PYTHON:-python3}"
MODEL_PATH="${SGLANG_MODEL_PATH:-}"
MODEL_REPO="${SGLANG_MODEL_REPO:-}"
MODEL_REVISION="${SGLANG_MODEL_REVISION:-}"
DOWNLOAD_SOURCE="${SGLANG_DOWNLOAD_SOURCE:-auto}"
SERVED_MODEL_NAME="${SGLANG_MODEL_NAME:-house-model}"
HOST="${SGLANG_HOST:-127.0.0.1}"
PORT="${SGLANG_PORT:-30000}"
TP_SIZE="${SGLANG_TP_SIZE:-1}"
# decide.mjs 中 model.contextWindow = 16384；如需更长上下文请同步修改
CONTEXT_LENGTH="${SGLANG_CONTEXT_LENGTH:-16384}"
MEM_FRACTION_STATIC="${SGLANG_MEM_FRACTION_STATIC:-}"
TOOL_CALL_PARSER="${SGLANG_TOOL_CALL_PARSER:-}"
REASONING_PARSER="${SGLANG_REASONING_PARSER:-}"
CHAT_TEMPLATE="${SGLANG_CHAT_TEMPLATE:-}"
QUANTIZATION="${SGLANG_QUANTIZATION:-}"
API_KEY="${SGLANG_API_KEY:-}"
EXTRA_ARGS="${SGLANG_EXTRA_ARGS:-}"

[[ -n "$MODEL_PATH" ]] || die "请设置 SGLANG_MODEL_PATH（本地权重目录）"

cmd=(
  "$SGLANG_PYTHON" -m sglang.launch_server
  --model-path "$MODEL_PATH"
  --served-model-name "$SERVED_MODEL_NAME"
  --host "$HOST"
  --port "$PORT"
  --tp-size "$TP_SIZE"
  --context-length "$CONTEXT_LENGTH"
)
if [[ -n "$MEM_FRACTION_STATIC" ]]; then cmd+=(--mem-fraction-static "$MEM_FRACTION_STATIC"); fi
if [[ -n "$TOOL_CALL_PARSER" ]]; then cmd+=(--tool-call-parser "$TOOL_CALL_PARSER"); fi
if [[ -n "$REASONING_PARSER" ]]; then cmd+=(--reasoning-parser "$REASONING_PARSER"); fi
if [[ -n "$CHAT_TEMPLATE" ]]; then cmd+=(--chat-template "$CHAT_TEMPLATE"); fi
if [[ -n "$QUANTIZATION" ]]; then cmd+=(--quantization "$QUANTIZATION"); fi
if [[ -n "$API_KEY" ]]; then cmd+=(--api-key "$API_KEY"); fi
if [[ -n "$EXTRA_ARGS" ]]; then
  read -r -a extra <<< "$EXTRA_ARGS"
  cmd+=("${extra[@]}")
fi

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

if [[ "${DRY_RUN:-0}" == "1" || "${1:-}" == "--dry-run" ]]; then
  print_cmd
  exit 0
fi

# 同端口已有 SGLang 在运行时直接提示，避免误起第二份权重占满显存
probe_host="$HOST"
if [[ "$probe_host" == "0.0.0.0" || "$probe_host" == "::" ]]; then probe_host="127.0.0.1"; fi
if command -v curl >/dev/null 2>&1 &&
  curl -fsS --max-time 1 "http://${probe_host}:${PORT}/health" >/dev/null 2>&1; then
  die "http://${probe_host}:${PORT} 上已有 SGLang 服务在运行；如要重启请先停止旧进程"
fi

# 首次运行下载，之后复用本地权重（DRY_RUN 已在上面提前退出，不会触发下载）
ensure_model sglang "$SGLANG_PYTHON" "$MODEL_PATH" "$MODEL_REPO" "$MODEL_REVISION" "$DOWNLOAD_SOURCE" ||
  die "本地权重未就绪：$MODEL_PATH（首次运行需配置 SGLANG_MODEL_REPO 且有网络；断网机器请预先放好权重）"

log "模型：$SERVED_MODEL_NAME（$MODEL_PATH）"
log "执行：$(print_cmd)"
log "就绪后可运行：node infra/sglang/smoke-test.mjs --base-url http://${probe_host}:${PORT}/v1 --model ${SERVED_MODEL_NAME}"
exec "${cmd[@]}"
