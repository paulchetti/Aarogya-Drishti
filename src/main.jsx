import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { LanguageProvider } from './context/LanguageContext';
import ErrorBoundary from './components/common/ErrorBoundary';
import './styles/mobile.css';

if (import.meta.env.MODE === 'offline' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/oral-sw.js').catch(() => {
    console.warn('Offline app shell was not installed. Keep this tab open.');
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

