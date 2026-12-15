import { memo, useState } from 'react';
import { updateNode } from '@/core/model/commands';
import { useProjectStore } from '@/stores/projectStore';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import styles from './nodeStyles.module.css';

export interface VariableNodeData extends Record<string, unknown> {
  label: string;
  name: string;
  unit?: string;
  valueText: string;
  error?: string;
  selected?: boolean;
  observation?: boolean;
  formula?: string;
  delta?: string;
  source?: boolean;
  compact?: boolean;
  output?: boolean;
  inputValue?: number;
  category?: string;
  badge?: string;
}

function EditableNumber({id, value, label}: {id: string; value: number; label: string}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input
    className={styles.input + ' nodrag nopan nowheel'}
    type="number" step="any" aria-label={label} value={draft ?? String(value)}
    onFocus={event => event.currentTarget.select()}
    onChange={event => setDraft(event.currentTarget.value)}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Enter') event.currentTarget.blur();
      if (event.key === 'Escape') {
        event.currentTarget.value = String(value);
        event.currentTarget.blur();
      }
    }}
    onBlur={event => {
      const next = event.currentTarget.valueAsNumber;
      setDraft(null);
      if (!Number.isFinite(next) || next === value) return;
      useProjectStore.getState().runCommand('修改输入值', project => {
        const v = project.nodes[id];
        if (v?.kind === 'variable' && v.variableKind === 'constant' && !v.observation) updateNode(project,id,{value:next});
      });
    }}
  />;
}

function VariableNodeView({ id, data }: NodeProps) {
  const variable = data as VariableNodeData;
  const hasError = Boolean(variable.error);

  return (
    <div
      className={`${styles.node} ${variable.compact ? styles.compact : ''} ${variable.observation ? styles.observation : variable.source ? styles.sourceNode : variable.output ? styles.outputNode : ''} ${
        variable.selected ? styles.selected : ''
      } ${hasError ? styles.errorNode : ''} ${variable.delta ? styles.changed : ''}`}
    >
      <Handle
        id="h-in"
        type="target"
        position={Position.Top}
        className={styles.handle}
      />
      <Handle
        id="dep-in"
        type="target"
        position={Position.Left}
        className={`${styles.handle} ${styles.handleDependency}`}
      />
      <Handle
        id="influence-in"
        type="target"
        position={Position.Left}
        style={{ top: '70%' }}
        className={`${styles.handle} ${styles.handleInfluence}`}
      />

      <div className={styles.header}>
        <span className={styles.dot} />
        <span className={styles.title} title={variable.label}>
          {variable.label}
        </span>
        {variable.category && <span className={styles.symbol}>{variable.category}</span>}
      </div>

      {hasError ? (
        <div className={styles.valueError} title={variable.error}>
          {variable.error}
        </div>
      ) : variable.inputValue !== undefined ? (
        <EditableNumber id={id} label={variable.label} value={variable.inputValue}/>
      ) : (
        <div className={styles.value}>{variable.valueText}</div>
      )}

      {(variable.delta || variable.formula || variable.unit || variable.badge) && <div className={styles.meta}>
        {variable.delta ? <span className={styles.delta}>{variable.delta}</span> :
          variable.formula ? <span className={styles.formula} title={variable.formula}>{variable.formula}</span> :
          variable.badge ? <span className={styles.badge}>{variable.badge}</span> : null}
        {variable.unit && <span className={styles.unit}>{variable.unit}</span>}
      </div>}

      <Handle
        id="dep-out"
        type="source"
        position={Position.Right}
        className={`${styles.handle} ${styles.handleDependency}`}
      />
      <Handle
        id="h-out"
        type="source"
        position={Position.Bottom}
        className={styles.handle}
      />
      <Handle
        id="influence-out"
        type="source"
        position={Position.Right}
        style={{ top: '70%' }}
        className={`${styles.handle} ${styles.handleInfluence}`}
      />
    </div>
  );
}

export default memo(VariableNodeView);
