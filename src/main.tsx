import React, { Suspense, lazy, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { showExampleOnEntry } from './app/entry';
import './styles/global.css';

const Workspace = lazy(() => import('./app/WorkspaceRoot'));
const Example = lazy(() => import('./features/example/SiegeExample'));

function Root() {
  const [example, setExample] = useState(() => showExampleOnEntry(location.search));
  return <Suspense fallback={<p style={{padding:24}}>正在加载 iseemath…</p>}>
    {example ? <Example onEnter={() => {
      const url = new URL(location.href);
      url.searchParams.delete('demo');
      history.replaceState(history.state, '', url);
      setExample(false);
    }} /> : <Workspace />}
  </Suspense>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><Root /></React.StrictMode>,
);
