import { useEffect, useState } from 'react';
import { Spin, message } from 'antd';
import { exampleOnEntry } from './entry';
import { openTemplate } from '@/features/project/openTemplate';
import WorkspaceShell from './WorkspaceShell';
import { initPersistence } from '@/platform/storage/autosave';
import { scanDatasetsOnStartup } from '@/features/logs/startupScan';
import { initBlobRefSync } from '@/features/logs/blobRefSync';

export default function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    void initPersistence()
      .then(async () => {
        if (!mounted) return;
        const url = new URL(location.href);
        const template = exampleOnEntry(url.search);
        if (template) {
          try {
            await openTemplate(template);
            url.searchParams.delete('demo');
            history.replaceState(history.state, '', url);
          } catch (error) {
            message.error(error instanceof Error ? error.message : '示例打开失败');
          }
        }
        if (mounted) setReady(true);
        // Blob reconciliation + runtime seeding are background work; the
        // workspace should not wait on them.
        initBlobRefSync();
        void scanDatasetsOnStartup().catch(() => undefined);
      })
      .catch(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (!ready) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-app)',
          color: 'var(--text-secondary)',
          gap: 12,
        }}
      >
        <Spin size="large" />
        <div style={{ fontSize: 12 }}>正在加载本地项目…</div>
      </div>
    );
  }

  return <WorkspaceShell />;
}
