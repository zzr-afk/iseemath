import { useRef, useState } from 'react';
import { Input, Modal, Button, Dropdown, Tag, Tooltip, message, type MenuProps } from 'antd';
import { FolderOpenOutlined, SaveOutlined } from '@ant-design/icons';
import {
  createNewProject,
  exportCurrentDraft,
  exportCurrentProject,
  importProjectFromText,
  listProjects,
  openProject,
  reloadCurrentFromStorage,
} from '@/platform/storage/autosave';
import { createAttackExample } from '@/core/model/attackExample';
import { useProjectStore } from '@/stores/projectStore';
import { useUiStore } from '@/stores/uiStore';
import { usePersistenceStore } from '@/stores/persistenceStore';

const STATUS_TEXT: Record<string, { text: string; color?: string }> = {
  loading: { text: '加载中', color: 'default' },
  saved: { text: '已保存', color: 'success' },
  saving: { text: '保存中', color: 'processing' },
  readonly: { text: '只读', color: 'warning' },
  conflict: { text: '保存冲突', color: 'error' },
  error: { text: '保存失败', color: 'error' },
  unavailable: { text: '未持久化', color: 'default' },
};

export default function ProjectMenu() {
  const status = usePersistenceStore((state) => state.status);
  const statusMessage = usePersistenceStore((state) => state.message);
  const draftAvailable = usePersistenceStore((state) => state.draftAvailable);
  const [projects, setProjects] = useState<{ id: string; name: string; updatedAt: number }[]>([]);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<'open' | 'rename' | null>(null);
  const [name, setName] = useState('');
  const project = useProjectStore(state => state.project);
  const readOnly = useProjectStore(state => state.readOnly);
  const filtered = projects.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()) ||
    item.id.includes(search.trim()));

  async function openPicker() {
    try {
      setProjects(await listProjects());
      setSearch('');
      setDialog('open');
    } catch (err) { message.error(String(err)); }
  }

  async function handleFile(file: File) {
    try {
      const text = await file.text();
      await importProjectFromText(text);
      message.success('项目已导入为新的本地项目');
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    }
  }

  const items: MenuProps['items'] = [
    {
      key: 'new',
      label: '新建项目',
      onClick: () => {
        void createNewProject()
          .then(() => message.success('已新建项目'))
          .catch((error) => message.error(error instanceof Error ? error.message : String(error)));
      },
    },
    {
      key: 'attack-example',
      label: '从普攻伤害示例新建',
      onClick: async () => {
        try {
          await importProjectFromText(JSON.stringify(createAttackExample(window.innerWidth <= 640)));
          useUiStore.getState().setActiveTab('canvas');
        } catch (err) { message.error(String(err)); }
      },
    },
    {
      key: 'tempo-example',
      label: '即时制对局节奏 · 模拟观测',
      onClick: async () => {
        try {
          const { createTempoExample } = await import('@/core/research/tempoExample');
          await importProjectFromText(JSON.stringify(createTempoExample()));
          useUiStore.getState().setEdgeFilter('all');
          useUiStore.getState().setActiveTab('canvas');
        } catch (err) { message.error(String(err)); }
      },
    },
    {
      key: 'date-template',
      label: '晨昏之战 · 回合制战棋',
      disabled: status === 'loading' || status === 'conflict',
      onClick: async () => {
        try {
          const template = await import('../../../projects/date_晨昏之战_v6.numlab.json?raw');
          await importProjectFromText(template.default);
          useUiStore.getState().setActiveTab("canvas");
          message.success('已新建晨昏之战模型，按回合和行动点推演');
        } catch (error) {
          message.error(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      key: 'view-example',
      label: <a href="?demo=siege" target="_blank" rel="noopener noreferrer">查看推塔分析案例 ↗</a>,
    },
    {
      key: 'siege',
      label: '推塔决策 · 参数扫描示例',
      onClick: async () => {
        try {
          const template = await import('../../../projects/siege.numlab.json?raw');
          await importProjectFromText(template.default);
          useUiStore.getState().setActiveTab('compare');
        } catch (err) { message.error(String(err)); }
      },
    },
    { key: 'open', label: '打开项目…', onClick: openPicker },
    {
      key: 'rename', label: '重命名当前项目…', disabled: readOnly,
      onClick: () => { setName(project.name); setDialog('rename'); },
    },
    { type: 'divider' },
    {key: 'review', label: '比较项目或审查 AI 提案…', onClick: () => useUiStore.getState().setActiveTab('review')},
    {
      key: 'import',
      label: '导入为独立项目…',
      onClick: () => fileInput.current?.click(),
    },
    {
      key: 'export',
      label: '导出项目 JSON',
      onClick: () => {
        void exportCurrentProject()
          .then(() => message.success('已导出'))
          .catch((error) => message.error(error instanceof Error ? error.message : String(error)));
      },
    },
    ...(draftAvailable || status === 'conflict'
      ? [
          { type: 'divider' as const },
          {
            key: 'draft-export',
            label: '导出本地草稿',
            onClick: () => exportCurrentDraft(),
          },
          {
            key: 'draft-discard',
            label: '放弃本地改动并重新加载',
            danger: true,
            onClick: () => {
              void reloadCurrentFromStorage().catch((error) =>
                message.error(error instanceof Error ? error.message : String(error)),
              );
            },
          },
        ]
      : []),
  ];

  const statusInfo = STATUS_TEXT[status] ?? STATUS_TEXT.loading!;

  return (
    <>
      <Modal open={dialog === 'open'} title="全部本地项目" footer={null} onCancel={() => setDialog(null)}>
        <Input allowClear placeholder="输入名称或项目编号" value={search} onChange={e => setSearch(e.target.value)} />
        <div style={{ maxHeight: '56vh', overflow: 'auto', marginTop: 12 }}>
          {filtered.length === 0 && <p>没有匹配的项目</p>}
          {filtered.map(item => <Button key={item.id} block type="text"
            style={{height: 'auto', padding: '8px 4px', justifyContent: 'start', textAlign: 'left'}}
            onClick={async () => {
              try { await openProject(item.id); setDialog(null); }
              catch (err) { message.error(String(err)); }
            }}>
            <span style={{overflow: 'hidden', textOverflow: 'ellipsis'}}>
              {item.id === project.id ? '当前 · ' : ''}{item.name}<br/>
              <small>{new Date(item.updatedAt).toLocaleString('zh-CN')}　#{item.id.slice(0,8)}</small>
            </span>
          </Button>)}
        </div>
      </Modal>
      <Modal open={dialog === 'rename'} title="重命名当前项目" onCancel={() => setDialog(null)}
        okButtonProps={{disabled: !name.trim() || readOnly}}
        onOk={() => {
          if (name.trim() && !readOnly) useProjectStore.getState().runCommand('重命名项目', draft => {
            draft.name = name.trim(); draft.updatedAt = Date.now();
          });
          setDialog(null);
        }}>
        <Input maxLength={128} value={name} onChange={e => setName(e.target.value)} />
      </Modal>
      <Dropdown menu={{ items }} trigger={['click']}>
        <Button size="small" type="text" icon={<FolderOpenOutlined />}>
          项目
        </Button>
      </Dropdown>
      <Tooltip title={statusMessage ?? statusInfo.text}>
        <Tag bordered={false} color={statusInfo.color} style={{ marginInlineEnd: 0 }}>
          {status === 'saved' ? <SaveOutlined style={{ marginRight: 4 }} /> : null}
          {statusInfo.text}
        </Tag>
      </Tooltip>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleFile(file);
        }}
      />
    </>
  );
}
