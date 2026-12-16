# iseemath 项目格式规范

本文是导入/导出 JSON 的规范性说明，对应 `schemaVersion: 1`（应用版本 0.2.0）。实现以 `src/core/model/projectSchema.ts`、`src/core/model/invariants.ts` 与 `src/platform/storage/autosave.ts` 为准。

> [AI 工作流指南](AI_GUIDE.md) 说明如何交换上下文和修改提案。§1–§9 描述完整项目文件。§10 区分求值、数据和协作基线的哈希。

## 1. 文件与信封

项目文件是 UTF-8 编码的 JSON，扩展名建议 `.numlab.json` 或 `.json`。不允许注释、尾随逗号。

标准导出信封：

```json
{
  "format": "numlab",
  "schemaVersion": 1,
  "appVersion": "0.2.0",
  "exportedAt": 1730000000000,
  "project": { "...": "见 §3" },
  "viewState": { "...": "见 §8.6" },
  "comparisonRuns": []
}
```

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `format` | string | 导出时写 `"numlab"` | 导入只认 `project` 字段；该字段不参与校验 |
| `schemaVersion` | number | 导出时为 `1` | 信封版本；导入不校验 |
| `appVersion` | string | 导出时写应用版本 | 仅供诊断 |
| `exportedAt` | number | 导出时为毫秒时间戳 | 仅供诊断 |
| `project` | object | 是（信封形式） | 见 §3 |
| `viewState` | object | 否 | 折叠、节点尺寸及视口，加载时补齐缺省项，见 §8.6 |
| `comparisonRuns` | array | 导出时为 `[]` | 预留；当前导入完全忽略 |

**导入兼容裸项目**：如果没有 `project` 字段，解析器把整个 JSON 当作 `project` 对象。因此最小可导入文件就是一个 `Project`。

`parseProject` 用 Zod 解析项目并丢弃未知字段。字段拼写错误可能被静默忽略。导出草稿时，信封另含 `draft: true`，项目导入流程相同。

`iseemath-context` 和 `iseemath-proposal` 是协作文件，后者通过审查流程应用到当前项目。完整项目也可以作为对照文件进行审查。只有「导入项目」会按 §9 新建一份项目。

## 2. 命名空间与名称规则

### 2.1 标识符

变量、分组、数据表的符号名 `name` 以及数据表字段名 `FieldDef.name` 必须满足：

```regex
/^[\p{L}_][\p{L}\p{N}_]*$/u
```

即：首字符为任意 Unicode 字母或下划线，后续为字母、数字或下划线。允许中文；禁止空格、运算符、标点和以数字开头。长度 1–128。

`label`（展示名）可自由填写，最长 256。

### 2.2 唯一性

- 变量、分组、数据表各自是独立命名空间：变量名在变量内唯一、分组名在分组内唯一、数据表名在数据表内唯一；均**不区分大小写**。
- 数据表字段名在**该表内**唯一，不区分大小写。
- 折叠包名项目内唯一，不区分大小写。
- 字段名与全局变量名**跨命名空间互斥**：字段不能遮蔽全局变量/函数/常量；变量也不能与任一数据表字段重名。UI 命令会拒绝；导入校验只检查部分项，AI 生成时必须自行遵守。
- 保留字/内置名不要用作符号名：`true`、`false`、`PI`、`E`、`and`、`or`，以及全部函数名（`abs`、`if` 等）。它们会优先按语法/函数解析，导致变量无法被引用。
- 分组名、数据表名、折叠包名**不是数值符号**，不能出现在公式中。

## 3. Project 对象

```json
{
  "schemaVersion": 1,
  "id": "proj_damage_example",
  "name": "伤害公式示例",
  "description": "可选",
  "nodes": { "<NodeId>": { "...": "见 §4" } },
  "datasets": [],
  "views": [],
  "comparisons": [],
  "tombstones": [],
  "relations": [],
  "bundles": [],
  "createdAt": 1730000000000,
  "updatedAt": 1730000000000
}
```

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `schemaVersion` | `1` | 是 | 必须是数字 1 |
| `id` | string | 是 | 项目 id；导入时会被替换为新 id |
| `name` | string | 是 | 非空项目名 |
| `description` | string | 否 | 项目说明 |
| `nodes` | object | 是 | 每个键须与对应节点的 `id` 相同，最多 10,000 个，见 §4 |
| `datasets` | DatasetMeta[] | 是 | 日志数据集元数据，见 §5 |
| `views` | AnalysisView[] | 是 | 保存的分析视图，见 §8.1 |
| `comparisons` | ComparisonConfig[] | 是 | 预留的模型与日志对比配置，见 §8.2 |
| `tombstones` | Tombstone[] | 是 | 删除节点墓碑，见 §8.3 |
| `scenarios` | Scenario[] | 否 | 预留，当前无 UI；`{ id, name, overrides: {nodeId: number} }` |
| `relations` | Relation[] | 是 | 隐藏关联，最多 50,000 条，见 §8.4 |
| `bundles` | Bundle[] | 是 | 折叠包，最多 500 个，见 §8.5 |
| `scanPreset` | ScanPreset | 否 | 参数扫描预设，见 §8.7 |
| `reviewHistory` | ReviewRecord[] | 否 | 最近 50 次已应用的审查记录，见 §8.8 |
| `createdAt` | number | 是 | 非负整数毫秒时间戳 |
| `updatedAt` | number | 是 | 非负整数毫秒时间戳 |

