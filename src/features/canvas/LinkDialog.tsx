import { useMemo, useState } from 'react';
import { Alert, Input, Modal, Segmented } from 'antd';
import { updateNode } from '@/core/model/commands';
import { evaluateProject, type ProjectEvaluation } from '@/core/eval/projectEval';
import { useProjectStore } from '@/stores/projectStore';
import { useUiStore } from '@/stores/uiStore';
import { formatNumber } from '@/utils/format';
import { appendDependencyFormula, type LinkOperator } from './dependencyLink';

export default function LinkDialog({source, target, close, current}: {
  source:string; target:string; close:()=>void; current:ProjectEvaluation;
}) {
  const {project, runCommand, readOnly} = useProjectStore();
  const from = project.nodes[source];
  const to = project.nodes[target];
  const original = to?.kind === 'variable' ? to.formula ?? String(to.value) : '';
  const [base] = useState(project);
  const [op,setOp] = useState<LinkOperator | 'custom'>(original === '0' ? '=' : '+');
  const [custom,setCustom] = useState('');
  const formula = op === 'custom' ? custom : appendDependencyFormula(original, from?.name ?? '', op);
  const next = useMemo(() => {
    if (to?.kind !== 'variable' || from?.kind !== 'variable' || to.observation || project !== base) return null;
    const node = {...to, variableKind:'formula' as const, formula, value:undefined,
      role:to.role === 'input' ? 'intermediate' as const : to.role};
    const test = evaluateProject({...project, nodes:{...project.nodes, [target]:node}});
    const changed = Object.keys(current.values).filter(id => test.values[id] !== current.values[id]);
    const issue = test.errors[target] ?? Object.keys(test.errors).filter(id=>!current.errors[id]).map(id=>test.errors[id])[0]
      ?? (!test.dependencyEdges.some(e=>e.target === target && e.source === source) ? '结果需要引用所连接的源变量，请检查局部量是否同名' : null);
    return {node,test,changed,issue};
  }, [formula, to, from, project, target, source, base, current]);
  function apply() {
    if (!next || next.issue || readOnly || useProjectStore.getState().project !== base) return;
    runCommand('建立显式关联', draft=>updateNode(draft, target, next.node));
    useUiStore.getState().selectNodes([target]);
    close();
  }
  return <Modal open title="建立显式关联" onOk={apply} onCancel={close} okText="应用公式" cancelText="取消"
    okButtonProps={{disabled:!next || !!next.issue || readOnly}}>
    <div style={{display:'grid',gap:14,margin:'16px 0',overflowWrap:'anywhere'}}>
      <span>{from?.name} → {to?.name}　·　原值或公式 <code>{original}</code></span>
      <Segmented value={op} onChange={o=>{if(o==='custom') setCustom(formula);setOp(o as typeof op)}}
        options={[{label:'相加',value:'+'},{label:'相减',value:'-'},{label:'相乘',value:'*'},{label:'相除',value:'/'},{label:'替换',value:'='},{label:'自定义',value:'custom'}]}/>
      <Input.TextArea aria-label="待应用公式" autoSize={{minRows:2,maxRows:8}} maxLength={8192} value={formula}
        onChange={e=>{setOp('custom');setCustom(e.target.value)}} />
      {!next || next.issue ? <Alert type="error" message={next?.issue ?? '项目已变动，请重新连接'}/> :
        <div>结果　{formatNumber(current.values[target])} → {formatNumber(next.test.values[target])}
          <p>连同下游共 {next.changed.length} 个值变化</p>
          {next.changed.filter(id=>id!==target).slice(0,8).map(id=><div key={id}>{project.nodes[id]?.label}　
            {formatNumber(current.values[id])} → {formatNumber(next.test.values[id])}</div>)}
        </div>}
    </div>
  </Modal>;
}
