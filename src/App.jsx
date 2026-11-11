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
import DiagnosticCentreDashboard from './components/diagnostic/DiagnosticCentreDashboard';
import SystemAdminDashboard from './components/Dashboard/SystemAdminDashboard';
import DiagnosticCentreDashboard from './components/Dashboard/DiagnosticCentreDashboard';
import CitizenPortalLayout from './components/citizen/CitizenPortalLayout';
import ANMPortalLayout from './components/anm/ANMPortalLayout';
import IncomingCallNotifier from './components/clinical/IncomingCallNotifier';
import TeleconsultationSuite from './components/clinical/TeleconsultationSuite';
import OfflineSyncStatus from './components/common/OfflineSyncStatus';
import {
  restoreActiveSession,
  verifySessionWithServer,
  createDemoServerSession,
  getStoredSession,
  saveSession,
  clearSession,
  getDemoMode,
  setDemoMode as persistDemoMode,
  designationToViewMode,
} from './services/sessionService';
import { changeEmployeePasswordAsync } from './services/employeeAuthService';
import { syncPatientsFromServer } from './services/referralRoutingService';

export default function App() {
  const [initialSession] = useState(() => restoreActiveSession());
  const [mode, setMode] = useState('login');
  const [demoMode, setDemoModeState] = useState(() => getDemoMode());
  const [user, setUser] = useState(() => initialSession?.user || null);
  const [authStatus, setAuthStatus] = useState(() => {
    const storedSession = getStoredSession();
    return storedSession?.userType === 'demo' && getDemoMode()
      ? 'demo'
      : storedSession
        ? 'checking'
        : 'anonymous';
  });
  const [viewMode, setViewMode] = useState(() => initialSession?.viewMode || 'phc_dashboard');

  const [pendingDesignation, setPendingDesignation] = useState('');
  const [teleconsultNotice, setTeleconsultNotice] = useState('');
  const [toast, setToast] = useState({ message: '', visible: false });
  const toastTimerRef = useRef(null);

  // Self-service Change Password modal state for authenticated employees
  const [isChangePwdOpen, setIsChangePwdOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwdError, setPwdError] = useState('');
  const [activeCallSession, setActiveCallSession] = useState(null);

  const { language, toggleLanguage } = useLanguage();

  useEffect(() => {
    const onAcceptCall = (e) => {
      if (e?.detail?.call) {
        setActiveCallSession(e.detail);
      }
    };
    window.addEventListener('aarogya_accept_call_session', onAcceptCall);
    return () => window.removeEventListener('aarogya_accept_call_session', onAcceptCall);
  }, []);

  // Enforce strict server-verified session backing & hydrate live patient DB on mount
  useEffect(() => {
    if (user && !getStoredSession()) {
      setUser(null);
      setAuthStatus('anonymous');
      setViewMode('phc_dashboard');
      return;
    }
    if (user && getStoredSession()) {
      const session = getStoredSession();
      if (session?.userType === 'demo' && demoMode) {
        setAuthStatus('demo');
        return;
      }
      setAuthStatus('checking');
      verifySessionWithServer()
        .then((res) => {
          if (!res.valid) {
            setUser(null);
            setAuthStatus('anonymous');
            setViewMode('phc_dashboard');
          } else {
            setAuthStatus(res.userType === 'demo' ? 'demo' : 'verified');
            if (res.user) {
              setUser(res.user);
              if (res.viewMode) setViewMode(res.viewMode);
            }
            if (res.userType !== 'demo') {
              syncPatientsFromServer().catch((error) => {
                console.error('Unable to synchronize patient records:', error);
              });
            }
          }
        })
        .catch((error) => {
          console.error('Session verification failed:', error);
          clearSession(false);
          setUser(null);
          setAuthStatus('anonymous');
        });
    }
  }, []);

  useEffect(() => {
    const handleVerificationLost = () => {
      clearSession(false);
      setUser(null);
      setAuthStatus('anonymous');
      setViewMode('phc_dashboard');
      setMode('login');
      showToast('Your session could not be verified. Please sign in again before making changes.');
    };
    const handleWriteBlocked = () => {
      showToast('Clinical changes are disabled until your session is verified.');
    };
    window.addEventListener('aarogya_auth_verification_lost', handleVerificationLost);
    window.addEventListener('aarogya_clinical_write_blocked', handleWriteBlocked);
    return () => {
      window.removeEventListener('aarogya_auth_verification_lost', handleVerificationLost);
      window.removeEventListener('aarogya_clinical_write_blocked', handleWriteBlocked);
    };
  }, []);

  useEffect(() => {
    let title = 'Aarogya Drishti | Secure Healthcare Portal Login';
    if (user) {
      if (viewMode === 'specialist_dashboard') {
        title = 'Aarogya Drishti | Hospital Specialist (Cancer Care)';
      } else if (viewMode === 'district_admin_dashboard') {
        title = 'Aarogya Drishti | District Health Office';
      } else if (viewMode === 'system_admin_dashboard') {
        title = 'Aarogya Drishti | System Settings & Security';
      } else if (viewMode === 'diagnostic_centre_dashboard') {
        title = 'Aarogya Drishti | Diagnostic Centre';
      } else if (viewMode === 'anm_portal') {
        title = 'Aarogya Drishti | Village Health Worker (ANM)';
      } else if (viewMode === 'diagnostic_centre_dashboard') {
        title = 'Aarogya Drishti | Diagnostic Centre';
      } else if (viewMode === 'patient') {
        title = 'Aarogya Drishti | Patient & Citizen Care';
      } else {
        title = 'Aarogya Drishti | Village Clinic (PHC)';
      }
    }
    document.title = title;

    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = '/logo.png?v=' + Date.now();
  }, [viewMode, user]);

  // Handle shared teleconsultation invite links without bypassing real authentication
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const roleParam = params.get('role');
      const roomParam = params.get('room');
      if (roleParam || roomParam) {
        const mappedDesignation =
          roleParam === 'specialist'
            ? 'specialist'
            : roleParam === 'anm'
            ? 'anm'
            : roleParam === 'doctor' || roleParam === 'phc'
            ? 'phc_officer'
            : '';

        if (!user) {
          if (roleParam === 'patient') {
            setMode('register');
            setTeleconsultNotice(`Verify your Gmail OTP to join consultation${roomParam ? ` (Room: ${roomParam})` : ''}.`);
          } else {
            setMode('login');
            if (mappedDesignation) setPendingDesignation(mappedDesignation);
            setTeleconsultNotice(
              `Please sign in with your departmental credentials to join teleconsultation${roomParam ? ` (Room: ${roomParam})` : ''}.`
            );
          }
        } else if (demoMode && roleParam) {
          if (roleParam === 'specialist') handleSwitchDashboard('specialist_dashboard');
          else if (roleParam === 'patient') handleSwitchDashboard('patient');
          else if (roleParam === 'anm') handleSwitchDashboard('anm_portal');
          else handleSwitchDashboard('phc_dashboard');
        }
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
    }, 3600);
  };

  const handleToggleDemoMode = () => {
    const next = !demoMode;
    persistDemoMode(next);
    setDemoModeState(next);
    if (!next && getStoredSession()?.userType === 'demo') {
      clearSession();
      setUser(null);
      setAuthStatus('anonymous');
      setViewMode('phc_dashboard');
    }
    showToast(
      next
        ? '🎭 Demo Mode ENABLED: Quick portal switcher is visible for evaluation.'
        : '🔒 Demo Mode DISABLED: Strict authentication is enforced.'
    );
  };

  const handleSwitchDashboard = async (targetMode) => {
    if (!demoMode) {
      showToast('🔒 Strict Auth Active: Sign out and log in with that department’s credentials, or enable Demo Mode in the footer.');
      return;
    }

    let demoUser = null;
    if (targetMode === 'specialist_dashboard') {
      demoUser = {
        id: 'EMP-SPEC-001',
        name: 'Dr. Ananya Varma, MD',
        fullName: 'Dr. Ananya Varma, MD',
        email: 'dr.ananya.onco@gmail.com',
        role: 'specialist',
        roleLabel: 'Oral Oncology Specialist',
        designation: 'specialist',
        regId: 'APMC-2012-68492',
        facility: 'Area Hospital Paderu (Tertiary Hub)',
        mandal: 'Paderu',
        avatar: 'https://images.unsplash.com/photo-1594824813576-9289139f40c7?auto=format&fit=crop&w=150&q=80',
      };
      showToast('Demo Mode: Opened Hospital Specialist Portal (Cancer Care)');
    } else if (targetMode === 'district_admin_dashboard') {
      demoUser = {
        id: 'EMP-DMHO-001',
        name: 'Dr. K. Venkateswara Rao',
        fullName: 'Dr. K. Venkateswara Rao, MBBS, MD',
        email: 'dmho.asr.paderu@gmail.com',
        role: 'district_admin',
        roleLabel: 'District Health Officer (DMHO)',
        designation: 'district_admin',
        regId: 'APMC-EXEC-2004',
        facility: 'District Collectorate & DMHO Office, ASR',
        mandal: 'Paderu',
        avatar: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=150&q=80',
      };
      showToast('Demo Mode: Opened District Health Office Portal');
    } else if (targetMode === 'system_admin_dashboard') {
      demoUser = {
        id: 'EMP-SYS-001',
        name: 'S. Ramakrishna',
        fullName: 'S. Ramakrishna, M.Tech',
        email: 'sysadmin.itda.paderu@gmail.com',
        role: 'system_admin',
        roleLabel: 'System Administrator',
        designation: 'system_admin',
        regId: 'ITDA-SYS-001',
        facility: 'ITDA Cyber Command Center, Paderu HQ',
        mandal: 'Paderu',
        avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
      };
      showToast('Demo Mode: Opened System Settings & Security Portal');
    } else if (targetMode === 'diagnostic_centre_dashboard') {
      demoUser = {
        id: 'EMP-LAB-001',
        name: 'Lakshmi N. Rao',
        fullName: 'Lakshmi N. Rao',
        email: 'lab.paderu@aarogyadrishti.in',
        role: 'diagnostic_center',
        roleLabel: 'Diagnostic Centre Laboratory Technician',
        designation: 'diagnostic_center',
        regId: 'LAB-ASR-001',
        facility: 'Aarogya Diagnostic Centre, Paderu',
        mandal: 'Paderu',
        labPermissions: [],
      };
      showToast('Demo Mode: Opened Diagnostic Centre Dashboard (demo data)');
    } else if (targetMode === 'anm_portal') {
      demoUser = {
        id: 'EMP-ANM-001',
        name: 'ANM Lakshmi Devi',
        fullName: 'Lakshmi Devi, GNM',
        email: 'lakshmi.anm.paderu@gmail.com',
        role: 'anm',
        roleLabel: 'Village Health Worker (ANM / ASHA)',
        designation: 'anm',
        regId: 'AP-GNM-94182',
        facility: 'G. Madugula Sub-Centre',
        mandal: 'G. Madugula',
        avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=150&q=80',
      };
      showToast('Demo Mode: Opened Health Worker (ANM) Portal');
    } else if (targetMode === 'diagnostic_centre_dashboard') {
      demoUser = { id: 'EMP-DIAG-001', name: 'Dr. Meera Iyer', fullName: 'Dr. Meera Iyer, MD Pathology', email: 'diagnostics.paderu@aarogyadrishti.in', role: 'diagnostic_centre', roleLabel: 'Diagnostic Centre Administrator', designation: 'diagnostic_centre', regId: 'APMC-PATH-2017-44218', facility: 'Paderu District Diagnostic Centre', mandal: 'Paderu', avatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=150&q=80' };
      showToast('Demo Mode: Opened Diagnostic Centre Dashboard');
    } else if (targetMode === 'patient') {
      demoUser = {
        id: 'CIT-2026-0046',
        name: 'Appa Rao',
        fullName: 'Appa Rao',
        email: 'apparao.gm@gmail.com',
        phone: '+91 98480 12345',
        mandal: 'G. Madugula',
        role: 'citizen',
        abhaId: '14-9041-7821-4601',
        matchedPatientId: 'ADP-2026-0046',
        avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80',
      };
      showToast('Demo Mode: Opened Patient & Citizen Portal');
    } else {
      demoUser = {
        id: 'EMP-PHC-001',
        name: 'Dr. Sandeep Kumar',
        fullName: 'Dr. Sandeep Kumar',
        email: 'dr.sandeep.phc@gmail.com',
        role: 'doctor',
        roleLabel: 'PHC Medical Officer',
        designation: 'phc_officer',
        regId: 'APMC-2018-84920',
        facility: 'G. Madugula Primary Health Centre',
        mandal: 'G. Madugula',
        avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80',
      };
      targetMode = 'phc_dashboard';
      showToast('Demo Mode: Opened Village Clinic (PHC) Portal');
    }

    const serverToken = await createDemoServerSession(demoUser, targetMode);
    setUser(demoUser);
    setViewMode(targetMode);
    saveSession({
      userType: 'demo',
      userId: demoUser.id,
      designation: demoUser.designation || demoUser.role,
      viewMode: targetMode,
      rememberMe: false,
      demoUserOverride: demoUser,
      serverToken,
    });
    setAuthStatus('demo');
  };

  const handleRegisterSubmit = (data) => {
    const citizen = data.authenticatedCitizen;
    if (!citizen) return;
    if (!data.serverToken) {
      clearSession(false);
      setUser(null);
      setAuthStatus('anonymous');
      showToast('Sign-in could not be verified by the server. Please try again when connected.');
      return;
    }

    setUser(citizen);
    setAuthStatus('verified');
    setViewMode('patient');
    saveSession({
      userType: 'citizen',
      userId: citizen.id,
      designation: 'citizen',
      viewMode: 'patient',
      rememberMe: true,
      serverToken: data.serverToken || null,
    });
    syncPatientsFromServer().catch(() => {});

    const matchText =
      data.matchedCount > 0
        ? ` Linked ${data.matchedCount} screening record (${citizen.matchedPatientId}).`
        : ' Registered new citizen care profile.';
    showToast(`✅ Verification complete! Welcome ${citizen.name}.${matchText}`);
  };

  const handleLoginSubmit = (data) => {
    const authEmp = data.authenticatedEmployee;
    if (!authEmp) return;
    if (!data.serverToken) {
      clearSession(false);
      setUser(null);
      setAuthStatus('anonymous');
      showToast('Sign-in could not be verified by the server. Please try again when connected.');
      return;
    }

    const targetViewMode = designationToViewMode(authEmp.designation);
    const normalizedUser = {
      ...authEmp,
      fullName: authEmp.name,
      roleLabel: authEmp.role,
      role: authEmp.designation === 'phc_officer' ? 'doctor' : authEmp.designation,
    };

    setUser(normalizedUser);
    setAuthStatus('verified');
    setViewMode(targetViewMode);
    saveSession({
      userType: 'employee',
      userId: authEmp.id,
      designation: authEmp.designation,
      viewMode: targetViewMode,
      rememberMe: Boolean(data.rememberMe),
      serverToken: data.serverToken || null,
    });
    syncPatientsFromServer().catch(() => {});

    if (data.passwordJustUpdated) {
      showToast(`🔐 Personal password saved! Welcome ${authEmp.name} (${authEmp.facility}).`);
    } else {
      showToast(`✅ Authenticated as ${authEmp.name} (${authEmp.role} • ${authEmp.mandal})`);
    }
  };

  const handleLogout = () => {
    clearSession();
    setUser(null);
    setAuthStatus('anonymous');
    setTeleconsultNotice('');
    setIsChangePwdOpen(false);
    setActiveCallSession(null);
    showToast('You have been logged out securely.');
  };

  const handleForgotPassword = () => {
    showToast('Use the Forgot Password Gmail OTP workflow right inside the Employee Login form.');
  };

  const handleSocialClick = () => {
    showToast('Please authenticate using your Departmental Login or Citizen Gmail OTP.');
  };

  const handleHelpClick = () => {
    showToast('Aarogya Drishti 24x7 PHC Healthcare Helpline: 1800-11-4477');
  };

  const handleSubmitSelfPasswordChange = async (e) => {
    e.preventDefault();
    setPwdError('');
    if (!user?.id) return;
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError('New password and confirmation do not match.');
      return;
    }

    const res = await changeEmployeePasswordAsync(user.id, {
      currentPassword: pwdForm.currentPassword,
      newPassword: pwdForm.newPassword,
    });

    if (!res.success) {
      setPwdError(res.message);
      return;
    }

    setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setIsChangePwdOpen(false);
    showToast('🔐 Password updated securely with salted SHA-256 encryption!');
  };

  // Floating Switcher: ONLY rendered when explicit Demo Mode is toggled ON
  const renderFloatingSwitcher = () => {
    if (!demoMode) return null;

    return (
      <div
        className="demo-floating-switcher"
        style={{
          position: 'fixed',
          bottom: '12px',
          left: '12px',
          maxWidth: 'calc(100vw - 96px)',
          overflowX: 'auto',
          zIndex: 999,
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          background: '#ffffff',
          padding: '6px 10px',
          borderRadius: '20px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          border: '1.5px solid #f59e0b',
          gap: '6px',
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
          }}
        >
          <span>🌐</span>
          <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
        </button>

        <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#d97706', textTransform: 'uppercase' }}>
          🎭 Demo Switcher:
        </span>
        {[
          { key: 'phc_dashboard', label: language === 'te' ? '🏥 గ్రామ క్లినిక్ (PHC)' : '🏥 PHC Clinic' },
          { key: 'specialist_dashboard', label: language === 'te' ? '🔬 హాస్పిటల్ స్పెషలిస్ట్' : '🔬 Specialist' },
          { key: 'district_admin_dashboard', label: language === 'te' ? '🏛️ జిల్లా ఆఫీస్' : '🏛️ DMHO' },
          { key: 'system_admin_dashboard', label: language === 'te' ? '🛡️ సిస్టమ్ సెట్టింగ్స్' : '🛡️ SysAdmin' },
          { key: 'diagnostic_centre_dashboard', label: language === 'te' ? '🧪 డయాగ్నస్టిక్ సెంటర్' : '🧪 Diagnostic Centre' },
          { key: 'anm_portal', label: language === 'te' ? '👩‍⚕️ ఆరోగ్య కార్యకర్త (ANM)' : '👩‍⚕️ ANM' },
          { key: 'diagnostic_centre_dashboard', label: '🧪 Diagnostic Centre' },
          { key: 'patient', label: language === 'te' ? '👤 రోగి / పౌరుడు' : '👤 Citizen' },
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
            }}
          >
            {tab.label}
          </button>
        ))}

        <button
          onClick={handleToggleDemoMode}
          title="Disable Demo Mode & Return to Strict Auth"
          style={{
            background: '#fef3c7',
            color: '#92400e',
            border: 'none',
            borderRadius: '16px',
            padding: '4px 8px',
            fontSize: '11px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ✕ Hide Demo
        </button>

        <button
          onClick={handleLogout}
          title="Logout to Login Page"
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
          🚪 Logout
        </button>
      </div>
    );
  };

  // Self-service password modal for authenticated employees
  const renderChangePasswordModal = () => {
    if (!isChangePwdOpen) return null;
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '16px',
        }}
        onClick={() => setIsChangePwdOpen(false)}
      >
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '420px',
            width: '100%',
            padding: '24px',
            boxShadow: '0 24px 48px rgba(0,0,0,0.25)',
            border: '1.5px solid #e2e8f0',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              🔐 Change Account Password
            </h3>
            <button
              type="button"
              onClick={() => setIsChangePwdOpen(false)}
              style={{ border: 'none', background: '#f1f5f9', borderRadius: '8px', padding: '4px 8px', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>

          <p style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '14px' }}>
            Updating password for <strong>{user?.name}</strong> (<code>{user?.username || user?.email}</code>).
          </p>

          {pwdError && (
            <div style={{ background: '#fef2f2', border: '1px solid #f87171', borderRadius: '8px', padding: '8px 12px', color: '#991b1b', fontSize: '0.78rem', marginBottom: '12px' }}>
              ⚠️ {pwdError}
            </div>
          )}

          <form onSubmit={handleSubmitSelfPasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Current Password</label>
              <input
                type="password"
                required
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, currentPassword: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>New Password (min 6 chars)</label>
              <input
                type="password"
                required
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, newPassword: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, display: 'block', marginBottom: '4px' }}>Confirm New Password</label>
              <input
                type="password"
                required
                value={pwdForm.confirmPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setIsChangePwdOpen(false)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#0d9488', color: '#fff', cursor: 'pointer', fontWeight: 700 }}
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  // Protected Portals (Authenticated User Required)
  if (user) {
    if (authStatus === 'checking') {
      return (
        <main className="page-shell">
          <p role="status" aria-live="polite">
            {language === 'te' ? 'మీ సురక్షిత సెషన్‌ను ధృవీకరిస్తోంది…' : 'Verifying your secure session…'}
          </p>
        </main>
      );
    }
    if (authStatus !== 'verified' && authStatus !== 'demo') return null;

    const renderProtectedPortal = () => {
    if (viewMode === 'phc_dashboard' || viewMode === 'oral_screening') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <PHCDashboard
            user={user}
            demoMode={demoMode}
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
            onChangePassword={() => setIsChangePwdOpen(true)}
          />
          {renderChangePasswordModal()}
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    if (viewMode === 'specialist_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <SpecialistDashboard
            user={user}
            demoMode={demoMode}
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
            onChangePassword={() => setIsChangePwdOpen(true)}
          />
          {renderChangePasswordModal()}
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    if (viewMode === 'district_admin_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <DistrictAdminDashboard
            user={user}
            demoMode={demoMode}
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
            onChangePassword={() => setIsChangePwdOpen(true)}
          />
          {renderChangePasswordModal()}
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    if (viewMode === 'diagnostic_centre_dashboard') {
      return <div style={{ position: 'relative' }}>
        {renderFloatingSwitcher()}
        <DiagnosticCentreDashboard user={user} demoMode={demoMode} onToast={showToast} onSwitchDashboard={handleSwitchDashboard} onLogout={handleLogout} onChangePassword={() => setIsChangePwdOpen(true)} />
        {renderChangePasswordModal()}<Toast message={toast.message} visible={toast.visible} />
      </div>;
    }

    if (viewMode === 'system_admin_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <SystemAdminDashboard
            user={user}
            demoMode={demoMode}
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
            onChangePassword={() => setIsChangePwdOpen(true)}
          />
          {renderChangePasswordModal()}
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    if (viewMode === 'diagnostic_centre_dashboard') {
      return (
        <div style={{ position: 'relative' }}>
          {renderFloatingSwitcher()}
          <DiagnosticCentreDashboard
            user={user}
            demoMode={demoMode}
            onToast={showToast}
            onSwitchDashboard={handleSwitchDashboard}
            onLogout={handleLogout}
            onChangePassword={() => setIsChangePwdOpen(true)}
          />
          {renderChangePasswordModal()}
          <Toast message={toast.message} visible={toast.visible} />
        </div>
      );
    }

    if (viewMode === 'anm_portal') {
      return (
        <>
          {renderFloatingSwitcher()}
          <ANMPortalLayout
            user={user}
            onLogout={handleLogout}
            onChangePassword={() => setIsChangePwdOpen(true)}
            onToast={showToast}
          />
          <Toast message={toast.message} visible={toast.visible} />
        </>
      );
    }

    if (viewMode === 'patient') {
      return (
        <>
          {renderFloatingSwitcher()}
          <CitizenPortalLayout
            user={user}
            onLogout={handleLogout}
            onToast={showToast}
          />
          <Toast message={toast.message} visible={toast.visible} />
        </>
      );
    }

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
    };

    return (
      <>
        <OfflineSyncStatus />
        {renderProtectedPortal()}
        <IncomingCallNotifier
          currentUser={user}
          isInCall={Boolean(activeCallSession)}
          onAcceptCall={(res) => setActiveCallSession(res)}
        />
        {activeCallSession && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9998, overflowY: 'auto', background: '#090d16' }}>
            <TeleconsultationSuite
              prejoinedCall={activeCallSession}
              patientData={
                activeCallSession?.call?.patientId
                  ? { id: activeCallSession.call.patientId, name: activeCallSession.call.patientName }
                  : null
              }
              currentUser={user}
              currentUserRole={user?.designation || user?.role}
              onEndCall={() => setActiveCallSession(null)}
            />
          </div>
        )}
      </>
    );
  }

  // Default Landing Screen: Login / Citizen Gmail OTP Portal
  return (
    <main className="page-shell">
      <Header />

      <AuthCard
        mode={mode}
        onSwitchMode={setMode}
        onRegisterSubmit={handleRegisterSubmit}
        onLoginSubmit={handleLoginSubmit}
        onForgotPassword={handleForgotPassword}
        onSocialClick={handleSocialClick}
        initialDesignation={pendingDesignation}
        teleconsultNotice={teleconsultNotice}
      />

      <Footer
        onHelpClick={handleHelpClick}
        demoMode={demoMode}
        onToggleDemoMode={handleToggleDemoMode}
      />

      <Toast message={toast.message} visible={toast.visible} />
    </main>
  );
}