所有时间戳使用 Unix 毫秒。所有 `id` 都是字符串，建议保持唯一。显式依赖由公式引用生成。画布为展示计算过程临时拆出的运算也无需另写节点或关联。

## 4. 节点

### 4.1 公共字段

变量、分组、数据表共有：

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 1–64 字符；项目内唯一 |
| `kind` | `"variable" \| "group" \| "collection"` | 是 | 判别字段 |
| `name` | string | 是 | 符号名，规则见 §2 |
| `label` | string | 是 | 展示名，可重复 |
| `description` | string | 否 | 最长 4096 |
| `tags` | string[] | 是 | 每个最长 64，最多 64 个；没有时写 `[]` |
| `parentId` | string \| null | 是 | 归属上级 id；根节点写 `null` |
| `position` | `{x:number,y:number}` | 是 | 画布坐标，有限数值 |
| `color` | string | 否 | 最长 32 |
| `createdAt` | number | 是 | 非负整数毫秒 |
| `updatedAt` | number | 是 | 非负整数毫秒 |

层级约束：`parentId` 必须存在（或为 null），且不能形成环；自引用也是环。

### 4.2 变量节点

```json
{
  "id": "var_damage",
  "kind": "variable",
  "variableKind": "formula",
  "role": "output",
  "name": "伤害",
  "label": "最终伤害",
  "description": "可选",
  "tags": ["核心"],
  "parentId": "grp_combat",
  "position": { "x": 320, "y": 420 },
  "unit": "点",
  "precision": 2,
  "formula": "攻击力 * 技能倍率 - 防御力",
  "createdAt": 1730000000000,
  "updatedAt": 1730000000000
}
```

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `kind` | `"variable"` | 是 | |
| `variableKind` | `"constant" \| "formula" \| "curve" \| "table"` | 是 | |
| `role` | `"input" \| "intermediate" \| "output"` | 是 | 分析角色。用 `variableKind` 判断求值方式，用 `observation` 识别观测快照 |
| `unit` | string | 否 | 最长 32 |
| `precision` | number | 否 | 0–12 的整数 |
| `value` | number | constant 必需 | 有限数值，零必须明确写 `0` |
| `observation` | Observation | 否 | 仅常量可带，来源和统计口径见 §4.6 |
| `formula` | string | formula 求值必需 | 最长 8,192 个 UTF-16 码元，空公式会报错 |
| `curve` | CurveData | curve 必需（语义） | 见 §4.5 |
| `table` | TableData | table 必需（语义） | 见 §4.5 |

语义约束：

- `variableKind: "constant"` 不应同时带 `formula`；若 `role: "input"`，更不允许带公式（导入不变量会拒绝 `input + formula`）。
- `variableKind: "formula"` 使用 `formula` 字段；`curve`/`table` 节点本身不产生标量值（显示为 `—`），只能作为函数被调用。
- 只有 `constant` / `formula` 节点可以加入折叠包。
- 只有 `curve` 节点可被 `名称(x)` 调用；只有 `table` 节点可被 `名称(key, "列名")` 调用。

### 4.3 分组节点

```json
{
  "id": "grp_combat",
  "kind": "group",
  "name": "战斗",
  "label": "战斗",
  "tags": [],
  "parentId": null,
  "position": { "x": 80, "y": 80 },
  "createdAt": 1730000000000,
  "updatedAt": 1730000000000
}
```

分组是逻辑节点，不是 React Flow 容器；无额外字段。不能作为数值标识符引用，不参与计算。

### 4.4 数据表节点（Collection）

```json
{
  "id": "col_monster",
  "kind": "collection",
  "name": "怪物表",
  "label": "怪物数据表",
  "tags": ["批量"],
  "parentId": null,
  "position": { "x": 120, "y": 240 },
  "datasetId": "ds_monster",
  "dataRevision": 1,
  "dataMissing": false,
  "fields": [
    {
      "id": "f_hp",
      "name": "HP",
      "label": "生命值",
      "type": "number",
      "role": "input",
      "sourceColumnId": "c0:513ad2652efb3a88"
    },
    {
      "id": "f_power",
      "name": "Power",
      "label": "战力",
      "type": "number",
      "role": "derived",
      "formula": "HP * 2"
    }
  ],
  "createdAt": 1730000000000,
  "updatedAt": 1730000000000
}
```

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `kind` | `"collection"` | 是 | |
| `datasetId` | string | 是 | 绑定数据集 id；语义上应存在 |
| `fields` | FieldDef[] | 是 | 最多 512 个；字段单一事实源 |
| `dataRevision` | number | 是 | 非负整数；数据/映射变化时递增，参与求值缓存 |
| `dataMissing` | boolean | 否 | 数据不可用或字段映射失效；为 true 时禁止批量求值 |

