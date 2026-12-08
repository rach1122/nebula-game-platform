#!/usr/bin/env bash
# 下载星云 V2 依赖的 WorkBuddy 云 SDK 到 vendor/。
# 该文件是第三方产物，不入库（内含上游公开 AppID，提交会触发 GitHub 密钥扫描告警）。
# 站点已内置 CDN 降级，缺少本地副本时也能运行，只是首屏加载登录能力稍慢。
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
URL="https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js"
OUT="$DIR/vendor/workbuddy-cloud-sdk.js"

mkdir -p "$DIR/vendor"
echo "下载 $URL"
curl -fsSL --max-time 60 "$URL" -o "$OUT"
echo "已保存：$OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
