import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import CameraCheck from './CameraCheck';
import ScanCheck from './ScanCheck';
import ModelAudit from './ModelAudit';
import './index.css';
import { LanguageProvider } from './context/LanguageContext';
import ErrorBoundary from './components/common/ErrorBoundary';
import './styles/mobile.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/oral-sw.js', { updateViaCache: 'none' }).catch(() => {
    console.warn('Offline app shell was not installed. Keep this tab open.');
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {import.meta.env.VITE_SYNTHETIC_TRIAL === '1' && (
      <div role="status" style={{position:'sticky', top:0, zIndex:10000, background:'#fff1bd', color:'#492800', textAlign:'center', padding:6}}>
        Private trial · Use fictional records and sample photos only. Never enter Aadhaar or patient data.
        {' '}<a href="/scan-check">Scan rehearsal</a> · <a href="/model-audit">Model audit</a> · <a href="/camera-check">Camera check</a>
      </div>
    )}
    <ErrorBoundary>
      <LanguageProvider>
        {import.meta.env.VITE_SYNTHETIC_TRIAL === '1' && location.pathname === '/scan-check' ? <ScanCheck/> :
        import.meta.env.VITE_SYNTHETIC_TRIAL === '1' && location.pathname === '/camera-check'
          ? <CameraCheck /> : import.meta.env.VITE_SYNTHETIC_TRIAL === '1' && location.pathname === '/model-audit'
          ? <ModelAudit /> : <App />}
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

