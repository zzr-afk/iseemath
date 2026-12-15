# iseemath

给游戏策划和 AI 协作使用的数学工作台。[打开在线版](https://zzr-afk.github.io/iseemath/)

用公式描述确定的数值关系，用日志检验猜想。收到修改方案后，可以在本地对照原模型试算，再决定采纳哪些改动。游戏规则来自你建立的模型，内置示例都可以独立打开。

### 晨昏之战 · 数值模型

[站位与行动点](https://zzr-afk.github.io/iseemath/?demo=position) · [天火与建筑净差](https://zzr-afk.github.io/iseemath/?demo=skyfire) · [模型和样本下载](projects/README.md)

[![站位与行动点 · 建模画布](docs/position.png)](https://zzr-afk.github.io/iseemath/?demo=position)

## 用三个例子上手

1. **追踪计算。** 在「普攻伤害模型」中记录基准，把攻击力从 15 改为 17。单次伤害从 11 变为 13，回合伤害从 33 变为 39。选择回合伤害，查看实际取值和运算步骤。用「展开运算」查看每条公式的最外层运算。
2. **研究隐藏关联。** 在「项目 → 从示例新建 → 即时制对局节奏 · 模拟观测」中，把单次伤害从 90 改为 180。理论 TTK 从 12.5 秒降到 6.25 秒，团战频率仍来自同一批模拟样本。点紫色连线查看散点图与拟合证据。即使两个指标一起上升，也可能只是因为都随对局时间变化。
3. **检查修改。** 打开「变更审查 → 试用示例」。按组勾选，查看哪些值或公式被直接修改、哪些结果受影响。用「比较不同输入下的结果」检查一段范围。采纳后可以一次撤销整组修改。和外部 AI 协作时，可先导出上下文，再导入对方返回的提案。

## 快速开始

环境：Node 24、pnpm 11。

Windows 可以直接双击 [start.bat](start.bat)：首次运行会自动安装依赖，然后启动开发服务器并打开浏览器。加 `--no-open` 参数（`start.bat --no-open`）则只启动、不打开浏览器。

手动启动：

```bash
pnpm install
pnpm dev        # 以终端输出的本地地址为准（端口被占用时 Vite 会自动换端口）
pnpm test       # Vitest
pnpm typecheck  # tsc -b --noEmit
pnpm build      # tsc -b && vite build
pnpm preview    # 预览生产构建
```

首次打开即进入建模画布。预置普攻伤害示例可直接编辑，修改输入后按回车或移开焦点即可重算。再次访问会打开上次的项目。顶栏「项目」菜单可以新建、打开、导入、导出项目。

## 工作台

| 任务 | 入口 | 可以核对什么 |
|---|---|---|
| 建模 | 建模画布、数据列表 | 输入、派生量、观测快照，显式公式依赖与隐藏关联，局部上下游和基准差值 |
| 核对数据 | 日志分析、数据表 | CSV / JSONL 的分组聚合与有效样本，行公式依赖，全表逐行检查 |
| 验证猜想 | 关联研究 | 选择 X、可选分母和 Y，查看配对与排除数、Pearson 相关系数、直线拟合，保存样本证据 |
| 寻找临界点 | 对比分析 | 逐点扫描单个输入，对照最多六个输出公式，导出图表和 CSV |
| 检查改动 | 变更审查 | 比较局部提案或同源项目版本，预览依赖和结果变化，按组采纳，保留最近 50 条采纳记录 |

显式计算边由公式推导。假设、相关、拟合均不参与公式求值。审查可采纳已有节点的可调常量值、公式和说明。若要保留新增节点或其他结构差异，请用「项目 → 导入为独立项目…」单独打开完整项目。

## 文档

- [产品边界与接手约定](AGENTS.md)
- [用户指南](docs/USER_GUIDE.md)涵盖画布、数据列表、日志与项目管理。
- [AI 工作流指南](docs/AI_GUIDE.md)说明如何交付上下文、编写提案和核对修改。
- [关联研究](docs/RESEARCH.md)说明取样、统计口径及证据如何保存。
- [数据检查](docs/DATA_CHECKS.md)介绍派生列、全表检查与数据源恢复。
- [项目格式规范](docs/PROJECT_FORMAT.md)列出 JSON 字段、公式语法和校验规则。
- [性能基准](docs/BENCHMARKS.md)记录 50 MB CSV 导入、重建、聚合的历史实测数据。

可直接导入的示例有

- [伤害公式示例](docs/examples/formula.project.json)：分组、常量、公式、影响边、折叠包。
- [数据表示例](docs/examples/collection.project.json)：数据集元数据、字段映射、行作用域派生列（导入后数据源需替换）。

示例由 `src/core/model/examples.test.ts` 在测试中校验，保证与当前 schema/不变量一致。

## 技术栈

React 18、TypeScript、Vite 6、Ant Design 5、React Flow 12、Zustand 5、Immer、Dexie 4 和 Vitest。`src/core` 存放纯 TypeScript 计算与校验逻辑，`src/features` 存放界面，`src/platform` 负责持久化。部署时请通过 HTTP 或 HTTPS 提供 `dist` 静态文件。

## 数据与隐私

项目和原始日志保存在当前浏览器的 IndexedDB。工具没有后端账号，也不会自动向 AI 发送数据。清除站点数据前请导出项目并另行保管原始日志。

项目 JSON 包含数值、公式、观测快照、统计摘要和采纳记录，不含原始日志文件。导入后需要重新绑定本地数据源。发给外部 AI 前，请先确认上下文或项目中可分享的名称、说明和数值范围。

## 在线界面

GitHub Pages 部署后入口：

https://zzr-afk.github.io/iseemath/

首次部署需要在仓库 `Settings → Pages → Build and deployment → Source` 选择 **GitHub Actions**，
之后推送到 `main` 会自动构建并发布 `dist`。
