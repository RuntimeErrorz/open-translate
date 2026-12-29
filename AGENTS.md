# Open Translate Agent Guidelines

## 1. 交付与超越原则（强制要求）
- **凡是完成任何功能开发或 Bug 修复，必须立即与以下两个参考样本做代码级真实对比，找差距并力争超越**：
  1. **官方原版沉浸式翻译**（本地 Chrome 扩展目录中的 `1.35.4_0`）
  2. **开源重写版沉浸式翻译**（`D:\Extra\open-immersive-translate`）
- 对比必须落实到真实源码细节（DOM 遍历、样式注入与优先级、Token 级原地替换、SPA 路由、MutationObserver 防重、Shadow DOM、规则配置、性能调度与还原清理），发现仍落后原版或开源版之处要优先补齐并以测试/真实浏览器验证为准，不允许停留在“大概能用”。

## 2. 架构与工程边界
- **轻量 TypeScript + `esbuild` 构建（Chrome MV3，零运行时第三方依赖）**：使用 `TypeScript`（`tsc --noEmit` + `erasableSyntaxOnly`）做编译期类型拦截，使用 `esbuild`（`npm run build`）打包输出至 `dist/`，严禁引入 React/Vue/Webpack 等重型运行时框架或臃肿依赖树；保持 Node 24 原生可直接运行源码单测，Chrome/Edge 从 `dist/` 加载已构建扩展。
- **禁止运行时域名特判**：不要在 `content/` 或 `background/` 逻辑里写死特定网站域名、特定站点事件或临时特判分支；问题优先通过通用浏览器标准机制（CSS 属性开关、通用 DOM 测量、History API、MutationObserver 属性监听等）解决，网站差异通过 [shared/site-rules.js](shared/site-rules.js) 的声明式规则表达。
- **永久剔除的功能范围（严禁引入）**：`我的账户`/登录/付费/遥测、视频字幕、AI Write、EPUB 阅读器、PDF 翻译、漫画/图片翻译。

## 3. 仓库与验证纪律
- **禁止提交 REA 逆向产物**：`docs/rea_*.md` 等逆向报告与规范文档仅限本地参考，已在 `.gitignore` 中忽略，绝对不要添加进 Git 提交或推送到远程仓库。
- **修改后必测**：所有改动完成后必须运行 `npm run typecheck`、`npm run build` 与 `node "tests/run_tests.mjs"`；涉及网页翻译引擎、样式、Shadow DOM 或后台消息链路时，需在真实 Chrome/Edge（headless 加载 `dist/` 扩展）跑通端到端回归并亲自核对输出。
