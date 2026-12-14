<div align="center">

# Forma-Training

**100% 本地优先（Local-First）的运动数据分析与科学训练计划工作台**

[English](./README.md) | **简体中文**

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![Local-First](https://img.shields.io/badge/存储方式-100%25%20本地%20IndexedDB-3b82f6)](#隐私与本地优先架构)

**[在线试玩 Demo（免登录直接体验）](https://unhealthyballer.github.io/Forma-Training-Data-Analyst-v0.1.0/)** · **[中文使用说明书](./USER_GUIDE.zh-CN.md)** · **[English Guide](./USER_GUIDE.md)**

</div>

---

<!-- 可选：在 GitHub 网页编辑器中拖入 1-2 张深浅色界面截图，把生成的图片链接贴在这里 -->
<!-- ![Forma-Training 界面预览](./docs/preview.png) -->

## 为什么要做 Forma-Training？

市面上的运动分析软件大多要三选一：按月付订阅费、把几年的 Apple Health / 手表隐私数据上传到陌生云服务器，或者满屏让人望而却步的生涩缩写。

**Forma-Training 完全在你的浏览器本地运行**——免注册、免登录、无云端数据库、零上传：

- **GB 级 Apple Health 流式解析**：直接拖入 iPhone 健康导出的 `导出.zip` / `export.xml`（完整兼容中文 iOS `导出.xml`），在浏览器 Web Worker 中流式解压解析，原子写入本地 IndexedDB（`Dexie`）。
- **多设备与增量导入**：
  - **完整归档导入**：Apple Health `.zip` / `.xml`
  - **单次增量合并**（保留原有历史）：Garmin / COROS `.fit`、`.gpx`、`.tcx`，以及 Forma 标准 `.csv` 模板
- **克制、诚实的运动科学分析**：
  - 严格区分 **心率训练量**（5 区间加权）与 **体感强度分（sRPE）**，绝不把不同量纲的数据偷偷混算。
  - 追踪 **体能基础 / 近期疲劳 / 本周体感训练量**，休息日自动推进衰减至今日，每个核心指标均内置 `i` 悬停公式说明。
  - 追踪 **HRV（SDNN · ms）** 28 天个人基线区间、静息心率、手表睡眠分期（自动去重 iPhone `InBed` 重叠记录）与最大摄氧量。
  - 透明的 **今日恢复状态** 拆解，基线样本不足时诚实标注「基线建立中」，绝不硬编分数。
- **聚焦 10 项主流运动（V1）**：健身、HYROX、CrossFit、跑步、篮球、足球、骑行、网球、羽毛球、徒步。
- **离线科学排课 + 自由联动你自己的 AI / Agent**：
  - 内置 10 项运动 100 个动作库，离线一键生成 4 / 8 / 12 周训练计划，包含高血压/憋气动作拦截、急性生病恢复锁、旧伤替换、连续高冲击提醒等安全规则。
  - 支持导入外部 **`.json` / `.csv` / `.xlsx`** 课表，启用前实时执行时长与医疗安全校验。
  - 一键导出 **日历文件（`.ics`）** 导入 iPhone / Apple Watch 日历，或导出 **4 表 Excel（`.xlsx`）**。
  - 支持 **零 API 复制近况**（复制脱敏训练近况与模板发给任意 ChatGPT / Claude / 豆包 / 自建 Agent）或可选 **浏览器直连 OpenAI 兼容接口**。
- **深浅双主题 + 中英双语界面**：一键切换 **深色模式** ⇄ **浅色模式** 与 **中文 ⇄ English** 界面（首次打开自动匹配浏览器语言），默认自带 90 天「示例体验」数据，与「我的数据」彻底隔离。

---

## 隐私与本地优先架构

- **数据只留在你的设备里**：所有训练记录、生理指标、打卡、身体档案和训练计划全部存在本地浏览器 IndexedDB（`forma_training_db_v1`）。
- **体验模式与个人数据彻底隔离**：在示例模式下的任何操作都不会污染你的个人档案或备份文件。
- **一键备份与恢复**：随时导出个人全量 JSON 备份并在新设备恢复。AI API Key 仅存放在浏览器 `localStorage`（`forma_ai_secrets_v1`），**绝不写入**健康备份 JSON。
- **零静默外发**：默认完全离线；仅当你主动点击「AI 微调」时，浏览器才会把页面上完整预览过的脱敏摘要直接发送给你自己配置的接口地址。

---

## 本地运行

```bash
npm install
npm run dev
```

浏览器打开 `http://localhost:3000` 即可使用。

---

## 免费部署上线

项目采用纯静态导出（`output: 'export'`），无需任何服务器费用即可免费部署：

### 方式一：Vercel / Cloudflare Pages（推荐）
- **Build Command**：`npm run build`
- **Output Directory**：`out`

### 方式二：GitHub Pages（子路径部署）
```bash
# 将 /forma-training 替换为你的仓库名
NEXT_PUBLIC_BASE_PATH=/forma-training npm run build
# 将生成的 ./out 目录发布到 GitHub Pages 即可
```

---

## 测试与真实导出包基准检查

```bash
npm run typecheck
npm test

# 可选：用你自己的 Apple Health export.zip 测试流式解析完整性
APPLE_HEALTH_ZIP=/path/to/export.zip npm run bench:zip
```

---

## 使用文档

- [中文使用说明书（USER_GUIDE.zh-CN.md）](./USER_GUIDE.zh-CN.md)
- [User Guide (English)](./USER_GUIDE.md)

## 开源协议

MIT License — 详见 [LICENSE](./LICENSE)。
