import { Handle, Position, type NodeProps } from '@xyflow/react';
import { parseFormula } from '@/core/formula/parser';
import { useUiStore } from '@/stores/uiStore';
import styles from './nodeStyles.module.css';

function operation(text: string) {
  try {
    let e = parseFormula(text);
    while (e.type === 'let') e = e.body;
    if (e.type === 'binary') return e.op === '*' ? '×' : e.op === '/' ? '÷' : e.op;
    if (e.type === 'call') return e.callee;
    if (e.type === 'ternary') return 'if';
    if (e.type === 'unary') return e.op;
    return '=';
  } catch { return '?'; }
}

/** Pure graph projection. Never attached to the saved model or selection. */
export default function OperationNode({data}:NodeProps) {
  const {text, target} = data as {text:string; target:string};
  return <button type="button" className={styles.operation} title={text}
    aria-label={'查看运算 ' + text} onClick={()=>useUiStore.getState().selectNodes([target])}>
    <Handle type="target" position={Position.Left} id="dep-in" isConnectable={false}/>
    <span>{operation(text)}</span>
    <Handle type="source" position={Position.Right} id="dep-out" isConnectable={false}/>
  </button>;
}
