import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './styles/global.css';

const Workspace = lazy(() => import('./app/WorkspaceRoot'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={<p style={{ padding: 24 }}>正在加载 iseemath…</p>}>
      <Workspace />
    </Suspense>
  </React.StrictMode>,
);
