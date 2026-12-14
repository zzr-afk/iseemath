import { ConfigProvider, theme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { HashRouter } from 'react-router-dom';
import App from './App';

export default function WorkspaceRoot() {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#58c4ff',
          colorBgBase: '#080c11',
          colorBgContainer: '#111a24',
          colorBgElevated: '#16222f',
          colorBorder: '#21303f',
          colorBorderSecondary: '#1e2c3a',
          borderRadius: 8,
          fontSize: 13,
        },
      }}
    >
      <HashRouter>
        <App />
      </HashRouter>
    </ConfigProvider>
  );
}
