#!/usr/bin/env python3
"""首次运行下载模型到本地目录；本地已有可用模型文件时直接跳过。

支持 ModelScope（魔搭，国内/比赛环境优先）与 Hugging Face：
  1. Python API：modelscope.snapshot_download / huggingface_hub.snapshot_download
  2. CLI：modelscope download / huggingface-cli download / hf download
只负责下载，不量化、不改权重。断网机器必须预先放好本地权重（路径已就绪时本脚本不会联网）。
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys

READY_FILE_NAMES = {"config.json"}
READY_SUFFIXES = (".gguf", ".safetensors")


def is_ready(directory: str) -> bool:
    if not os.path.isdir(directory):
        return False
    base_depth = os.path.abspath(directory).rstrip(os.sep).count(os.sep)
    for root, dirs, files in os.walk(directory):
        depth = os.path.abspath(root).rstrip(os.sep).count(os.sep) - base_depth
        if depth >= 3:
            dirs[:] = []
        for name in files:
            if name in READY_FILE_NAMES or name.endswith(READY_SUFFIXES):
                return True
    return False


def run_cli(command: list[str]) -> bool:
    exe = shutil.which(command[0])
    if not exe:
        return False
    print("[fetch] 执行：" + " ".join(command), flush=True)
    try:
        subprocess.run([exe, *command[1:]], check=True)
        return True
    except subprocess.CalledProcessError as error:
        print(f"[fetch] {command[0]} 失败（退出码 {error.returncode}）", file=sys.stderr, flush=True)
        return False


def via_modelscope_api(repo: str, out: str, revision: str | None) -> bool:
    try:
        from modelscope import snapshot_download  # type: ignore
    except Exception:
        return False
    print("[fetch] 使用 modelscope Python API", flush=True)
    kwargs = {"model_id": repo, "local_dir": out}
    if revision:
        kwargs["revision"] = revision
    try:
        snapshot_download(**kwargs)
        return True
    except Exception as error:
        print(f"[fetch] modelscope API 失败：{error}", file=sys.stderr, flush=True)
        return False


def via_huggingface_api(repo: str, out: str, revision: str | None) -> bool:
    try:
        from huggingface_hub import snapshot_download  # type: ignore
    except Exception:
        return False
    print("[fetch] 使用 huggingface_hub Python API", flush=True)
    kwargs = {"repo_id": repo, "local_dir": out}
    if revision:
        kwargs["revision"] = revision
    try:
        snapshot_download(**kwargs)
        return True
    except Exception as error:
        print(f"[fetch] huggingface_hub API 失败：{error}", file=sys.stderr, flush=True)
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description="下载本地推理权重（首次运行）；已就绪时直接跳过")
    parser.add_argument("--repo-id", required=True, help="ModelScope / Hugging Face 仓库 ID")
    parser.add_argument("--local-dir", required=True, help="本地权重目录")
    parser.add_argument("--source", choices=["auto", "modelscope", "huggingface"], default="auto")
    parser.add_argument("--revision", default="", help="可选：分支、tag 或 commit")
    args = parser.parse_args()

    repo = args.repo_id.strip()
    out = args.local_dir
    revision = args.revision.strip() or None

    if is_ready(out):
        print(f"[fetch] 本地权重已就绪，跳过下载：{out}", flush=True)
        return 0
    if not repo:
        print("[fetch] 错误：仓库 ID 为空", file=sys.stderr)
        return 1

    os.makedirs(out, exist_ok=True)
    print(f"[fetch] 下载 {repo}（source={args.source}）→ {out}", flush=True)

    attempted: list[str] = []
    ok = False
    if args.source in ("auto", "modelscope"):
        attempted.append("modelscope API")
        ok = via_modelscope_api(repo, out, revision)
        if not ok and is_ready(out):
            ok = True
        if not ok:
            attempted.append("modelscope CLI")
            command = ["modelscope", "download", "--model", repo, "--local_dir", out]
            if revision:
                command += ["--revision", revision]
            ok = run_cli(command) or is_ready(out)
    if not ok and args.source in ("auto", "huggingface"):
        attempted.append("huggingface_hub API")
        ok = via_huggingface_api(repo, out, revision)
        if not ok and is_ready(out):
            ok = True
        if not ok:
            for exe in ("huggingface-cli", "hf"):
                attempted.append(f"{exe} CLI")
                command = [exe, "download", repo, "--local-dir", out]
                if revision:
                    command += ["--revision", revision]
                ok = run_cli(command) or is_ready(out)
                if ok:
                    break

    if ok and is_ready(out):
        print(f"[fetch] 下载完成，本地权重就绪：{out}", flush=True)
        return 0

    print(
        "[fetch] 错误：无法下载模型（已尝试：" + "、".join(attempted) + "）。\n"
        "  断网机器上必须预先放置本地权重；首次下载需要在有网络的环境，并安装\n"
        "  modelscope 或 huggingface_hub（或对应 CLI）。\n"
        "  也可手动下载到该目录后重试；不要提交权重到 Git。",
        file=sys.stderr,
        flush=True,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
