import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function Footer({ onHelpClick, demoMode = false, onToggleDemoMode }) {
  const { language } = useLanguage();

  return (
    <footer className="page-footer">
      <span>© 2026 Aarogya Drishti</span>
      <span>
        <i></i> {language === 'te' ? 'మీ సమాచారం భద్రంగా రక్షించబడింది' : 'Your information is protected'}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {(import.meta.env.DEV || import.meta.env.VITE_SYNTHETIC_TRIAL === '1') && onToggleDemoMode && (
          <button
            type="button"
            onClick={onToggleDemoMode}
            style={{
              background: demoMode ? '#fef3c7' : 'rgba(255,255,255,0.6)',
              color: demoMode ? '#92400e' : '#64748b',
              border: `1px solid ${demoMode ? '#f59e0b' : '#cbd5e1'}`,
              borderRadius: '14px',
              padding: '3px 10px',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
            title="Toggle Demo Portal Switcher (disabled by default to enforce login)"
          >
            {demoMode ? '🎭 Demo Mode: ON' : '🔒 Demo Mode: OFF'}
          </button>
        )}
        <button type="button" onClick={onHelpClick}>
          {language === 'te' ? 'సహాయం కావాలా?' : 'Need help?'}
        </button>
      </div>
    </footer>
  );
}