FieldDef：

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 表内唯一 |
| `name` | string | 是 | 行作用域符号名，规则见 §2 |
| `label` | string | 是 | 展示名 |
| `type` | `"number" \| "string" \| "date" \| "enum"` | 是 | 输入列须与映射列类型兼容；派生列只能 `number` |
| `role` | `"input" \| "derived"` | 是 | |
| `sourceColumnId` | string | input 必需 | 必须指向绑定数据集的 `DatasetColumn.id` |
| `formula` | string | derived 求值必需 | 行作用域公式，最长 8,192 个 UTF-16 码元 |
| `unit` | string | 否 | 最长 32 |
| `missing` | boolean | 否 | 该字段映射失效；由重新校验写入 |

类型兼容规则：`number↔number`、`date↔date`、`string↔string`、`enum↔enum`，以及 `string↔enum`。其它组合不兼容。数值/日期字段才能参与派生公式（日期在内部是 epoch 毫秒）。

### 4.5 曲线与表格数据

CurveData：

```json
{
  "points": [{ "x": 1, "y": 10 }, { "x": 2, "y": 18 }],
  "interpolation": "linear",
  "extrapolation": "clamp"
}
```

- `points` 最多 2000 个，坐标必须有限。
- `interpolation` 可选 `linear`、`step`、`monotone`。`step` 在每个断点处取该点的值，包括末点。当前求值器对 `monotone` 也按线性插值处理。
- `extrapolation` 可选 `clamp`、`extend`、`error`。`extend` 按首段或末段延伸线性曲线，阶梯曲线保持端点值。求值前按 x 排序，建议生成时保持 x 严格递增。
- 空曲线运行时报“曲线没有数据点”。

TableData：

```json
{
  "keyColumn": "k",
  "columns": [
    { "id": "k", "name": "等级", "type": "number" },
    { "id": "atk", "name": "攻击", "type": "number" }
  ],
  "rows": [[1, 10], [2, 18]],
  "lookup": "linear"
}
```

- `keyColumn` 必须是 `columns[].id` 之一。
- `rows` 最多 5000 行，单元格为 number 或 string。
- `lookup`: `exact` / `linear`。`linear` 仅对数值 key 生效；非数值 key 退化为精确匹配。
- 调用形式 `表名(key, "列名")`；第二参数必须是字符串，且与 `columns[].name` **精确匹配**（当前实现按显示名查找，不是按列 id）。
- 精确查找找不到 key 时报错；线性查找会排序后插值，超出范围取端点值。

### 4.6 Observation（观测快照）

观测量沿用 `kind: "variable"` 和 `variableKind: "constant"`。节点的 `value` 保存统计值，公式读取此值。替换日志或导入项目后，快照保留上一次确认的值。确认刷新后，引用它的公式会重算。

下例是 `observation` 字段的内容。列标识和哈希仅作格式示意。

```json
{
  "datasetId": "ds_sample",
  "datasetHash": "example-hash",
  "datasetName": "样本.csv",
  "columnId": "col_x",
  "divisorColumnId": "col_z",
  "pairedColumnId": "col_y",
  "metric": "avg",
  "validCount": 3,
  "totalCount": 4
}
```

| 字段 | 约束与含义 |
|---|---|
| `datasetId`、`datasetHash`、`columnId` | 必填的非空字符串，标明数据集、取样时的数据指纹及当前列 |
| `datasetName` | 可选字符串，记录取样时的来源名 |
| `divisorColumnId` | 可选字符串，指定当前列按行相除的分母列 |
| `pairedColumnId`、`pairedDivisorColumnId` | 可选字符串，标明用于筛选有效配对的另一列及其分母列 |
| `metric` | 必填，取 `avg`、`median`、`p90`、`min`、`max`、`sum` 之一 |
| `validCount`、`totalCount` | 必填正整数，有效行数不能超过总行数 |

「关联研究」新建的观测量按有效配对取均值。上例用每行的 X/Z 与 Y 配对，三行有效，取这三行比值的平均。另一端的观测量用 `columnId = col_y`、`pairedColumnId = col_x` 和 `pairedDivisorColumnId = col_z`，因此两端样本一致。映射到已有设计量时，记录关联不会改写其公式或数值。

## 5. 数据集元数据

项目 JSON 保存日志元数据，不带原始日志字节或解析后的逐行数据。共享前请留意文件名、列名、观测数值、关联证据和审查历史仍会随项目导出。

