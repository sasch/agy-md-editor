import React from 'react';
import ReactDOM from 'react-dom/client';
import '@excalidraw/excalidraw/index.css';
import App from './App';
import { ErrorBoundary } from './components/Common/ErrorBoundary';
import './index.css';
import './styles/print.css';

// Load Excalidraw core fonts locally from the bundled offline asset path
(window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH =
  '/excalidraw-assets/';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
