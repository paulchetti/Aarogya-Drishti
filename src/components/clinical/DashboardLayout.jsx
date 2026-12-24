import React, { useState, useEffect } from 'react';
import './clinicalDashboard.css';
import ClinicalSidebar from './ClinicalSidebar';
import { Menu, X } from 'lucide-react';
import TopNavbar from './TopNavbar';
import DashboardOverview from './DashboardOverview';
import PatientIntakeView from './PatientIntakeView';
import EHRHistoryView from './EHRHistoryView';
import ScheduledConsultationsView from './ScheduledConsultationsView';
import ClinicalQuestionnaireView from './ClinicalQuestionnaireView';
import TeleconsultationSuite from './TeleconsultationSuite';
import PrescriptionModal from './PrescriptionModal';
import {
  fetchUserSettings,
  saveUserSettings,
  fetchEhrDocuments,
  fetchSchedules,
} from '../../services/workflowService';
import { syncPatientsFromServer } from '../../services/referralRoutingService';

export default function DashboardLayout({ user, onLogout, onSwitchToCitizenPortal }) {
  const [mobileMenu, setMobileMenu] = useState(false);
  const [currentView, setCurrentView] = useState('overview'); // 'overview' | 'intake' | 'ehr' | 'consultations' | 'questionnaire' | 'teleconsult' | 'settings' | 'help'
  const [activePatientForTeleconsult, setActivePatientForTeleconsult] = useState(null);
  const [selectedReportForModal, setSelectedReportForModal] = useState(null);
  const [reportPatient, setReportPatient] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('All Time');
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [badgeCounts, setBadgeCounts] = useState({ ehr: 0, consults: 0 });
  const [currentUser, setCurrentUser] = useState(
    user || {
      name: 'Attending Clinician',
      fullName: 'Attending Medical Officer',
      email: 'clinician@aarogyadrishti.in',
      role: 'doctor',
    }
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (user) setCurrentUser(user);
  }, [user]);

  useEffect(() => {
    Promise.all([
      syncPatientsFromServer().catch(() => null),
      fetchEhrDocuments().catch(() => []),
      fetchSchedules().catch(() => ({ slots: [] })),
      fetchUserSettings().catch(() => null),
    ]).then(([, docs, sched, settings]) => {
      setBadgeCounts({
        ehr: Array.isArray(docs) ? docs.length : 0,
        consults: (sched?.slots || []).filter((s) => s.status === 'booked').length,
      });
      if (settings?.displayName) {
        setCurrentUser((prev) => ({
          ...prev,
          name: settings.displayName || prev.name,
          email: settings.email || prev.email,
        }));
      }
    });
  }, []);

  // Toggle user role view cleanly while preserving identity
  const handleRoleToggle = () => {
    setCurrentUser((prev) => ({
      ...prev,
      role: prev.role === 'citizen' ? 'doctor' : 'citizen',
    }));
  };

  // Launch Teleconsultation Suite directly
  const handleStartTeleconsult = (patient) => {
    setActivePatientForTeleconsult(patient);
    setCurrentView('teleconsult');
  };

  // Open the selected record without constructing a medication order from demographics.
  const handleOpenReport = (patient) => {
    if (!patient?.id) return;
    setReportPatient(patient);
    setCurrentView('ehr');
  };

  useEffect(() => {
    if (currentView !== 'ehr') setReportPatient(null);
  }, [currentView]);

  const handleSaveSettings = async () => {
    const saved = await saveUserSettings({
      displayName: currentUser.name,
      email: currentUser.email,
      facilityName: currentUser.facility || 'ITDA Paderu Health Network',
    });
    if (saved) {
      setSettingsSavedMsg('Settings persisted to SQLite successfully.');
      setTimeout(() => setSettingsSavedMsg(''), 3500);
    }
  };

  return (
    <div className="dashboard-root">
      {/* Left Navigation Sidebar */}
      <button type="button" className="clinical-mobile-menu" aria-controls="clinical-navigation"
        aria-expanded={mobileMenu} onClick={() => setMobileMenu(open => !open)}>
        {mobileMenu ? <X size={19}/> : <Menu size={19}/>}
        {mobileMenu ? 'Close menu' : 'Clinical menu'}
      </button>
      <ClinicalSidebar
        mobileOpen={mobileMenu}
        currentView={currentView}
        onNavigate={view => { setCurrentView(view); setMobileMenu(false); }}
        onLogout={onLogout}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isCollapsed={isSidebarCollapsed}
        ehrCount={badgeCounts.ehr}
        consultCount={badgeCounts.consults}
      />

      {/* Main Wrapper */}
      <div className="main-wrapper">
        <TopNavbar
          user={currentUser}
          onRoleToggle={handleRoleToggle}
          onSearch={setSearchQuery}
          searchQuery={searchQuery}
          selectedPeriod={selectedPeriod}
          onPeriodChange={setSelectedPeriod}
          onNavigate={setCurrentView}
          onSwitchToCitizenPortal={onSwitchToCitizenPortal}
          onLogout={onLogout}
        />

        {/* View Router */}
        {currentView === 'overview' && (
          <DashboardOverview
            onNavigate={setCurrentView}
            onStartTeleconsult={handleStartTeleconsult}
            onOpenReport={handleOpenReport}
            searchQuery={searchQuery}
            selectedPeriod={selectedPeriod}
          />
        )}

        {currentView === 'intake' && (
          <PatientIntakeView
            onStartTeleconsult={handleStartTeleconsult}
            currentUser={currentUser}
          />
        )}

        {currentView === 'ehr' && (
          <EHRHistoryView
            key={reportPatient?.id || 'directory'}
            patient={reportPatient}
            onOpenPrescription={(rx) => setSelectedReportForModal(rx)}
            currentUser={currentUser}
          />
        )}

        {currentView === 'consultations' && (
          <ScheduledConsultationsView
            onStartTeleconsult={handleStartTeleconsult}
            currentUser={currentUser}
          />
        )}

        {currentView === 'questionnaire' && (
          <ClinicalQuestionnaireView
            onStartTeleconsult={handleStartTeleconsult}
            onNavigate={setCurrentView}
            currentUser={currentUser}
          />
        )}

        {currentView === 'teleconsult' && (
          <TeleconsultationSuite
            patientData={activePatientForTeleconsult}
            currentUser={currentUser}
            onEndCall={() => setCurrentView('overview')}
            onOpenRx={(rx) => setSelectedReportForModal(rx)}
          />
        )}

        {/* Settings View */}
        {currentView === 'settings' && (
          <div className="dashboard-content-area feature-view-container">
            <div className="feature-header">
              <div className="feature-header-left">
                <h1>Account & Portal Settings</h1>
                <p>Manage your profile, ABHA credentials, notification preferences, and privacy.</p>
              </div>
            </div>
            <div className="form-card">
              <div style={{ display: 'flex', gap: '20px', alignItems: 'center', marginBottom: '24px' }}>
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  style={{ width: '72px', height: '72px', borderRadius: '50%', objectFit: 'cover' }}
                />
                <div>
                  <h3 style={{ margin: '0 0 4px', fontSize: '1.2rem' }}>{currentUser.name}</h3>
                  <div style={{ fontSize: '0.85rem', color: '#64748b' }}>{currentUser.email}</div>
                  <span
                    style={{
                      display: 'inline-block',
                      marginTop: '6px',
                      fontSize: '0.75rem',
                      background: '#d1fae5',
                      color: '#065f46',
                      padding: '2px 10px',
                      borderRadius: '12px',
                      fontWeight: 700
                    }}
                  >
                    Verified Role: {(currentUser?.roleLabel || currentUser?.role || 'citizen').toUpperCase()}
                  </span>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label>Display Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={currentUser.name}
                    onChange={(e) => setCurrentUser({ ...currentUser, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    className="form-control"
                    value={currentUser.email}
                    onChange={(e) => setCurrentUser({ ...currentUser, email: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                {settingsSavedMsg ? (
                  <span style={{ color: '#059669', fontWeight: 700, fontSize: '0.88rem' }}>{settingsSavedMsg}</span>
                ) : <span />}
                <button className="btn-primary" onClick={handleSaveSettings}>
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Help & Support View */}
        {currentView === 'help' && (
          <div className="dashboard-content-area feature-view-container">
            <div className="feature-header">
              <div className="feature-header-left">
                <h1>Aarogya Drishti Help & Center</h1>
                <p>24x7 Citizen Healthcare Helpline & Telemedicine Support.</p>
              </div>
            </div>
            <div className="form-card">
              <h3 style={{ margin: '0 0 12px' }}>Emergency Healthcare Helpline</h3>
              <p style={{ color: '#475569', fontSize: '0.9rem', lineHeight: '1.6' }}>
                For medical emergencies, call national emergency toll-free <strong>108</strong> or <strong>102</strong>.<br />
                For ABDM & Aarogya Drishti technical assistance, call <strong>1800-11-4477</strong> (Toll Free).
              </p>
              <button className="btn-primary" style={{ marginTop: '16px' }} onClick={() => setCurrentView('overview')}>
                Back to Dashboard
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Prescription / Report Modal */}
      {selectedReportForModal && (
        <PrescriptionModal
          rx={
            selectedReportForModal?.medicine || selectedReportForModal?.medicationName
              ? selectedReportForModal
              : null
          }
          patient={
            selectedReportForModal?.medicine || selectedReportForModal?.medicationName
              ? activePatientForTeleconsult || currentUser
              : selectedReportForModal
          }
          currentUser={currentUser}
          onClose={() => setSelectedReportForModal(null)}
        />
      )}
    </div>
  );
}