```json
{
  "id": "ds_monster",
  "name": "怪物样例.csv",
  "format": "csv",
  "storage": "blob",
  "blobKey": "proj_monster_example:demo-blob",
  "encoding": "utf-8",
  "delimiter": ",",
  "hasHeader": true,
  "timeZone": "Asia/Shanghai",
  "dateFormat": "auto",
  "parserVersion": "2",
  "dataUnavailable": false,
  "rawBytesHash": "...",
  "parseParamsHash": "...",
  "contentHash": "...",
  "outputDigest": "...",
  "columns": [
    { "id": "c0:513ad2652efb3a88", "name": "HP", "type": "number", "sourceIndex": 0 }
  ],
  "rowCount": 3,
  "datasetHash": "...",
  "createdAt": 1730000000000
}
```

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 数据集 id |
| `name` | string | 是 | 原文件名或展示名 |
| `format` | `"csv" \| "jsonl" \| "xlsx" \| "manual"` | 是 | 当前 UI 支持 csv/jsonl；xlsx/manual 为预留 |
| `storage` | `"blob" \| "manual"` | 是 | blob = 原始文件在 IndexedDB；manual 为预留 |
| `blobKey` | string | 否 | `${projectId}:${随机串}`；导入时被清空 |
| `encoding` | string | 否 | `utf-8` / `gb18030` / `utf-16le` 等 |
| `delimiter` | string | 否 | CSV 分隔符 |
| `hasHeader` | boolean | 否 | CSV 是否有表头；JSONL 忽略 |
| `sheet` | string | 否 | 预留（Excel） |
| `timeZone` | string | 否 | IANA 时区，用于日期列 |
| `dateFormat` | string | 否 | `auto` / `epoch-ms` / `epoch-s` |
| `inferredColumns` | number[] | 否 | 自动识别类型的列，记录从 0 开始的 `sourceIndex`。未列出的列保留指定类型，旧项目缺少此字段时保留全部原类型 |
| `parserVersion` | string | 是 | 解析器版本，进入 `datasetHash` |
| `dataUnavailable` | boolean | 否 | 数据源不可用；为 true 时禁止运行相关分析 |
| `rawBytesHash` | string | 是 | 原始字节哈希；manual 为固定值 |
| `parseParamsHash` | string | 是 | 解析参数哈希 |
| `contentHash` | string | 是 | `hashString(rawBytesHash + "|" + parseParamsHash)` |
| `outputDigest` | string | 是 | 列式输出摘要 |
| `columns` | DatasetColumn[] | 是 | 最多 4096 列 |
| `rowCount` | number | 是 | 非负整数 |
| `datasetHash` | string | 是 | `hashString(contentHash + "|" + parserVersion + "|" + outputDigest)` |
| `createdAt` | number | 是 | 非负整数毫秒 |

DatasetColumn：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 稳定列 id，见 §5.1 |
| `name` | string | 规范化后的列名（重复表头会变为 `名称 (2)`） |
| `type` | `"number" \| "string" \| "date" \| "enum"` | 列类型 |
| `sourceIndex` | number | 原始列序号（0 起） |

### 5.1 稳定列 id

```text
columnId = "c" + sourceIndex + ":" + hashString(name.trim().toLowerCase())
```

`hashString` 是两条 FNV-1a 32 位通道，对 UTF-16 code unit 迭代，输出 16 位十六进制：

```js
function hashString(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") +
         (h2 >>> 0).toString(16).padStart(8, "0");
}
```

示例（`sourceIndex` / 规范化列名 → id）：

| 列 | id |
|---|---|
| 0 / `hp` | `c0:513ad2652efb3a88` |
| 1 / `atk` | `c1:1261745941ef77f4` |
| 2 / `def` | `c2:c5597e8c08f4a68b` |
| 3 / `区服` | `c3:1a438b209001b54f` |

重命名表头会改变列 id。**能从现有项目读到列 id 时，永远直接复用，不要重算。**

## 6. 公式语言

### 6.1 词法与值

- 空白（含换行）忽略。
- 数字：十进制，可带小数点和指数，如 `1`、`.5`、`1.`、`2e-3`。不支持十六进制。必须解析为有限数。
- 字符串：双引号；转义 `\"`、`\\`、`\n`、`\t`、`\uXXXX`（恰好 4 位十六进制）。字符串只能用于表格列名，不能参与算术或拼接。
- 标识符：`/^[\p{L}_][\p{L}\p{N}_]*$/u`。
- 字面量：`true`、`false`、`PI`、`E`。
- 运算符：`+ - * / % ^`、`< <= > >= == !=`、`and`、`or`、`? :`、`()`、`,`；绑定语句还使用 `=` 和 `;`。
- 值类型：number、boolean、string。没有 null/数组/对象。

### 6.2 优先级（低 → 高）

| 级别 | 运算符 | 结合性 |
|---|---|---|
| 1 | `条件 ? 值1 : 值2` | 右结合 |
| 2 | `or` | 左结合 |
| 3 | `and` | 左结合 |
| 4 | `< <= > >= == !=` | 非链式（禁止 `1<2<3`） |
| 5 | `+ -` | 左结合 |
| 6 | `* / %` | 左结合 |
| 7 | 一元 `+ -` | 前缀；低于 `^` |
| 8 | `^` | 右结合 |

关键例子：

| 表达式 | 结果/说明 |
|---|---|
| `-2^2` | `-4`（一元负号低于幂） |
| `2^-3` | `0.125` |
| `2^3^2` | `512`（右结合） |
| `-5 % 3` | `-2`（符号随被除数，同 JS `%`） |
| `1 < 2 and 2 < 3` | `true` |
| `1 < 2 < 3` | 解析错误：比较不能链式 |
| `true ? 1 : 1/0` | `1`（只求选中分支） |
| `false and 1/0 > 0` | `false`（短路） |

### 6.3 运算语义

