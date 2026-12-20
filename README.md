# In Falsus Web B50

纯前端 **In Falsus** 网页查分器（Vite + React + TypeScript），支持 **GitHub Pages** 部署。所有成绩解析、计算与导出均在浏览器本地完成，不上传任何存档。

## 已对齐 `MLJ_InFalsus_Mods / PotentialSystem` 源码的特性

- **兼容真实 `savestate_ptt_v1.json`**：支持数字 `songId`、难度位标记 `1 / 2 / 4 / 8`（以及字符串难度名）、字符串 `score`，并自动忽略废弃的 `source: "summary"` 记录。
- **内置三套完整定数表**（各 320 谱面，提取自 `MLJ_InFalsus_Mods/PotentialSystem/Assets`）：
  - **萌泪酱 v6**（默认，按 `chartId` 匹配）
  - **安小璃**（按 `songId + difficulty` 匹配，页面支持一键从上游 GitHub 更新，失败自动回退本地快照）
  - **官方等级**（整数等级，取自 `MengLeiConstants.json` 的 `Level` 字段）
- **严格对齐 PTT 计算规则**：
  - `resultClear >= 2`（DiveCleared / FullLink / PerfectDive）为通关（+0.2 bonus）
  - 去重先按 `performance(score, lamp)` 最大比较，同表现优先更早的已知 `achievedAt` 时间
  - `THEORETICAL MAX` 按当前定数表**全部可用谱面**的 `C + 2.2` 计算 `(sum(top50) + sum(top10)) / 60`
  - 展示数值**向下截断**到 3 位小数（不四舍五入）
- **支持拖拽导入 / 本地持久化 / B50 PNG 分享图导出 / 提升空间分析**

## 本地开发

```bash
npm install
npm run dev
npm run build
```

## 部署到 GitHub Pages

仓库已内置 `.github/workflows/deploy.yml`：

1. 在 GitHub 新建一个公开仓库（例如 `infalsus-web-b50`），并将本项目代码推送到 `main` 分支。
2. 打开仓库的 **Settings → Pages → Build and deployment**，将 **Source** 选择为 **GitHub Actions**。
3. 每次推送到 `main` 后会自动构建 `dist/` 并发布到 GitHub Pages（`vite.config.ts` 已配置 `base: './'`，兼容子路径与自定义域名）。

## 后续可扩展

- 如需显示歌名、曲师与封面图，请将社区元数据填入 `src/data/songs.json`（按 `songId` 关联）。
- 当前仅读取 mod 生成的 `savestate_ptt_v1.json`；如需完全脱离 mod 直接读取原版 `savestate_V3.sav`，可后续补充 `.sav` 二进制解析器。
