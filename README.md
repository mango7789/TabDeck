# TabDeck

极简、高性能的 Chrome Manifest V3 新标签页扩展。采用 macOS 浅灰画布与浮雕卡片风格（自动适配深浅色模式），纯本地零后端、零外网 Favicon 请求，打包体积约 420 KB。

## 核心特性

- **书签看板**：直连 Chrome 原生书签栏，瀑布流多列分组卡片、支持组内排序与跨组拖拽、新建/编辑/删除书签组与书签。
- **标签页管理**：按域名自动聚合当前打开的所有标签页，显示最近访问时间，支持点击直达、一键 Star、单条/整组二次确认关闭、模糊搜索与分页。
- **Star 收藏与隐私上锁**：
  - 点击星标时弹窗选择或新建文件夹，支持拖拽排序与跨文件夹移动（含空文件夹）。
  - 支持单个文件夹上锁隐藏：默认保持等高卡片与居中锁图标，仅点击卡片右上角锁图标可展开，刷新自动恢复上锁并排在末尾。
  - 基于 `chrome.storage.sync` 自动跟随 Chrome 账号同步。
- **浏览历史**：两阶段零卡顿加载全量历史记录，支持多词/缩写模糊搜索、首页/末页/自定义页码跳转与二次确认删除。
- **顶部 Tab 自由排序**：支持实时跟随拖拽重排顶栏顺序，刷新自动回到上次所在 Tab。
- **全局快捷键**（可在 `chrome://extensions/shortcuts` 自定义）：
  - `Option + B` / `Alt + B`：直达新标签页（当前窗口已有则直接切换）。
  - `Option + S` / `Alt + S`：一键 Star / 取消 Star 当前网页。

## 本地构建与安装

```bash
npm install
npm run build
```

构建完成后：
1. 在 Chrome 地址栏打开 `chrome://extensions/`
2. 开启右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**，选择生成的 `dist` 目录即可

## 技术栈

- React 19 + TypeScript + Vite 7 + Tailwind CSS v4
- Zustand + Chrome Extension Manifest V3 API

## License

MIT