- 算术与关系比较只接受 number；布尔/字符串不会隐式转数值。
- `==` / `!=` 是严格相等（`===`/`!==`），可比较任意值，不做类型转换。
- 除零、取余除零报错；`0^-1` 报错；`0^0 = 1`。
- 任何中间结果非有限（Infinity/NaN）都报错，不会静默返回 Infinity。
- `and` / `or` 的操作数必须是 boolean，且短路。
- 三元条件必须是 boolean，只求选中分支。
- `if(cond, a, b)` 是惰性特殊形式，恰好 3 个参数；未选中分支不求值。
- 单次标量求值步数上限 200,000；批量派生列每行上限 50,000。
- 公式不再使用 `eval` / `new Function`。

### 6.4 函数

| 函数 | 参数 | 语义 |
|---|---|---|
| `abs(x)` | 1 | 绝对值 |
| `ceil(x)` / `floor(x)` | 1 | 向上/向下取整 |
| `round(x)` | 1 | 四舍五入，半远离零 |
| `sign(x)` | 1 | -1 / 0 / 1 |
| `sqrt(x)` | 1 | 平方根；负数结果 NaN → 报域错误 |
| `exp(x)` | 1 | e^x |
| `ln(x)` | 1 | 自然对数 |
| `log10(x)` | 1 | 以 10 为底 |
| `log(x)` | 1 | 等价 `log10(x)` |
| `log(x, base)` | 2 | 任意底 |
| `pow(a, b)` | 2 | 幂（同 `^`，含 0 的负次幂检查） |
| `min(...)` / `max(...)` | ≥1 | 数值最值 |
| `clamp(x, lo, hi)` | 3 | `lo <= hi`，否则报错 |
| `lerp(a, b, t)` | 3 | `a + (b-a)*t` |
| `isNaN(x)` | 1 | `x` 为 NaN 或非数值时返回 true |
| `if(cond, a, b)` | 3 | 惰性条件 |

**未实现 `not`**。自动补全可能提示它，但求值会报“未知函数：not”。取反请写 `x == false` 或 `if` 分支。

### 6.5 局部变量

公式可以先用 `let` 定义局部变量，再写结果表达式。`let` 可省略；每条绑定必须以 `;` 结束：

```
let a = 基础主属性 * (1 + 主属性提成);
let b = a + 100;
a * b
```

`a = 基础主属性 * (1 + 主属性提成); b = a + 100; a * b` 与上式等价。

- 局部变量名遵循标识符规则，大小写不敏感；同一公式内不能重复定义。
- 初始化表达式只能引用**之前**的局部变量和全局变量；结果表达式可以引用全部局部变量。
- 局部变量优先于同名全局变量（遮蔽），但不会创建项目节点，也不会出现在画布或依赖边中。
- 局部变量只存在于当前公式，不能跨节点使用；需要复用时仍应建全局变量。
- `let`、`true`、`false`、`and`、`or`、`PI`、`E` 不能作为局部变量名。
- 依赖分析只收集未被局部绑定的自由标识符，因此局部变量不会产生“未知变量”或依赖边。

### 6.6 依赖、曲线与表格调用

- 依赖来源：公式中的**自由**标识符 + 函数调用名（`collectIdentifiers` + `collectCalls`）；局部绑定名会被排除。
- 仅调用内置函数时排除函数名。`min(x, y)` 依赖 `x` 和 `y`，`min * 2` 中的 `min` 仍按变量解析。按 `toLocaleLowerCase()` 建立索引并匹配变量，匹配失败会报“未知变量”。
- 分组/数据表/折叠包不是变量，无法解析为数值符号。
- 调用用户对象：`曲线名(x)`（1 个数值参数）；`表名(key, "列名")`（2 个参数，第二参数必须是字符串）。常量/公式节点不可调用。
- 静态依赖覆盖所有分支：即使某分支永远不会执行，其中引用的未知变量仍会导致绑定错误。
- Tarjan 强连通分量识别环内节点。环内报“循环引用”，被阻塞的下游报“上游存在循环引用，暂时无法计算”。其余节点按拓扑顺序求值。
- 解析失败时该节点错误为具体解析信息；不会保留旧值。

## 7. 数据表语义

### 7.1 字段分析

对每个 `role: "derived"` 字段：

1. 解析公式；空公式 → “派生列公式为空”；解析失败 → 解析错误信息。
2. 收集标识符与调用名；先按字段名解析（精确优先，其次大小写不敏感）。
3. 命中字段：
   - 若字段类型不是 number/date，记录“公式引用了非数值字段”；
   - 否则加入列级依赖。
4. 未命中字段的名字保留为全局引用，由项目级求值解析。
5. 对派生列做列级 DAG + Tarjan：
   - 环内字段 → “派生列存在循环引用”；
   - 依赖环但不在环内的字段 → “依赖的派生列存在循环引用”；
   - 其余按拓扑顺序求值。

### 7.2 逐行求值

- 行作用域：字段优先；字段不存在时回落到全局变量/曲线/表格。
- 输入字段：
  - number/date 字段直接复制列向量（date 为 epoch ms）；文本/enum 字段可展示，但不能参与数值公式。
  - 映射列缺失/类型不兼容 → 字段级错误，整列不可计算。
- 派生字段逐行执行：
  - 引用字段时，该行无效（空/坏）→ 报“字段在该行为空”；
  - 引用全局时，全局值缺失/非有限 → 报“变量没有有效数值”；
  - 单个派生列某行失败只让该行该列无效。
