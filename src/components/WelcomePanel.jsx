import React from 'react';
import '../styles/araku.css';
import { useLanguage } from '../context/LanguageContext';

export default function WelcomePanel({ onSwitchMode }) {
  const { t, language } = useLanguage();

  return (
    <aside className="welcome-side" id="welcomeSide">
      <div className="araku-landscape" role="img" aria-label={language==='te'
        ? 'అరకు లోయ కొండలు, కాఫీ తోటలు, గ్రామం, ధింసా నృత్యం'
        : 'Illustration of Araku Valley hills, coffee plants, a village and Dhimsa dancers'} />

      {/* Visible in register mode */}
      <div className="panel-content register-prompt">
        <span className="panel-kicker">
          {language === 'te' ? 'మీ ఆరోగ్యం, మా దృష్టి' : 'YOUR HEALTH, IN FOCUS'}
        </span>
        <h2>
          {language === 'te' ? (
            <>
              తిరిగి <br />
              స్వాగతం!
            </>
          ) : (
            <>
              Welcome <br />
              back!
            </>
          )}
        </h2>
        <p>
          {t('stayConnected', 'Sign in and stay connected to your care journey.')}
        </p>
        <button
          className="outline-btn"
          type="button"
          onClick={() => onSwitchMode('login')}
        >
          {t('employeeLogin', 'Employee login')}
        </button>
      </div>

      {/* Visible in login mode */}
      <div className="panel-content login-prompt">
        <span className="panel-kicker">
          {t('healthierTomorrow', 'A HEALTHIER TOMORROW STARTS HERE')}
        </span>
        <h2>
          {language === 'te' ? (
            <>
              నమస్కారం,<br />
              హలో!
            </>
          ) : (
            <>
              Hello, <br />
              there!
            </>
          )}
        </h2>
        <p>
          {t('newToAarogya', 'New to Aarogya Drishti? Create an account to get started.')}
        </p>
        <button
          className="outline-btn"
          type="button"
          onClick={() => onSwitchMode('register')}
        >
          {t('citizenLogin', 'Citizen login')}
        </button>
      </div>

      <div className="valley-caption">{language==='te' ? 'అరకు లోయ · అల్లూరి సీతారామరాజు జిల్లా' : 'Araku Valley · Alluri Sitharama Raju District'}</div>
    </aside>
  );
}
