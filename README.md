<div align="center">

# Forma-Training

**Local-First athletic data analytics & scientific training plan workbench.**

**English** | [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![Local-First](https://img.shields.io/badge/Storage-100%25%20Local%20IndexedDB-3b82f6)](#privacy--local-first-architecture)

**[Live Demo (No Login Required)](https://unhealthyballer.github.io/Forma-Training-Data-Analyst-v0.1.0/)** · **[User Guide](./USER_GUIDE.md)** · **[中文使用说明书](./USER_GUIDE.zh-CN.md)**

</div>

---

<!-- Optional: drag & drop 1-2 screenshots (Dark / Light mode) into GitHub's README editor and paste them here -->
<!-- ![Forma-Training Preview](./docs/preview.png) -->

## Why Forma-Training?

Most fitness analytics tools force a trade-off: pay a monthly subscription, upload years of private Apple Health / watch records to a third-party server, or wade through cryptic sports-science acronyms.

**Forma-Training** runs **100% in your browser** — no login, no cloud database, no backend server:

- **Zero-Upload Local Parsing**: Drag and drop multi-gigabyte Apple Health `export.zip` / `export.xml` (including Chinese iOS `导出.xml`) directly into the browser. Parsed locally in a streaming Web Worker and stored atomically in IndexedDB (`Dexie`).
- **Multi-Device Support**:
  - **Full archive**: Apple Health `.zip` / `.xml`
  - **Incremental merge** (preserves existing history): Garmin / COROS `.fit`, `.gpx`, `.tcx`, and Forma Standard `.csv`
- **Honest Sports-Science Analytics**:
  - Strict separation between **Heart-Rate Load** (5-zone weighted) and **Subjective Effort Load (sRPE)** — never silently mixing incompatible units.
  - **Fitness / Fatigue / Form** trend (`CTL / ATL / TSB`) with automatic rest-day decay to today.
  - **HRV (`SDNN · ms`)** 28-day personal baseline band, Resting HR, Watch Sleep Stages (deduplicated against iPhone `InBed`), and VO₂ Max.
  - Transparent **Readiness** factor breakdown with explicit baseline completeness checks.
- **10 Core Sports (V1)**: Strength (健身), HYROX, CrossFit, Running (跑步), Basketball (篮球), Football (足球), Cycling (骑行), Tennis (网球), Badminton (羽毛球), Hiking (徒步).
- **Deterministic + Bring-Your-Own-AI Plan Engine**:
  - Generates 4 / 8 / 12-week plans offline from a 100-drill exercise library with medical & injury safety guardrails (hypertension / Valsalva guard, acute-illness recovery lock, consecutive high-impact protection).
  - Imports external plans from **`.json`**, **`.csv`**, or **`.xlsx`** with live safety validation before activation.
  - Exports active plans to **Calendar (`.ics`)** or **4-sheet Excel (`.xlsx`)**.
  - **Zero-API Agent Copy** (copy sanitized training context + schema to ChatGPT / Claude / any Agent) or optional **Browser-Direct OpenAI-Compatible Endpoint**.
- **Dual Precision Theme & Bilingual UI**: Instant **Dark Mode** ⇄ **Light Mode** toggle and 1-click **English ⇄ 中文** UI switch (auto-detects browser language on first visit), plus 90-day Demo Mode isolated from Personal Mode.

---

## Privacy & Local-First Architecture

- **Your health records stay on your device**: All workouts, daily metrics, check-ins, profiles, and plans live strictly in browser IndexedDB (`forma_training_db_v1`).
- **Demo / Personal isolation**: Demo edits never contaminate your personal profile or personal backups.
- **Safe JSON Backup & Restore**: Export/restore full personal data anytime. AI API keys are stored only in browser `localStorage` (`forma_ai_secrets_v1`) and are **excluded** from JSON backups.
- **Transparent AI Calls**: Zero network calls by default. Only when you explicitly trigger **AI Adjust** does your browser send the previewed, sanitized summary directly to the endpoint you configured.

---

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Deploy Your Own

Forma-Training builds as a pure static site (`output: 'export'`), so you can host it for free with zero backend maintenance:

### Option 1: Vercel / Cloudflare Pages (Recommended)
- **Build Command**: `npm run build`
- **Output Directory**: `out`

### Option 2: GitHub Pages (Subpath Deployment)
```bash
# Replace /forma-training with your repository name
NEXT_PUBLIC_BASE_PATH=/forma-training npm run build
# Deploy the generated ./out directory to GitHub Pages
```

---

## Verification & Real-ZIP Benchmark

```bash
npm run typecheck
npm test

# Optional: benchmark streaming parser integrity against your own Apple Health export.zip
APPLE_HEALTH_ZIP=/path/to/export.zip npm run bench:zip
```

---

## Documentation

- [User Guide (English)](./USER_GUIDE.md)
- [使用说明书（简体中文）](./USER_GUIDE.zh-CN.md)

## License

MIT — see [LICENSE](./LICENSE).