- `errorRows` 统计“至少一个派生列失败”的行数；`firstError` 记录该列第一个错误行与消息。
- 预览只取前 50 行；批量求值本身可以处理整表。
- `dataMissing` 或绑定问题存在时，不进行批量求值。

### 7.3 与全局变量的关系

- 派生列可以引用全局常量/公式/曲线/表格。
- 全局变量不能引用数据表字段；标量公式中写字段名会变成“未知变量”。
- 画布只画“全局变量 → 数据表”的类型级依赖边；不会展开行级边。

## 8. 其余项目结构

### 8.1 AnalysisView（分析视图）

```json
{
  "id": "view_1",
  "name": "按等级统计",
  "datasetId": "ds_1",
  "filters": [
    { "fieldId": "c1:...", "op": "gte", "value": 10 }
  ],
  "groupBy": ["c0:..."],
  "metrics": [
    { "id": "m1", "op": "avg", "fieldId": "c2:...", "alias": "平均伤害" }
  ],
  "chart": { "type": "line", "xFieldId": "c0:...", "yMetricIds": ["m1"] },
  "timeBucket": { "fieldId": "c3:...", "unit": "day" },
  "schemaHash": "...",
  "status": "active",
  "createdAt": 1730000000000,
  "updatedAt": 1730000000000
}
```

- `filters[].fieldId`、`groupBy[]`、`metrics[].fieldId`、`chart.xFieldId`、`timeBucket.fieldId` 都是 `DatasetColumn.id`。
- `Filter.op` 支持 `eq neq gt gte lt lte in contains isNull notNull`。可选的 `value` 可以是字符串、数字、布尔、null，或仅含字符串和数字的数组。
- `Metric.op`：`count sum avg min max median p90 p95`；`count` 可无 `fieldId`。
- `ChartSpec.type`：`line bar scatter histogram`；当前 UI 只生成 line/bar。
- `groupBy` 当前 UI 最多 3 个字段。
- `timeBucket.unit`：`minute hour day month`。
- `schemaHash` 只计算筛选、分组、指标、时间桶和图表 X 轴引用列的 id 与类型，先排序再哈希。未引用的列变化不会单独使视图失效。
- `status` 取 `active` 或 `broken`，`brokenReason` 为可选说明。恢复数据源后，可在「日志分析」显式恢复失效视图，工具会核对引用列和结构哈希。详见[数据核对](DATA_CHECKS.md)。

### 8.2 ComparisonConfig（预留对比配置）

当前 UI 的参数扫描用 `scanPreset`（§8.7）。`comparisons` 预留三种配置，导入时全部强制 `status: "broken"`、`brokenReason: "data-unavailable"`。没有配置时写 `[]`。

公共字段：`id name datasetId configHash status brokenReason? createdAt updatedAt`。

| `mode` | 额外字段 |
|---|---|
| `curve-vs-aggregate` | `analysisViewId`, `modelNodeId`, `keyFieldId`, `metricId`, `tolerance?` |
| `column-to-input` | `mapping: Record<NodeId, columnId>`, `truthColumnId`, `tolerance?` |
| `collection-vs-log` | `collectionNodeId`, `collectionFieldId`, `truthColumnId`, `tolerance?` |

`tolerance`：`{ abs?: number, rel?: number }`，非负。

### 8.3 Tombstone

```json
{ "nodeId": "var_old", "name": "旧变量", "deletedAt": 1730000000000 }
```

删除节点时记录，应用最多保留最近 500 条。导入只校验字段类型。公式按符号名解析，因此重新使用旧名可能让公式指向新节点。

### 8.4 Relation（隐藏关联）与 RelationEvidence（样本证据）

`relations` 用于记录假设和样本中的关系。`source` 与 `target` 是两个不同的现存节点 id，统计时分别对应 X 和 Y。隐藏关联允许成环，不驱动计算，也不证明因果。每条关联有唯一字符串 `id`，`kind` 固定为 `"influence"`。

下面的拟合记录与 §4.6 的观测快照采用相同的取样口径。

```json
{
  "id": "rel_1",
  "source": "var_x",
  "target": "var_y",
  "kind": "influence",
  "stage": "fit",
  "label": "比值与频率",
  "author": "示例",
  "note": "仅在本次样本范围内拟合",
  "evidence": {
    "datasetId": "ds_sample",
    "datasetHash": "example-hash",
    "datasetName": "样本.csv",
    "xColumnId": "col_x",
    "divisorColumnId": "col_z",
    "yColumnId": "col_y",
    "xLabel": "X / Z",
    "yLabel": "Y",
    "count": 3,
    "total": 4,
    "r": 1,
    "r2": 1,
    "slope": 2,
    "intercept": 1,
    "minX": 1,
    "maxX": 3,
    "createdAt": 1730000000000
  }
}
```

- `stage` 可省略。旧记录按 `hypothesis`（假设）展示。`correlation`（统计关联）与 `fit`（线性拟合）都必须附完整 `evidence`。在研究界面改回假设会清除证据。
- `label`、`author`、`note` 都是可选字符串。研究界面的标题最多 256 个码元，导入校验限制作者最长 128、解释最长 2,048。
- 「关联研究」创建记录时会检查同一对节点的两个方向。项目导入检查关联 id 唯一、端点存在且不同，不按端点去重。

