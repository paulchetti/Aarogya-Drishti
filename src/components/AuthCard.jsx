import React from 'react';
import RegisterForm from './RegisterForm';
import LoginForm from './LoginForm';
import WelcomePanel from './WelcomePanel';
import { useLanguage } from '../context/LanguageContext';

export default function AuthCard({
  mode,
  onSwitchMode,
  onRegisterSubmit,
  onLoginSubmit,
  onForgotPassword,
  onSocialClick,
  initialDesignation = '',
  teleconsultNotice = '',
}) {
  const isLogin = mode === 'login';
  const { language, toggleLanguage } = useLanguage();

  return (
    <section className={`auth-card ${isLogin ? 'login-mode' : ''}`} id="authCard">
      {isLogin && (
        <button type="button" className="login-language-toggle" onClick={toggleLanguage}>
          {language === 'te' ? 'తెలుగు | English' : 'English | తెలుగు'}
        </button>
      )}
      <div className="form-side">
        {isLogin ? (
          <LoginForm
            onSwitchMode={onSwitchMode}
            onSubmit={onLoginSubmit}
            onForgotPassword={onForgotPassword}
            onSocialClick={onSocialClick}
            initialDesignation={initialDesignation}
            teleconsultNotice={teleconsultNotice}
          />
        ) : (
          <RegisterForm
            onSwitchMode={onSwitchMode}
            onSubmit={onRegisterSubmit}
            onSocialClick={onSocialClick}
            teleconsultNotice={teleconsultNotice}
          />
        )}
      </div>

      <WelcomePanel onSwitchMode={onSwitchMode} />
    </section>
  );
}

