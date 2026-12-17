import React, { useState, useEffect } from 'react';
import { Search, Calendar, Bell, ChevronDown, Check, UserCheck, Shield, LayoutGrid } from 'lucide-react';
import { fetchNotifications, markNotificationsRead } from '../../services/workflowService';

export default function TopNavbar({
  user,
  onRoleToggle,
  onSearch,
  searchQuery,
  selectedPeriod: propPeriod,
  onPeriodChange,
  onNavigate,
  onSwitchToCitizenPortal,
  onLogout
}) {
  const [showMonthMenu, setShowMonthMenu] = useState(false);
  const [localPeriod, setLocalPeriod] = useState('All Time');
  const selectedPeriod = propPeriod || localPeriod;
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    fetchNotifications()
      .then((res) => {
        setNotifications(
          (res?.notifications || []).map((n) => ({
            id: n.id,
            title: n.title || n.message,
            time: (n.createdAt || '').slice(0, 16).replace('T', ' '),
            unread: !n.isRead,
          }))
        );
      })
      .catch(() => null);
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const handleMarkAllRead = async () => {
    await markNotificationsRead({ all: true });
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const months = ['All Time', 'This Month', 'Last 7 Days', 'Today'];

  return (
    <header className="top-navbar">
      <div className="nav-welcome">
        <span className="welcome-kicker">Welcome back</span>
        <h2 className="welcome-name">
          {user?.name || 'Attending Clinician'}
        </h2>
      </div>

      <div className="nav-actions">
        {/* Switch to Citizen Portal Layout Button */}
        {onSwitchToCitizenPortal && (
          <button
            className="role-switch-btn"
            style={{
              background: '#0f3b4f',
              color: '#ffffff',
              borderColor: '#23789f',
              boxShadow: '0 2px 8px rgba(15, 59, 79, 0.25)'
            }}
            onClick={onSwitchToCitizenPortal}
            title="Switch to Citizen Portal"
          >
            <LayoutGrid size={14} color="#7ee787" />
            <span>Citizen Portal</span>
          </button>
        )}

        {/* Global Search */}
        <div className="search-box">
          <span className="search-icon-wrap">
            <Search size={17} />
          </span>
          <input
            type="text"
            className="search-input"
            placeholder="Search patients, EHR, doctors..."
            value={searchQuery}
            onChange={(e) => onSearch(e.target.value)}
          />
        </div>

        {/* Month Filter Dropdown */}
        <div style={{ position: 'relative' }}>
          <button
            className="month-filter-btn"
            onClick={() => setShowMonthMenu(!showMonthMenu)}
          >
            <Calendar size={15} color="#0d9488" />
            <span>{selectedPeriod}</span>
            <ChevronDown size={14} />
          </button>

          {showMonthMenu && (
            <div className="clinical-nav-popover"
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                marginTop: '8px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '14px',
                boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
                padding: '6px',
                minWidth: '170px',
                zIndex: 60
              }}
            >
              {months.map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    setLocalPeriod(m);
                    onPeriodChange?.(m);
                    setShowMonthMenu(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '8px 12px',
                    border: 'none',
                    background: selectedPeriod === m ? '#f0fdf4' : 'transparent',
                    color: selectedPeriod === m ? '#166534' : '#334155',
                    fontSize: '0.85rem',
                    fontWeight: selectedPeriod === m ? 600 : 400,
                    borderRadius: '8px',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  {m}
                  {selectedPeriod === m && <Check size={14} color="#166534" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Notifications */}
        <div style={{ position: 'relative' }}>
          <button
            className="icon-btn"
            title="Notifications"
            onClick={() => setShowNotifications(!showNotifications)}
          >
            <Bell size={18} />
            {unreadCount > 0 && <span className="notification-dot" />}
          </button>

          {showNotifications && (
            <div className="clinical-nav-popover"
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                marginTop: '8px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                boxShadow: '0 10px 25px rgba(0,0,0,0.12)',
                padding: '16px',
                width: '300px',
                zIndex: 60
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.9rem' }}>Notifications ({unreadCount})</strong>
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  style={{ background: 'none', border: 'none', fontSize: '0.75rem', color: '#0d9488', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                >
                  Mark all read
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '240px', overflowY: 'auto' }}>
                {notifications.length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: '#64748b' }}>No active alerts.</div>
                ) : notifications.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '10px',
                      background: n.unread ? '#f0fdfa' : '#f8fafc',
                      borderLeft: n.unread ? '3px solid #0d9488' : '3px solid #cbd5e1'
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>{n.title}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>{n.time}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User Role Switcher Pill */}
        <button
          className="role-switch-btn"
          onClick={onRoleToggle}
          title="Click to toggle between Citizen & Doctor view"
        >
          <UserCheck size={14} />
          <span>Role: <strong>{user?.role === 'citizen' ? 'Citizen' : 'Doctor / Staff'}</strong></span>
        </button>

        {/* Profile Pill */}
        <div className="user-profile-pill" onClick={() => onNavigate('settings')}>
          <img
            src={user?.avatar || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80'}
            alt="User Avatar"
            className="user-avatar"
          />
          <div className="user-meta-wrap">
            <div className="user-meta-name">{user?.name || 'Attending Clinician'}</div>
            <div className="user-meta-role">
              {user?.role === 'citizen' ? 'ABHA Verified' : (user?.roleLabel || 'Medical Officer')}
            </div>
          </div>
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            style={{
              background: '#fef2f2',
              color: '#dc2626',
              border: '1.5px solid #fecaca',
              borderRadius: '18px',
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              marginLeft: '6px'
            }}
          >
            🚪 Logout
          </button>
        )}
      </div>
    </header>
  );
}