`evidence` 除 `divisorColumnId` 外均为必填字段。

| 字段 | 约束与含义 |
|---|---|
| `datasetId`、`datasetHash`、`xColumnId`、`yColumnId` | 非空字符串，指向取样时的数据集版本和两列 |
| `datasetName`、`xLabel`、`yLabel` | 字符串，保留当时的来源和坐标轴说明 |
| `divisorColumnId` | 可选字符串，指定 X 的分母列 |
| `count`、`total` | 整数，导入要求 `2 ≤ count ≤ total` |
| `r`、`r2` | Pearson 相关系数在 [−1, 1] 内，样本内决定系数在 [0, 1] 内 |
| `slope`、`intercept` | 有限数，拟合式为 `Y = slope × X + intercept` |
| `minX`、`maxX` | 有限数，样本范围须满足 `minX < maxX` |
| `createdAt` | 非负整数毫秒时间戳 |

研究工具计算时要求至少 3 个有效配对且两轴均有变化。导入只能检查结构与数值范围。要复核证据，需恢复原始数据，用相同列及分母重算。内置模拟样本 `builtin:tempo` 由代码生成，使用其列式输出摘要作指纹，无需在 `datasets` 登记。操作步骤见[关联研究](RESEARCH.md)。

### 8.5 Bundle（折叠包）

```json
{
  "id": "bundle_1",
  "name": "乘区",
  "memberIds": ["var_attack", "var_skill"],
  "summary": { "mode": "product" },
  "color": "#4f9dff"
}
```

- `memberIds` 至少 1 个；成员必须是 `constant` 或 `formula` 变量；不能重复；一个节点最多属于一个包。
- `summary.mode`：`none member sum product avg min max`。
- `mode: "member"` 时 `summary.memberId` 必须是本包成员。
- 折叠状态不在 Bundle 内，而在 `viewState.bundleCollapsed`。
- 不支持包嵌套。

### 8.6 ProjectViewState

```json
{
  "schemaVersion": 1,
  "bundleCollapsed": { "bundle_1": true },
  "groupCollapsed": { "grp_combat": false },
  "nodeSizes": { "var_attack": { "width": 200, "height": 72 } },
  "viewport": { "x": 0, "y": 0, "zoom": 1 }
}
```

`viewState` 可整体省略。它在信封层，与 `project` 并列。加载时统一写入 `schemaVersion: 1` 并为缺失的 `bundleCollapsed`、`groupCollapsed`、`nodeSizes` 补上空对象。`viewport` 和 `nodeSizes` 可选。项目解析器不校验这里的坐标、缩放或成员结构。

### 8.7 ScanPreset（参数扫描预设）

在扫描页选择「保存为预设」后，项目的 `scanPreset` 保存一套配置。扫描结果和采样行按需重算。

```json
{
  "input": "var_attack",
  "outputs": ["var_damage", "var_cost"],
  "from": 0,
  "to": 100,
  "step": 5
}
```

- `input` 是一个节点 id，`outputs` 是有序的 1–6 个节点 id，每个 id 长 1–64。`from`、`to` 和 `step` 都是有限数，`step` 必须为正。
- 执行时，输入必须是具有有限数值的非观测常量，输出必须是公式。要求 `from ≤ to`，采样点最多 501 个。采样从起点按步长递增，终点只在步长能到达时计入。
- 前两个输出的单位兼容时，扫描页按所选顺序计算第一项减第二项的差值。首次超过指采样点上的比较结果。运行扫描不会修改原来的输入值。

### 8.8 ReviewRecord（已应用记录）

应用经审查的提案或项目对照修改时，工具把一条记录加到 `reviewHistory` 数组开头，保留最近 50 条。普通手工编辑不进入这份列表。下例是一条记录。

```json
{
  "id": "review_1",
  "at": 1730000000000,
  "source": "示例提案.json",
  "summary": "调整输入值",
  "changes": [
    { "nodeId": "var_attack", "name": "攻击力", "field": "value", "before": "90", "after": "100" }
  ]
}
```

`id` 为非空字符串，`at` 为非负整数毫秒时间戳，`source` 和 `summary` 分别最长 160、400。`changes` 最多 1,000 项，只记录实际应用的字段。每项的 `nodeId` 长 1–64，`name` 最长 128，`field` 最长 32。`before` 和 `after` **均为字符串**，各最长 8,192，包括数值的文本表示。提交修改提案时，`value` 的前后值仍要用 JSON 数字。

## 9. 导入校验与导入时改写

### 9.1 校验顺序

1. `importProjectFromText` 检查 `text.length ≤ 50 × 1024 × 1024`，长度按 UTF-16 码元计。
2. `JSON.parse`。
3. 取 `envelope.project ?? 整个对象`。
4. Zod `parseProject`：校验必需字段、类型、枚举、长度、数量上限；只报告**第一个**错误。
5. `validateProject` 收集结构错误，导入时报告第一条。

`validateProject` 检查以下约束。

