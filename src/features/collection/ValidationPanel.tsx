import { useEffect, useState } from 'react';
import { Alert, Button, Space, Table, Tag } from 'antd';
import type { CollectionNode, Project } from '@/core/model/types';
import type { ColumnarTable } from '@/core/logs/parse';
import {
  validationChunks,
  type BatchValidation,
  type FieldValidation,
  type ValidationRequest,
  type ValidationResponse,
} from '@/core/eval/batchValidation';

interface Props {
  project: Project;
  node: CollectionNode;
  table: ColumnarTable;
}

export default function ValidationPanel({ project, node, table }: Props) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<BatchValidation>();
  const [error, setError] = useState<string>();
  const total = table.rowCount;
  useEffect(() => {
    if (!running) return;
    let worker: Worker | undefined;
    function stop(reason: string) {
      setError(reason);
      setRunning(false);
    }
    try {
      worker = new Worker(new URL('../../workers/batch.worker.ts', import.meta.url), {
        type: 'module',
      });
      const chunk = validationChunks(node, table);
      const send = (start: number) => {
        // One outstanding window keeps peak memory bounded. The last window
        // may share source buffers, so the worker never detaches the preview.
        worker!.postMessage({ table: chunk(start) } satisfies ValidationRequest);
      };
      worker.onerror = () => stop('后台验证失败，请重试');
      worker.onmessage = ({ data }: MessageEvent<ValidationResponse>) => {
        if ('error' in data) {
          stop(data.error);
          return;
        }
        setReport(data.report);
        if (data.report.rows === total) setRunning(false);
        else {
          try { send(data.report.rows); }
          catch (err) { stop(String(err)); }
        }
      };
      worker.postMessage({ project, nodeId: node.id } satisfies ValidationRequest);
      send(0);
    } catch (err) { stop(String(err)); }
    return () => worker?.terminate();
  }, [project, node, table, running, total]);

  const completed = report && report.rows === total && !error ? report : undefined;
  const blocked = completed?.fields.filter(field => field.blocked).length ?? 0;
  return (
    <section style={{ marginTop: 14 }}>
      <Space wrap>
        <Button size="small" type="primary" disabled={!total || !node.fields.length}
          onClick={() => {
            setReport(undefined);
            setError(undefined);
            setRunning(!running);
          }}>
          {running ? '取消验证' : '全量验证'}
        </Button>
        {completed ? (
          <Tag color={blocked || completed.errorRows ? 'warning' : 'success'}>
            已验 {total} 行 · {completed.errorRows} 行有异常 · {blocked} 列无法求值
          </Tag>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {running ? `验证进度 ${report?.rows ?? 0} / ${total} 行` : `共 ${total} 行，预览仅检查前 50 行`}
          </span>
        )}
      </Space>
      {error && <Alert type="error" message={error}/>}
      {completed && (
        <div style={{ marginTop: 8 }}>
          <Table<FieldValidation> size="small" rowKey="id" pagination={false}
            scroll={{ x: 690, y: 220 }}
            dataSource={completed.fields} columns={[
              { title: '字段', width: 130, render: (_, __, i) => node.fields[i]?.name },
              { title: '有效', width: 90, dataIndex: 'valid' },
              { title: '空值', width: 74, dataIndex: 'empty' },
              { title: '坏值', width: 74, dataIndex: 'bad' },
              { title: '求值失败', width: 90, dataIndex: 'failures' },
              {
                title: '首个异常（数据行，不含表头）',
                render: (_, field) => field.blocked ?? (field.first
                  ? `第 ${field.first.row} 行 · ${field.first.reason}` : '—'),
              },
            ]}/>
        </div>
      )}
    </section>
  );
}
