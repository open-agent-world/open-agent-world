# shellcheck shell=bash
# 公共函数：检查本地权重，首次运行时下载，之后直接复用本地权重。
# 由 start-sglang.sh / start-omni.sh 加载，不单独执行。

# 模型目录里出现 config.json / *.gguf / *.safetensors 才算可用，避免把中断的下载当成已就绪。
model_ready() {
  local dir="$1"
  [[ -d "$dir" ]] || return 1
  local found
  found="$(find "$dir" -maxdepth 3 -type f \( -name 'config.json' -o -name '*.gguf' -o -name '*.safetensors' \) -print -quit 2>/dev/null || true)"
  [[ -n "$found" ]]
}

# 用法：ensure_model <日志标签> <python> <本地目录> <仓库ID> [revision] [source]
# 本地已就绪：直接返回 0，不访问网络。
# 本地缺失：有仓库 ID 时调用 fetch-model.py 下载；没有仓库 ID 时报错返回 1。
ensure_model() {
  local label="$1" python="$2" dir="$3" repo="$4" revision="${5:-}" source="${6:-auto}"
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if model_ready "$dir"; then
    printf '[%s] 复用本地权重：%s\n' "$label" "$dir" >&2
    return 0
  fi
  if [[ -z "$repo" ]]; then
    printf '[%s] 错误：本地权重不存在或为空：%s，且未配置模型仓库 ID（首次运行需要下载，请设置对应的 *_MODEL_REPO）\n' "$label" "$dir" >&2
    return 1
  fi
  printf '[%s] 首次运行：本地没有可用权重，开始从 %s 下载 %s 到 %s（仅首次，之后直接复用）\n' \
    "$label" "$source" "$repo" "$dir" >&2
  local args=(--repo-id "$repo" --local-dir "$dir" --source "$source")
  if [[ -n "$revision" ]]; then args+=(--revision "$revision"); fi
  "$python" "$script_dir/fetch-model.py" "${args[@]}" || return 1
  if ! model_ready "$dir"; then
    printf '[%s] 错误：下载完成后仍未在 %s 找到模型文件（config.json / *.gguf / *.safetensors）\n' "$label" "$dir" >&2
    return 1
  fi
  return 0
}