- `nodes` 键和节点 id 一致。变量、分组、数据表的符号名为合法标识符，各自命名空间内不区分大小写唯一。
- `parentId` 为空或存在，且层级无环。数据表内的字段名不区分大小写唯一。
- 常量具有有限 `value`。带 `observation` 的变量必须是常量。`role: "input"` 的常量不得带非空公式。
- 隐藏关联两端存在且不同，关联 id 唯一。统计或拟合记录必须有证据。
- 折叠包名唯一，至少有一个成员，成员存在，不能重复打包，必须是 constant/formula。使用 member 汇总时，指定成员须属于本包。

导入阶段不解析公式，也不检查未知符号或计算环。数据表绑定、字段标识符与全局符号冲突、派生字段类型、视图引用、证据和实际样本的一致性、扫描预设能否执行等，需要在对应功能中核对。

### 9.2 强制改写

导入成功后会构造一个**新项目**：

- 分配新 `project.id`，把项目的 `createdAt`、`updatedAt` 设为当前时间。原有节点 id、观测快照、隐藏关联及其证据、扫描预设与审查历史保留。
- 清除各数据集的 `blobKey`，设 `dataUnavailable = true`。每个数据表节点设 `dataMissing = true`。
- 视图、对比配置均设 `status = "broken"` 和 `brokenReason = "data-unavailable"`。
- 打开新项目并按 §8.6 载入视图状态。启用持久化时新建本地项目记录。忽略 `comparisonRuns`。

要恢复日志，请在「日志分析」对原数据集使用「替换数据源」，保留数据集 id。核对映射后恢复符合条件的分析视图，并在「关联研究」复核已有证据。另行新增同名文件会得到不同的数据集 id。

### 9.3 上限

| 项 | 上限 |
|---|---|
| 导入 JSON 文本 | 52,428,800 个 UTF-16 码元 |
| 节点数 | 10,000 |
| 隐藏关联 | 50,000 |
| 折叠包 | 500 |
| 单条公式 | 8,192 个 UTF-16 码元 |
| 曲线点 | 2,000 |
| 表格行 | 5,000 |
| 数据表字段 | 512 |
| 数据集列 | 4,096 |
| 扫描输出数 / 运行采样点 | 6 / 501 |
| 审查记录数 / 每条修改项数 | 50 / 1,000 |
| 日志文件 | 50 MiB |

## 10. 求值、数据与协作基线的哈希

`src/core/eval/hash.ts` 中的 `stableStringify` 按键排序对象、跳过值为 `undefined` 的属性，保留数组顺序，并把 `-0` 写成 `0`。`hashString` 算法见 §5.1。这些哈希用于检测变更，不能证明文件来源。

### 10.1 求值缓存

当前 `EVAL_VERSION = "4"`。`computeEvalHash` 将节点按 `nodes` 的键排序，提取以下指纹，再计算 `hashString(stableStringify({ evalVersion, nodes }))`。完整项目导出不保存此缓存键。

| 节点 | 参与指纹的字段 |
|---|---|
| 变量 | `id kind name variableKind role`，再按类型选取 `value`、`formula`、`curve` 或 `table` |
| 数据表 | `id kind datasetId dataRevision dataMissing fields`，其中 `dataMissing` 缺省为 `false`，`fields` 保留完整内容和顺序 |
| 分组 | `id kind` |

变量改符号名会影响名称绑定，因而改变求值哈希。观测量按常量取 `value`。单独修改观测来源、节点展示名、坐标、颜色、精度、层级、隐藏关联、折叠包、视图、扫描预设或审查记录不会改变求值哈希。

### 10.2 数据与视图

`datasetHash` 随原始字节、解析参数、解析器版本和解析输出变化，计算式见 §5。`observation.datasetHash` 和 `evidence.datasetHash` 记录当时的指纹。`schemaHash` 仅描述分析视图所引用的列结构（§8.1）。相同列结构可以对应不同的样本。

### 10.3 协作基线

`src/core/review/review.ts` 中的 `reviewHash` 计算 `hashString(stableStringify({ version: EVAL_VERSION, project }))`，使用完整的 `Project`，不含信封层的 `viewState`。移动节点、编辑证据、保存扫描预设或应用提案都会改变基线。导入完整项目后，新项目 id 和时间戳也会影响基线。

提案的 `projectId` 和 `baseHash` 必须匹配当前项目。审查后应用前会再次核对基线。发生冲突时，应重新导出 AI 上下文。

## 11. 最小示例

完整可导入文件见：

- [formula.project.json](examples/formula.project.json) — 分组、三个常量、一个公式、影响边、折叠包；
- [collection.project.json](examples/collection.project.json) — 数据集元数据、输入字段映射、派生列、全局常量引用；

最小项目骨架：

```json
{
  "schemaVersion": 1,
  "id": "p1",
  "name": "最小项目",
  "nodes": {},
  "datasets": [],
  "views": [],
  "comparisons": [],
  "tombstones": [],
  "relations": [],
  "bundles": [],
  "createdAt": 0,
  "updatedAt": 0
}
```

## 12. 版本演进

- 当前只接受 `project.schemaVersion === 1`；没有迁移管线时会直接报错。
- 新增字段应保持向后兼容（可选）；删除/改名字段需要提升 `schemaVersion` 并实现迁移。
- `format` / 信封 `schemaVersion` 目前不参与导入判断，但外部工具应继续写入标准值。
