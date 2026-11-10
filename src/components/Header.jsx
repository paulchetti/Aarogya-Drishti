import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function Header() {
  const { language, toggleLanguage } = useLanguage();

  return (
    <header className="topbar">
      <a className="brand" href="#" aria-label="Aarogya Drishti home" onClick={(e) => e.preventDefault()}>
        <img
          src="/logo.png"
          alt="Aarogya Drishti Logo"
          style={{
            width: '52px',
            height: '52px',
            objectFit: 'contain',
            borderRadius: '50%',
            border: '2.5px solid #f97316',
            background: '#ffffff',
            padding: '2px',
            boxShadow: '0 2px 8px rgba(249, 115, 22, 0.3)'
          }}
        />
        <span className="brand-copy">
          <strong>AAROGYA <b>DRISHTI</b></strong>
          <small>{language === 'te' ? 'ముందస్తు సంరక్షణ. మెరుగైన రేపు.' : 'EARLY CARE. BETTER TOMORROWS.'}</small>
        </span>
      </a>

      <div className="topbar-actions" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {/* Language Switcher Pill */}
        <button
          type="button"
          onClick={toggleLanguage}
          style={{
            background: language === 'te' ? '#ffedd5' : '#ffffff',
            color: language === 'te' ? '#c2410c' : '#334155',
            border: `1.5px solid ${language === 'te' ? '#f97316' : '#cbd5e1'}`,
            borderRadius: '22px',
            padding: '7px 14px',
            fontSize: '0.82rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
            transition: 'all 0.15s ease',
          }}
          title="Switch language between English and Telugu (ఒకే టచ్‌తో తెలుగు మార్చండి)"
        >
          <span>🌐</span>
          <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
        </button>
      </div>
    </header>
  );
}
