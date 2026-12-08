# 星云 V2（NEBULA V2）

类 Steam 游戏平台的全栈演示版。在 V1 的商店体验基础上，加入了**云端账号体系**与**跨设备数据同步**。

## 主要功能

- 短信 / 邮箱验证码登录，微信网页授权登录
- 购物车、愿望单、游戏库保存在云端数据库，登录后自动同步
- 结算写入云端订单表，可查看订单记录
- 用户数据通过行级安全（RLS）隔离，每位玩家只能读写自己的数据
- 保留 V1 的轮播、筛选排序、详情弹窗、响应式布局

## 技术栈

- 前端：原生 HTML + CSS + JavaScript
- 云服务：WorkBuddy Cloud Service（认证 + PostgreSQL 数据库 + RLS）
- 数据表：`user_game_state`（购物车 / 愿望单 / 游戏库）、`orders`（订单，含下单时的商品快照）
- SDK：按「本地 `vendor/` → CDN（fetch 执行）→ CDN（script 标签）」三级降级加载；全部不可用时自动切换为本地模式（localStorage），页面不会白屏

## 本地运行

```bash
cd nebula-v2
python -m http.server 8766
```

浏览器访问 `http://127.0.0.1:8766/`。

> 注意：由于涉及云端登录，需要通过 HTTP 服务访问，直接双击 `index.html` 可能导致登录跳转异常。

## 目录结构

```
nebula-v2/
├── index.html          # 页面结构
├── styles.css          # 样式
├── app.js              # 业务逻辑与云端数据读写
├── data.js             # 游戏数据
├── cloud-config.js     # 云服务公开配置（不含密钥）
├── assets/covers/      # 游戏封面
├── scripts/fetch-sdk.sh # 下载云 SDK 到 vendor/（可选，缺失时走 CDN）
└── README.md
```

## 关于 `vendor/`

云 SDK 是第三方构建产物，**不纳入版本库**：

- 文件内嵌上游公开的微信 AppID，提交后会触发 GitHub 密钥扫描告警（并非本项目密钥，也不是真实凭据）；
- 文件可从 CDN 随时重新获取，页面已内置 CDN 降级。

需要本地副本时执行：

```bash
bash scripts/fetch-sdk.sh
```

## 说明

本项目为演示用途，游戏与价格均为虚构数据，不涉及真实支付。
