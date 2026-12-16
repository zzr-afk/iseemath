# iseemath

[在线工作台](https://zzr-afk.github.io/iseemath/) · [用户指南](docs/USER_GUIDE.md) · [与 AI 协作](docs/AI_GUIDE.md) · [示例与样本](projects/README.md)

iseemath 是一款供人与 AI 协作的数值建模与数据分析工具。用画布追踪公式依赖，拖动输入观察下游变化，用样本检验变量之间的关联。收到修改方案后，可以先试算，再按组采纳或撤销。

## 输入增加，输出一定会增加吗？

[下载带上限的线性模型](docs/examples/linear-cap.project.json)，在「项目 → 导入为独立项目」中打开。模型先计算 `z = k * x`，再把输出限制为 `y = min(z, 上限)`。

当 `k = 3`、上限为 30 时，选中 `x`，把滑块从 8 拖到 12。画布会同时显示 `z` 从 24 增至 36，`y` 从 24 增至 30。点「曲线」可看到，`x` 达到 10 之后，`z` 继续增长，`y` 保持在 30。

![画布显示输入 x 从 8 变为 12，以及线性值 z 和输出 y 的变化](docs/linear-cap.png)

拖动只做试算。点「应用」写入新值，点「复位」放弃试算。[查看两条曲线](docs/linear-cap-scan.png)

## 可以核对什么

| 问题 | 操作 |
| --- | --- |
| 这个数怎样算出来？ | 在「建模画布」选中派生量，查看公式来源、代入步骤和直接下游。 |
| 参数在哪个区间起作用？ | 在「对比分析」扫描一个输入，同时查看最多六个输出。滑块、曲线和表格联动，支持导出 PNG 和 CSV。 |
| 统计结果基于哪些样本？ | 在「日志分析」导入 CSV 或 JSONL，筛选、分组并核对有效样本数。数据表支持逐行计算和全量验证。 |
| 两个量是否一起变化？ | 在「关联研究」查看配对样本、散点图、相关系数和线性拟合，保留证据与适用范围。 |
| AI 改了什么？ | 在「变更审查」导入提案或同源项目，比较原值、新值、增删的依赖及下游影响，选择要采纳的修改组。 |

**显式依赖**由公式确定，输入变化会触发重算。**隐藏关联**记录假设或统计证据，不参与求值。相关性本身不能证明因果关系。

## 本地使用

使用 Node.js 24 和 pnpm 11。Windows 用户可双击 [start.bat](start.bat) 启动工作台，或在项目目录运行以下命令。

```sh
pnpm install
pnpm dev
```

项目和原始数据保存在当前浏览器中。本地版与在线版各自保存数据。切换环境前请导出项目 JSON，另存原始数据文件。工具不会自动把数据发送给 AI，分享前请核对数值、公式和统计摘要。

## 开发与发布

- 运行 `pnpm test` 执行测试，`pnpm typecheck` 检查类型，`pnpm build` 生成静态站点，`pnpm preview` 预览构建结果。
- 维护者安装 Git for Windows 并登录 GitHub 后，双击 [push.bat](push.bat)，将本地 `main` 已提交的版本推送到 `origin/main`。脚本不自动添加或提交文件。远端含本地没有的提交时会停止。推送后可在 [GitHub Actions](https://github.com/zzr-afk/iseemath/actions/workflows/deploy-pages.yml) 查看部署进度。

[产品边界](AGENTS.md) · [项目格式](docs/PROJECT_FORMAT.md) · [关联研究](docs/RESEARCH.md) · [数据检查](docs/DATA_CHECKS.md) · [性能基准](docs/BENCHMARKS.md)
