# 项目文件

通过「项目 → 从示例新建」打开独立副本，也可下载后导入。

## 示例入口

[基础公式](https://zzr-afk.github.io/iseemath/?demo=attack) · [模拟观测](https://zzr-afk.github.io/iseemath/?demo=tempo) · [推塔决策](https://zzr-afk.github.io/iseemath/?demo=siege) · [晨昏之战](https://zzr-afk.github.io/iseemath/?demo=date)

可下载[带上限的线性模型](../docs/examples/linear-cap.project.json)、[伤害公式](../docs/examples/formula.project.json)或[数据表结构](../docs/examples/collection.project.json)。表结构示例需要另外绑定本地数据源。

## 晨昏之战

[![站位与行动点的建模画布](../docs/position.png)](https://zzr-afk.github.io/iseemath/?demo=position)

| 模型 | 项目文件 | 扫描输入 |
| --- | --- | --- |
| [站位与行动点](https://zzr-afk.github.io/iseemath/?demo=position) | [JSON](date_站位与行动点.numlab.json) | 回位消耗，0–6 AP |
| [天火与建筑净差](https://zzr-afk.github.io/iseemath/?demo=skyfire) | [JSON](date_天火抉择.numlab.json) | 天火伤害，24–60 点 |

AI 对照样本可单独下载。[分叉明细](samples/choices.csv)含 7,122 个决策时点，[整局记录](samples/matches.csv)含四档各 8,192 局。天火受击建筑余血按敌正我负计。

顶栏「项目 → 从示例新建 → 晨昏之战」可创建独立副本。这里按回合、行动点和攻击次数推演。也可以导入 `projects/date_晨昏之战_v6.numlab.json`。展开分组查看输入，或在「数据列表」按英雄名搜索，查看公式和依赖。

- 塔位填晨辉的零起点坐标。高地 (2,9)、外塔 (5,9) 相距 3 格。试把高地改为 (4,10)，达标值会变成 0。间距检查不含寻路。
- 行动预算默认一次普攻、一次小技能。改速度或次数可查看余量，负数代表超支。默认未移动，特殊技能按实际费用修改。
- 火焰风暴的「留在火区」填 0 或 1。两段原始伤害不计减伤。兵线与天火按无其他伤害推算。
- 英雄基础属性来自 DemoRules.cs。数据为独立设计快照，修改后请导出保存，不会自动改写 Unity。

v6 修正了碎空斩的转攻公式。防御加 2 后最高转为 9 点额外攻击，默认两击原伤 44。旧项目保留原值，需要新规则时请从模板新建。

「项目 → 从示例新建 → 推塔决策」打开独立示例。在「对比分析」中比较前兵生命 8 和 9 对拆塔伤害的影响。也可导入 `siege.numlab.json`。已保存的工程不会被示例覆盖。

- `date_当前平衡推演_v0.numlab.json`
