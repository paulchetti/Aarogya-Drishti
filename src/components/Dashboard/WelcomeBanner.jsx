import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

export default function WelcomeBanner({
  doctorName = 'Dr. Sandeep Kumar',
  roleSubtitle = 'PHC Dashboard',
  regId = '',
  facility = '',
  mandal = '',
  photoUrl = 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=640&q=85',
}) {
  const { language } = useLanguage();

  return (
    <div className="welcome-card">
      <div className="welcome-text">
        <h2>{language === 'te' ? 'నమస్కారం, స్వాగతం,' : 'Welcome Back,'}</h2>
        <h1>{doctorName}</h1>
        <p>{language === 'te' && roleSubtitle === 'PHC Dashboard' ? 'ప్రాథమిక ఆరోగ్య కేంద్రం (PHC) డాష్‌బోర్డ్' : roleSubtitle}</p>
        {(regId || facility || mandal) && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              marginTop: '10px',
            }}
          >
            {regId && (
              <span
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  backdropFilter: 'blur(4px)',
                  padding: '3px 10px',
                  borderRadius: '14px',
                  fontSize: '11px',
                  fontWeight: 700,
                  border: '1px solid rgba(255,255,255,0.35)',
                }}
              >
                🪪 Reg: {regId}
              </span>
            )}
            {facility && (
              <span
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  backdropFilter: 'blur(4px)',
                  padding: '3px 10px',
                  borderRadius: '14px',
                  fontSize: '11px',
                  fontWeight: 700,
                  border: '1px solid rgba(255,255,255,0.35)',
                }}
              >
                🏥 {facility}
              </span>
            )}
            {mandal && (
              <span
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  backdropFilter: 'blur(4px)',
                  padding: '3px 10px',
                  borderRadius: '14px',
                  fontSize: '11px',
                  fontWeight: 700,
                  border: '1px solid rgba(255,255,255,0.35)',
                }}
              >
                📍 {mandal} Mandal
              </span>
            )}
          </div>
        )}
      </div>

      {/* Hero photo */}
      <div className="welcome-photo-bg">
        <img
          src={photoUrl}
          alt="Dashboard Role Banner"
          onError={(e) => {
            e.target.onerror = null;
            e.target.src = "https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=640&q=85";
          }}
        />
      </div>
    </div>
  );
}
