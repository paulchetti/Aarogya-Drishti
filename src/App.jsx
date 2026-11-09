import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from './context/LanguageContext';
import Header from './components/Header';
import Footer from './components/Footer';
import AuthCard from './components/AuthCard';
import Toast from './components/Toast';
import DashboardLayout from './components/clinical/DashboardLayout';
import PHCDashboard from './components/Dashboard/PHCDashboard';
import SpecialistDashboard from './components/Dashboard/SpecialistDashboard';
import DistrictAdminDashboard from './components/Dashboard/DistrictAdminDashboard';
import SystemAdminDashboard from './components/Dashboard/SystemAdminDashboard';
import CitizenPortalLayout from './components/citizen/CitizenPortalLayout';
import ANMPortalLayout from './components/anm/ANMPortalLayout';

export default function App() {
  const [mode, setMode] = useState('login');
  const [user, setUser] = useState({
    name: 'Dr. Sandeep Kumar',
    fullName: 'Dr. Sandeep Kumar',
    email: 'dr.sandeep@phc.aarogyadrishti.in',
    role: 'doctor',
    avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80'
  });
  // Default directly to PHC Medical Officer Dashboard
  const [viewMode, setViewMode] = useState('phc_dashboard'); 
  // 'phc_dashboard' | 'specialist_dashboard' | 'district_admin_dashboard' | 'system_admin_dashboard' | 'anm_portal' | 'patient' | 'doctor'
  const [toast, setToast] = useState({ message: '', visible: false });
  const toastTimerRef = useRef(null);
  const { language, toggleLanguage, t } = useLanguage();

  useEffect(() => {
    let title = 'Aarogya Drishti | Village Clinic (PHC)';
    if (viewMode === 'specialist_dashboard') {
      title = 'Aarogya Drishti | Hospital Specialist (Cancer Care)';
    } else if (viewMode === 'district_admin_dashboard') {
      title = 'Aarogya Drishti | District Health Office';
    } else if (viewMode === 'system_admin_dashboard') {
      title = 'Aarogya Drishti | System Settings & Security';
    } else if (viewMode === 'anm_portal') {
      title = 'Aarogya Drishti | Village Health Worker (ANM)';
    } else if (viewMode === 'patient') {
      title = 'Aarogya Drishti | Patient & Citizen Care';
    }
    document.title = title;

    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = '/logo.png?v=' + Date.now();
  }, [viewMode]);

  // Direct role & teleconsultation routing from URL query params (e.g. invite links)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const roleParam = params.get('role');
      if (roleParam === 'specialist') {
        handleSwitchDashboard('specialist_dashboard');
      } else if (roleParam === 'patient') {
        handleSwitchDashboard('patient');
      } else if (roleParam === 'anm') {
        handleSwitchDashboard('anm_portal');
      } else if (roleParam === 'doctor' || roleParam === 'phc') {
        handleSwitchDashboard('phc_dashboard');
      }
    } catch (e) {
      console.warn('URL param parse error:', e);
    }
  }, []);

  const showToast = (message) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, visible: true });
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3200);
  };

  const handleSwitchDashboard = (targetMode) => {
    if (targetMode === 'specialist_dashboard') {
      setUser({
        name: 'Dr. Ananya Varma, MD',
        fullName: 'Dr. Ananya Varma, MD',
        email: 'dr.ananya@oncology.areahosp.gov.in',
        role: 'specialist',
        avatar: 'https://images.unsplash.com/photo-1594824813583-36603a110a11?auto=format&fit=crop&w=120&q=80',
      });
      setViewMode('specialist_dashboard');
      showToast('Opened Hospital Specialist Portal (Cancer Care)');
    } else if (targetMode === 'district_admin_dashboard') {
      setUser({
        name: 'Dr. K. Venkateswara Rao',
        fullName: 'Dr. K. Venkateswara Rao, MBBS, MD',
        email: 'dmho.paderu@hmfw.ap.gov.in',
        role: 'district_admin',
        avatar: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=120&q=80',
      });
      setViewMode('district_admin_dashboard');
      showToast('Opened District Health Office Portal');
    } else if (targetMode === 'system_admin_dashboard') {
      setUser({
        name: 'S. Ramakrishna',
        fullName: 'S. Ramakrishna, M.Tech',
        email: 'sysadmin.cloud@itda.ap.gov.in',
        role: 'system_admin',
        avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
      });
      setViewMode('system_admin_dashboard');
      showToast('Opened System Settings & Security Portal');
    } else if (targetMode === 'anm_portal') {
      setUser({
        name: 'ANM Lakshmi Devi',
        fullName: 'Lakshmi Devi, GNM',
        email: 'lakshmi.anm@paderu.hfw.gov.in',
        role: 'anm',
        avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=150&q=80',
      });
      setViewMode('anm_portal');
      showToast('Opened Health Worker (ANM) Portal');
    } else if (targetMode === 'patient') {
      setUser({
        name: 'Citizen Rahul',
        fullName: 'Citizen Rahul Sharma',
        email: 'rahul.citizen@aarogyadrishti.in',
        role: 'citizen',
        avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
      });
      setViewMode('patient');
      showToast('Opened Patient & Citizen Portal');
    } else {
      setUser({
        name: 'Dr. Sandeep Kumar',
        fullName: 'Dr. Sandeep Kumar',
        email: 'dr.sandeep@phc.aarogyadrishti.in',
        role: 'doctor',
        avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80',
      });
      setViewMode('phc_dashboard');
      showToast('Opened Village Clinic (PHC) Portal');
    }
  };

  const handleRegisterSubmit = (data) => {
    const citizenName = data.name || (data.identifier ? data.identifier.split('@')[0] : 'Citizen User');
    const newCitizen = {
      name: citizenName,
      fullName: citizenName,
      email: data.email || (data.identifier?.includes('@') ? data.identifier : 'citizen@aarogyadrishti.in'),
      phone: data.phone || (!data.identifier?.includes('@') && data.identifier ? data.identifier : '+91 98765 43210'),
      role: 'citizen',
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80'
    };
    setUser(newCitizen);
    setViewMode('patient');
    const action = data.isOtpMode ? 'Sign-in code' : 'Verification code';
    showToast(`${action} sent via ${data.verificationMethod === 'sms' ? 'SMS' : 'Email'}! Welcome ${newCitizen.name}.`);
  };

  const handleLoginSubmit = (data) => {
    const designation = data.designation;
    const authEmp = data.authenticatedEmployee;

    if (authEmp) {
      setUser({
        name: authEmp.name,
        fullName: authEmp.name,
        email: authEmp.email,
        role: authEmp.designation === 'phc_officer' ? 'doctor' : authEmp.designation,
        designation: authEmp.designation,
        facility: authEmp.facility,
        mandal: authEmp.mandal,
        regId: authEmp.regId,
        username: authEmp.username,
        avatar: authEmp.avatar,
      });

      if (designation === 'specialist') {
        setViewMode('specialist_dashboard');
        showToast(`Welcome Dr. ${authEmp.name} (Head of Oral Oncology & Tertiary Review)`);
      } else if (designation === 'district_admin') {
        setViewMode('district_admin_dashboard');
        showToast(`Welcome ${authEmp.name} (District Health Officer - DMHO)`);
      } else if (designation === 'system_admin') {
        setViewMode('system_admin_dashboard');
        showToast(`Welcome ${authEmp.name} (System Administrator)`);
      } else if (designation === 'anm') {
        setViewMode('anm_portal');
        showToast(`Welcome ${authEmp.name} (Village Health Worker - ANM)`);
      } else {
        setViewMode('phc_dashboard');
        showToast(`Welcome ${authEmp.name} (PHC Medical Officer - ${authEmp.facility || 'Clinical Operations'})`);
      }
      return;
    }

    if (designation === 'specialist') {
      handleSwitchDashboard('specialist_dashboard');
    } else if (designation === 'district_admin') {
      handleSwitchDashboard('district_admin_dashboard');
    } else if (designation === 'system_admin') {
      handleSwitchDashboard('system_admin_dashboard');
    } else if (designation === 'anm') {
      handleSwitchDashboard('anm_portal');
    } else if (designation === 'citizen' || data.role === 'citizen') {
      handleSwitchDashboard('patient');
    } else {
      handleSwitchDashboard('phc_dashboard');
    }
  };

  const handleLogout = () => {
    setUser(null);
    showToast('You have been logged out securely.');
  };

  const handleForgotPassword = () => {
    showToast('Password recovery link sent to your registered email or ABHA mobile.');
  };

  const handleSocialClick = (provider) => {
    showToast(`${provider} sign-in: Authenticating with ABHA Digital Locker...`);
    setUser({
      name: 'Dr. Sandeep Kumar',
      email: `dr.sandeep.${provider.toLowerCase()}@abdm.gov.in`,
      role: 'doctor',
      avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80'
    });
    setViewMode('phc_dashboard');
  };

  const handleHelpClick = () => {
    showToast('Aarogya Drishti 24x7 PHC Healthcare Helpline: 1800-11-4477');
  };

  // Reusable Floating Switcher component for all views
  const renderFloatingSwitcher = () => (
    <div
      style={{
        position: 'fixed',
        bottom: '18px',
        left: '20px',
        zIndex: 999,
        display: 'flex',
        alignItems: 'center',
        background: '#ffffff',
        padding: '6px 12px',
        borderRadius: '30px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
        border: '1.5px solid #0d9488',
        gap: '8px',
      }}
    >
      <button
        type="button"
        onClick={toggleLanguage}
        style={{
          background: language === 'te' ? '#ffedd5' : '#eff6ff',
          color: language === 'te' ? '#c2410c' : '#0052cc',
          border: `1.5px solid ${language === 'te' ? '#f97316' : '#93c5fd'}`,
          borderRadius: '16px',
          padding: '4px 10px',
          fontSize: '11px',
          fontWeight: 800,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          boxShadow: '0 2px 5px rgba(0,0,0,0.06)',
          transition: 'all 0.15s ease',
        }}
        title="Switch language between English and Telugu"
      >
        <span>🌐</span>
        <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
      </button>

      <span style={{ fontSize: '11px', fontWeight: 800, color: '#0d9488', textTransform: 'uppercase' }}>
        {language === 'te' ? 'పోర్టల్:' : 'Portal:'}
      </span>
      {[
        { key: 'phc_dashboard', label: language === 'te' ? '🏥 గ్రామ క్లినిక్ (PHC)' : '🏥 Village Clinic (PHC)' },
        { key: 'specialist_dashboard', label: language === 'te' ? '🔬 హాస్పిటల్ స్పెషలిస్ట్' : '🔬 Hospital Specialist' },
        { key: 'district_admin_dashboard', label: language === 'te' ? '🏛️ జిల్లా ఆఫీస్' : '🏛️ District Office' },
        { key: 'system_admin_dashboard', label: language === 'te' ? '🛡️ సిస్టమ్ సెట్టింగ్స్' : '🛡️ System Settings' },
        { key: 'anm_portal', label: language === 'te' ? '👩‍⚕️ ఆరోగ్య కార్యకర్త (ANM)' : '👩‍⚕️ Health Worker (ANM)' },
        { key: 'patient', label: language === 'te' ? '👤 రోగి / పౌరుడు' : '👤 Patient / Citizen' },
      ].map((tab) => (
        <button
          key={tab.key}
          onClick={() => handleSwitchDashboard(tab.key)}
          style={{
            background: viewMode === tab.key ? '#0d9488' : 'transparent',
            color: viewMode === tab.key ? '#ffffff' : '#334155',
            border: 'none',
            borderRadius: '16px',
            padding: '4px 10px',
            fontSize: '11px',
            fontWeight: 700,
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          {tab.label}
        </button>
      ))}
      <button
        onClick={handleLogout}
        title="Exit to Login Page"
        style={{
          background: '#fee2e2',
          color: '#dc2626',
          border: 'none',
          borderRadius: '16px',
          padding: '4px 8px',
          fontSize: '11px',
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        {language === 'te' ? '🚪 లాగిన్' : '🚪 Login'}
      </button>
    </div>
  );

  // If user is authenticated:
  if (user) {
    // 1. PRIMARY HEALTH CENTRE (PHC) DASHBOARD
    if (viewMode === 'phc_dashboard' || viewMode === 'oral_screening') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <PHCDashboard
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
          />
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    // 2. SPECIALIST DASHBOARD (ORAL ONCOLOGY)
    if (viewMode === 'specialist_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <SpecialistDashboard
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
          />
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    // 3. DISTRICT ADMINISTRATOR DASHBOARD (DMHO)
    if (viewMode === 'district_admin_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <DistrictAdminDashboard
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
          />
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    // 4. SYSTEM ADMINISTRATOR DASHBOARD (SECURITY & IT)
    if (viewMode === 'system_admin_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <SystemAdminDashboard
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
          />
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    // 5. ANM & VILLAGE HEALTH WORKER PORTAL
    if (viewMode === 'anm_portal') {
      return (
        <>
          {renderFloatingSwitcher()}
          <ANMPortalLayout
            user={user}
            onLogout={handleLogout}



          />
          <Toast message={toast.message} visible={toast.visible} />
        </>
      );
    }

    // 6. CITIZEN CARE PORTAL
    if (viewMode === 'patient') {
      return (
        <>
          {renderFloatingSwitcher()}
          <CitizenPortalLayout
            user={user}
            onLogout={handleLogout}


          />
          <Toast message={toast.message} visible={toast.visible} />
        </>
      );
    }

    // 7. CLINICAL TELECONSULTATION SUITE
    return (
      <>
        {renderFloatingSwitcher()}
        <DashboardLayout
          user={user}
          onLogout={handleLogout}
          onSwitchToCitizenPortal={() => handleSwitchDashboard('patient')}
        />
        <Toast message={toast.message} visible={toast.visible} />
      </>
    );
  }

  // Otherwise show login/register authentication page
  return (
    <main className="page-shell">
      <Header
        onOpenDashboard={handleSwitchDashboard}
      />

      <AuthCard
        mode={mode}
        onSwitchMode={setMode}
        onRegisterSubmit={handleRegisterSubmit}
        onLoginSubmit={handleLoginSubmit}
        onForgotPassword={handleForgotPassword}
        onSocialClick={handleSocialClick}
      />

      <Footer onHelpClick={handleHelpClick} />

      <Toast message={toast.message} visible={toast.visible} />
    </main>
  );
}
