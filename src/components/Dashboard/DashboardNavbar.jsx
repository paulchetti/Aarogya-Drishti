import React, { useState, useEffect, useRef } from 'react';
import { BellIcon } from '../Icons';
import WorkflowPanel from '../clinical/WorkflowPanel';
import { useLanguage } from '../../context/LanguageContext';
import {
  fetchIncomingCallInvites,
  respondToCallInvite,
} from '../../services/videoCallService';
import {
  fetchNotifications,
  markNotificationsRead,
} from '../../services/workflowService';
import ProfilePhotoUploader from '../common/ProfilePhotoUploader';

export default function DashboardNavbar({
  dashboardTitle = 'PHC Dashboard',
  userName = 'Dr. Sandeep Kumar',
  userRole = 'PHC Medical Officer',
  userAvatar = '',
  userRegId = '',
  userMandal = '',
  userFacility = '',
  demoMode = false,
  notificationCount = 3,
  onSwitchDashboard,
  onChangePassword,
  onLogout,
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [callInvites, setCallInvites] = useState([]);
  const [systemNotifs, setSystemNotifs] = useState([]);
  const [unreadSysCount, setUnreadSysCount] = useState(0);
  const [profileAvatar, setProfileAvatar] = useState(userAvatar);
  const profileMenuRef = useRef(null);
  const notifMenuRef = useRef(null);
  const { language, toggleLanguage, t, isOffline, fontSize, setFontSize } = useLanguage();

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target)) {
        setIsNotifOpen(false);
      }
    };
    if (isProfileMenuOpen || isNotifOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isProfileMenuOpen, isNotifOpen]);

  useEffect(() => {
    const syncInvites = (e) => {
      if (Array.isArray(e?.detail?.incoming)) {
        setCallInvites(e.detail.incoming);
      }
    };
    const loadSysNotifs = () => {
      fetchNotifications()
        .then((res) => {
          setSystemNotifs(res.notifications || []);
          setUnreadSysCount(res.unreadCount || 0);
        })
        .catch(() => {});
    };

    window.addEventListener('aarogya_call_invites_updated', syncInvites);
    fetchIncomingCallInvites()
      .then((res) => setCallInvites(res.incoming || []))
      .catch(() => {});
    loadSysNotifs();
    const timer = setInterval(loadSysNotifs, 15000);
    return () => {
      window.removeEventListener('aarogya_call_invites_updated', syncInvites);
      clearInterval(timer);
    };
  }, []);

  const totalNotifCount = callInvites.length + unreadSysCount;

  const handleMarkAllRead = async () => {
    await markNotificationsRead({ all: true });
    setSystemNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadSysCount(0);
  };

  const handleMarkSingleRead = async (id) => {
    await markNotificationsRead({ id });
    setSystemNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadSysCount((c) => Math.max(0, c - 1));
  };

  const handleJoinFromNotif = async (callId) => {
    setIsNotifOpen(false);
    const res = await respondToCallInvite(callId, 'accept');
    if (res?.success && res.call) {
      window.dispatchEvent(new CustomEvent('aarogya_accept_call_session', { detail: res }));
    }
  };

  const handleDeclineFromNotif = async (callId) => {
    await respondToCallInvite(callId, 'decline');
    setCallInvites((prev) => prev.filter((item) => item.call?.id !== callId));
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        setIsFullscreen(true);
      }).catch((err) => {
        console.warn('Fullscreen request failed:', err);
      });
    } else {
      document.exitFullscreen().then(() => {
        setIsFullscreen(false);
      }).catch((err) => {
        console.warn('Exit fullscreen failed:', err);
      });
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  return (
    <header className="dash-navbar">
      {/* Orange artistic gradient swoosh clipped strictly within navbar bounds */}
      <div className="dash-navbar-bg-clip" aria-hidden="true">
        <div className="dash-navbar-swoosh" />
      </div>

      {/* Brand area: Logo image and text cleanly placed in top left */}
      <div className="dash-brand">
        <img
          src="/logo.png"
          alt="Aarogya Drishti Emblem"
          className="dash-brand-logo-img"
        />
        <div className="dash-brand-text">
          <h1>{language === 'te' ? 'ఆరోగ్య దృష్టి' : 'AAROGYA DRISHTI'}</h1>
          <p>{t(dashboardTitle)}</p>
        </div>
      </div>

      {/* Right side actions */}
      <div className="dash-top-actions">
        {dashboardTitle !== 'System Settings & Security' && <WorkflowPanel/>}
        {/* Language Switcher Button (One-Touch Telugu ⇄ English) */}
        <button
          type="button"
          onClick={toggleLanguage}
          className="lang-toggle-btn"
          style={{
            background: language === 'te' ? '#ffedd5' : '#f8fafc',
            color: language === 'te' ? '#c2410c' : '#0f172a',
            border: `1.5px solid ${language === 'te' ? '#f97316' : '#cbd5e1'}`,
            borderRadius: '20px',
            padding: '5px 12px',
            fontSize: '11.5px',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            boxShadow: '0 2px 5px rgba(0,0,0,0.05)',
            transition: 'all 0.15s ease',
          }}
          title="Switch between English and Telugu (ఒకే టచ్‌తో తెలుగు మార్చండి)"
        >
          <span style={{ fontSize: '13px' }}>🌐</span>
          <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
        </button>

        {/* Network & Edge Sync Telemetry Badge */}
        <div
          className="dash-telemetry-badge"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            background: isOffline ? '#fee2e2' : '#ecfdf5',
            color: isOffline ? '#b91c1c' : '#047857',
            border: `1px solid ${isOffline ? '#fca5a5' : '#a7f3d0'}`,
            borderRadius: '20px',
            padding: '4px 9px',
            fontSize: '10.5px',
            fontWeight: 700,
          }}
          title={isOffline ? 'Offline Edge Storage Active' : 'Connected to ABDM State Gateway'}
        >
          <span style={{ fontSize: '8px' }}>{isOffline ? '🔴' : '🟢'}</span>
          <span>{isOffline ? 'Offline Edge' : 'ABDM Cloud'}</span>
        </div>

        {/* Accessibility Font Sizing Toggle */}
        <div
          className="dash-font-toggle"
          style={{
            display: 'flex',
            alignItems: 'center',
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '16px',
            padding: '2px 4px',
            gap: '2px',
          }}
          title="Accessibility Font Sizing (A- / A+)"
        >
          <button
            type="button"
            onClick={() => setFontSize('normal')}
            style={{
              border: 'none',
              background: fontSize === 'normal' ? '#0d9488' : 'transparent',
              color: fontSize === 'normal' ? '#fff' : '#64748b',
              borderRadius: '10px',
              padding: '2px 6px',
              fontSize: '10px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            A
          </button>
          <button
            type="button"
            onClick={() => setFontSize('large')}
            style={{
              border: 'none',
              background: fontSize === 'large' ? '#0d9488' : 'transparent',
              color: fontSize === 'large' ? '#fff' : '#64748b',
              borderRadius: '10px',
              padding: '2px 6px',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            A+
          </button>
        </div>

        {/* Full Screen Toggle Button */}
        <button
          type="button"
          className={`fullscreen-btn ${isFullscreen ? 'active' : ''}`}
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit Full Screen' : 'Set Display Full Screen'}
        >
          <span className="fs-icon">{isFullscreen ? '🗗' : '⛶'}</span>
          <span className="fs-text">{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
        </button>

        {/* Notification Bell + Live Incoming Video Call Invites */}
        <div ref={notifMenuRef} style={{ position: 'relative', zIndex: 310 }}>
          <button
            type="button"
            className="notif-btn"
            aria-label="Notifications"
            onClick={() => setIsNotifOpen((prev) => !prev)}
            title={`${totalNotifCount} notifications & call invites`}
          >
            <BellIcon className="w-5 h-5" />
            {totalNotifCount > 0 && <span className="notif-badge">{totalNotifCount}</span>}
          </button>

          {isNotifOpen && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 10px)',
                right: 0,
                width: 'min(320px, calc(100vw - 24px))',
                background: '#ffffff',
                borderRadius: '14px',
                boxShadow: '0 16px 36px rgba(15, 23, 42, 0.22)',
                border: '1.5px solid #e2e8f0',
                padding: '12px',
                zIndex: 2100,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid #f1f5f9' }}>
                <strong style={{ fontSize: '12.5px', color: '#0f172a' }}>Notifications &amp; Alerts</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {unreadSysCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '10.5px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                    >
                      Mark all read
                    </button>
                  )}
                  <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#0d9488' }}>
                    {totalNotifCount} Unread
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                {callInvites.map((item) => (
                  <div
                    key={item.invite.id}
                    style={{
                      background: '#f0fdf4',
                      border: '1px solid #86efac',
                      borderRadius: '10px',
                      padding: '10px',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a' }}>
                      📹 {item.call.hostName} invited you
                    </div>
                    <div style={{ fontSize: '10.5px', color: '#475569', marginTop: '2px' }}>
                      {item.call.hostRole} • Room: <code>{item.call.roomCode}</code>
                    </div>
                    {item.call.patientName && (
                      <div style={{ fontSize: '10.5px', color: '#0369a1', marginTop: '2px' }}>
                        Patient: <strong>{item.call.patientName}</strong>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleJoinFromNotif(item.call.id)}
                        style={{
                          flex: 1,
                          background: '#16a34a',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '6px 10px',
                          fontSize: '11.5px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Accept &amp; Join
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeclineFromNotif(item.call.id)}
                        style={{
                          background: '#fee2e2',
                          color: '#dc2626',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '6px 10px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}

                {systemNotifs.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.isRead) handleMarkSingleRead(n.id);
                    }}
                    style={{
                      background: n.isRead ? '#f8fafc' : '#eff6ff',
                      border: `1px solid ${n.isRead ? '#e2e8f0' : '#bfdbfe'}`,
                      borderRadius: '10px',
                      padding: '8px 10px',
                      cursor: 'pointer',
                      opacity: n.isRead ? 0.78 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#0f172a' }}>{n.title}</span>
                      {!n.isRead && (
                        <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#2563eb', flexShrink: 0 }} />
                      )}
                    </div>
                    <div style={{ fontSize: '11px', color: '#475569', marginTop: '2px', lineHeight: 1.4 }}>{n.message}</div>
                  </div>
                ))}

                {callInvites.length === 0 && systemNotifs.length === 0 && (
                  <div style={{ fontSize: '11.5px', color: '#64748b', padding: '6px 0' }}>
                    All alerts clear. Open <strong>Video Call</strong> to host or join by invite.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* User / Clinician Profile with interactive dropdown */}
        <div ref={profileMenuRef} style={{ position: 'relative', zIndex: 300 }}>
          <div
            className="doctor-profile"
            onClick={() => setIsProfileMenuOpen((prev) => !prev)}
            style={{ cursor: 'pointer' }}
            title="Click to View Profile Details, Change Password, or Logout"
          >
            <div className="doctor-avatar-wrap">
              <img
                src={profileAvatar || '/logo.png'}
                alt={userName}
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = '/logo.png';
                }}
              />
            </div>
            <div className="doctor-info">
              <span className="doctor-name">{userName}</span>
              <span className="doctor-role">
                {userRole}{userRegId ? ` • ${userRegId}` : ''}
              </span>
            </div>
            <span className="chevron-down">{isProfileMenuOpen ? '▲' : '▼'}</span>
          </div>

          {/* Authenticated Profile / Actions Dropdown */}
          {isProfileMenuOpen && (
            <div
              className="dash-profile-dropdown"
              style={{
                position: 'absolute',
                top: 'calc(100% + 10px)',
                right: 0,
                width: 'min(295px, calc(100vw - 24px))',
                background: '#ffffff',
                borderRadius: '14px',
                boxShadow: '0 16px 36px rgba(15, 23, 42, 0.22)',
                border: '1.5px solid #e2e8f0',
                padding: '10px 0',
                zIndex: 2000,
              }}
            >
              {/* Signed-In Clinician Summary Header */}
              <div style={{ padding: '8px 16px 10px 16px', borderBottom: '1px solid #f1f5f9', background: '#f8fafc' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0f172a' }}>{userName}</div>
                <div style={{ fontSize: '11px', color: '#0d9488', fontWeight: 700 }}>{userRole}</div>
                {(userRegId || userMandal || userFacility) && (
                  <div style={{ fontSize: '10.5px', color: '#475569', marginTop: '4px', lineHeight: 1.35 }}>
                    {userRegId && <div>🪪 Reg ID: <strong>{userRegId}</strong></div>}
                    {userFacility && <div>🏥 {userFacility}</div>}
                    {userMandal && <div>📍 Mandal: <strong>{userMandal}</strong></div>}
                  </div>
                )}
              </div>

              <div style={{ padding: '8px 16px', borderBottom: '1px solid #f1f5f9' }}>
                <ProfilePhotoUploader onUpdated={setProfileAvatar} />
              </div>

              {onChangePassword && (
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    onChangePassword();
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '9px 16px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#334155',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    borderBottom: '1px solid #f1f5f9',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                >
                  🔐 {language === 'te' ? 'పాస్‌వర్డ్ మార్చండి' : 'Change My Password'}
                </button>
              )}

              {demoMode && (
                <>
                  <div style={{ padding: '8px 16px 4px 16px' }}>
                    <div style={{ fontSize: '10.5px', textTransform: 'uppercase', color: '#d97706', fontWeight: 800 }}>
                      {language === 'te' ? 'డెమో పోర్టల్ మార్చండి' : 'Switch Dashboard (Demo Mode)'}
                    </div>
                  </div>

                  {[
                    { key: 'phc_dashboard', label: language === 'te' ? '🏥 పీహెచ్‌సీ డాష్‌బోర్డ్' : '🏥 PHC Dashboard', sub: language === 'te' ? 'ప్రాథమిక ఆరోగ్య కేంద్రం' : 'Primary Health Centre' },
                    { key: 'specialist_dashboard', label: language === 'te' ? '🔬 స్పెషలిస్ట్ డాష్‌బోర్డ్' : '🔬 Specialist Dashboard', sub: language === 'te' ? 'నోటి ఆంకాలజీ & రివ్యూ' : 'Oral Oncology & Review' },
                    { key: 'district_admin_dashboard', label: language === 'te' ? '🏛️ జిల్లా అడ్మిన్ డాష్‌బోర్డ్' : '🏛️ District Admin Dashboard', sub: language === 'te' ? 'డీఎంహెచ్‌ఓ & గిరిజన ఆరోగ్యం' : 'DMHO & Tribal Health' },
                    { key: 'system_admin_dashboard', label: language === 'te' ? '🛡️ సిస్టమ్ అడ్మిన్ డాష్‌బోర్డ్' : '🛡️ System Admin Dashboard', sub: language === 'te' ? 'సెక్యూరిటీ & క్లౌడ్ కార్యకలాపాలు' : 'Security & Cloud Ops' },
                    { key: 'diagnostic_centre_dashboard', label: language === 'te' ? '🧪 డయాగ్నస్టిక్ సెంటర్' : '🧪 Diagnostic Centre Staff', sub: language === 'te' ? 'ల్యాబ్ & డయాగ్నస్టిక్ నిర్వహణ' : 'Diagnostic Staff Workspace' },
                    { key: 'patient', label: language === 'te' ? '👤 పౌర / రోగి పోర్టల్' : '👤 Citizen / Patient Portal', sub: language === 'te' ? 'ఆభా & సంరక్షణ ప్రయాణం' : 'ABHA & Care Journey' },
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        if (onSwitchDashboard) onSwitchDashboard(item.key);
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '7px 16px',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                    >
                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b' }}>{item.label}</span>
                      <span style={{ fontSize: '10.5px', color: '#64748b' }}>{item.sub}</span>
                    </button>
                  ))}
                </>
              )}

              <div style={{ borderTop: demoMode ? '1px solid #f1f5f9' : 'none', marginTop: '4px', paddingTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    if (onLogout) onLogout();
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '9px 16px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#dc2626',
                    fontSize: '13px',
                    fontWeight: 700,
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#fef2f2')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                >
                  🚪 {language === 'te' ? 'లాగౌట్ / లాగిన్‌కు నిష్క్రమించండి' : 'Logout / Exit to Login'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Always-Visible Direct Logout Button across Dashboards */}
        {onLogout && (
          <button
            type="button"
            className="dash-logout-btn"
            onClick={onLogout}
            style={{
              background: '#fef2f2',
              color: '#dc2626',
              border: '1.5px solid #fecaca',
              borderRadius: '20px',
              padding: '6px 13px',
              fontSize: '11.5px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              marginLeft: '6px',
              position: 'relative',
              zIndex: 10,
              whiteSpace: 'nowrap',
            }}
            title={language === 'te' ? 'లాగౌట్ అవ్వండి' : 'Logout to Login Page'}
          >
            <span>🚪</span>
            <span>{language === 'te' ? 'లాగౌట్' : 'Logout'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
