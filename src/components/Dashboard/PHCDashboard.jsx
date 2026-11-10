import React, { useState, useEffect } from 'react';
import '../../styles/dashboard.css';
import DashboardNavbar from './DashboardNavbar';
import Sidebar from './Sidebar';
import WelcomeBanner from './WelcomeBanner';
import StatCards from './StatCards';
import ScreeningChart from './ScreeningChart';
import LesionDonutChart from './LesionDonutChart';
import RecentPatientsTable from './RecentPatientsTable';
import RightSidebar from './RightSidebar';
import PatientModal from './PatientModal';
import ScreeningModal from './ScreeningModal';
import AIChatBot from './AIChatBot';
import InitiateReferralModal from './InitiateReferralModal';
import AppointmentSchedulingModal from './AppointmentSchedulingModal';
import FacilityUtilizationReportModal from './FacilityUtilizationReportModal';
import ClinicianProfileModal from './ClinicianProfileModal';
import CareContinuityModal from './CareContinuityModal';
import PatientProfileView from '../clinical/PatientProfileView';
import TeleconsultationSuite from '../clinical/TeleconsultationSuite';
import { getAllPatients, syncPatientsFromServer } from '../../services/referralRoutingService';

export default function PHCDashboard({
  user = null,
  demoMode = false,
  onToast,
  onSwitchDashboard,
  onLogout,
  onChangePassword,
}) {
  const clinicianName = user?.name || 'Dr. Sandeep Kumar';
  const clinicianRole = user?.roleLabel || 'PHC Medical Officer';
  const clinicianRegId = user?.regId || 'APMC-2018-84920';
  const clinicianFacility = user?.facility || 'G. Madugula Primary Health Centre';
  const clinicianMandal = user?.mandal || 'G. Madugula';
  const clinicianAvatar =
    user?.avatar ||
    'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80';

  const [activeNav, setActiveNav] = useState('Dashboard');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false);
  const [isScreeningModalOpen, setIsScreeningModalOpen] = useState(false);
  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);
  const [isAppointmentModalOpen, setIsAppointmentModalOpen] = useState(false);
  const [isFacilityReportModalOpen, setIsFacilityReportModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isNavigationModalOpen, setIsNavigationModalOpen] = useState(false);
  const [isProfileViewOpen, setIsProfileViewOpen] = useState(false);
  const [isTelehealthOpen, setIsTelehealthOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const p = new URLSearchParams(window.location.search);
    return p.get('teleconsult') === 'true' || !!p.get('room');
  });
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [, setPatientSyncTick] = useState(0);

  useEffect(() => {
    const refresh = () => setPatientSyncTick((v) => v + 1);
    window.addEventListener('aarogya_patients_updated', refresh);
    syncPatientsFromServer();
    return () => window.removeEventListener('aarogya_patients_updated', refresh);
  }, []);

  const defaultDemoPatient = getAllPatients().find((p) => p.id === 'ADP-2026-0046') || getAllPatients()[0];

  const handleNavSelect = (navName) => {
    setActiveNav(navName);
    if (navName === 'Register New Patient' || navName === 'Direct / Walk-in Registration') {
      setIsPatientModalOpen(true);
    } else if (navName === 'Oral Checkup & AI Scan' || navName === 'Diagnostic & Triage Assessment') {
      setIsScreeningModalOpen(true);
    } else if (navName === 'Patient Medical Records' || navName === 'EHR Clinical Documentation') {
      setSelectedPatient(defaultDemoPatient);
      setIsProfileViewOpen(true);
    } else if (navName === 'Patient Follow-Up & Care' || navName === 'Care Continuity Tracking') {
      setSelectedPatient(defaultDemoPatient);
      setIsNavigationModalOpen(true);
    } else if (navName === 'Book Doctor Appointment' || navName === 'Appointment Scheduling & Slot Management') {
      setSelectedPatient(defaultDemoPatient);
      setIsAppointmentModalOpen(true);
    } else if (navName === 'Clinic Reports & Summary' || navName === 'Facility Utilization & Clinical Reports') {
      setIsFacilityReportModalOpen(true);
    } else if (navName === 'Doctor Profile' || navName === 'Clinician Profile & Credentials') {
      setIsProfileModalOpen(true);
    } else if (navName === 'Video Call with Doctor' || navName === 'Virtual Consultation Queue') {
      setSelectedPatient(defaultDemoPatient);
      setIsTelehealthOpen(true);
    } else if (navName === 'Referred Patients List' || navName === 'Inbound Referral Triage Queue') {
      setSelectedPatient(defaultDemoPatient);
      setIsReferralModalOpen(true);
    } else if (onToast) {
      onToast(`Navigating to ${navName}`);
    }
  };

  const handleActionClick = (action) => {
    switch (action) {
      case 'direct-registration':
        setIsPatientModalOpen(true);
        break;
      case 'diagnostic-triage':
        setIsScreeningModalOpen(true);
        break;
      case 'initiate-referral':
        setSelectedPatient(defaultDemoPatient);
        setIsReferralModalOpen(true);
        break;
      case 'appointment-scheduling':
        setSelectedPatient(defaultDemoPatient);
        setIsAppointmentModalOpen(true);
        break;
      case 'virtual-consultation-queue':
        setSelectedPatient(defaultDemoPatient);
        setIsTelehealthOpen(true);
        break;
      case 'facility-reports':
        setIsFacilityReportModalOpen(true);
        break;
      case 'clinician-profile':
        setIsProfileModalOpen(true);
        break;
      case 'care-continuity':
        setSelectedPatient(defaultDemoPatient);
        setIsNavigationModalOpen(true);
        break;
      default:
        break;
    }
  };

  const handlePatientSaved = (patient) => {
    if (onToast) onToast(`Registration complete for ${patient.name} (${patient.id})`);
  };

  const handleScreeningComplete = (payload) => {
    const action = typeof payload === 'string' ? payload : payload?.action;
    if (action === 'refer') {
      setSelectedPatient(defaultDemoPatient);
      setIsReferralModalOpen(true);
      if (onToast) onToast('Opening Specialist Referral Form...');
    } else {
      if (onToast) onToast('Care Continuity Tracking: Screening saved to EHR & follow-up scheduled.');
    }
  };

  return (
    <div className="dashboard-root">
      {/* Subtle Medical Caduceus Watermark in the background */}
      <div className="dashboard-watermark-bg" aria-hidden="true">
        <img
          src="/caduceus-watermark.png"
          alt="Medical Caduceus Watermark"
          className="watermark-img"
        />
      </div>

      {/* Top Navbar with clean logo in top left */}
      <DashboardNavbar
        dashboardTitle="Village Clinic (PHC)"
        userName={clinicianName}
        userRole={clinicianRole}
        userRegId={clinicianRegId}
        userFacility={clinicianFacility}
        userMandal={clinicianMandal}
        userAvatar={clinicianAvatar}
        demoMode={demoMode}
        notificationCount={3}
        onSwitchDashboard={onSwitchDashboard}
        onChangePassword={onChangePassword}
        onLogout={onLogout}
      />

      {/* Main Body Grid - 100% Full Display Width */}
      <div className="dash-main-layout full-display">
        {/* Top bar row below navbar: Menu toggle button directly BELOW the logo */}
        <div className="dash-top-menu-bar">
          <Sidebar
            activeNav={activeNav}
            onNavSelect={handleNavSelect}
            isMenuOpen={isMenuOpen}
            onToggleMenu={() => setIsMenuOpen((prev) => !prev)}
            menuTitle="Clinic Menu Options"
          />

          <div className="dash-facility-badge">
            <span className="badge-dot">●</span>
            <span>{clinicianFacility} • {clinicianMandal} Mandal</span>
          </div>
        </div>

        {/* Central Canvas Area - Fills Full Display */}
        <main className="dash-content-canvas full-display">
          <div className="dash-center-col">
            {isTelehealthOpen ? (
              <div style={{ marginBottom: '24px' }}>
                <TeleconsultationSuite
                  patientData={selectedPatient || defaultDemoPatient}
                  currentUser={user}
                  currentUserRole="doctor"
                  onEndCall={() => setIsTelehealthOpen(false)}
                />
              </div>
            ) : (
              <>
                {/* Welcome Banner */}
                <WelcomeBanner
                  doctorName={clinicianName}
                  roleSubtitle={`${clinicianRole} • Village Clinic Dashboard`}
                  regId={clinicianRegId}
                  facility={clinicianFacility}
                  mandal={clinicianMandal}
                />

                {/* 4 Stat Metric Cards with Exact Bottom Colored Lines */}
                <StatCards />

                {/* Middle 2 Charts (Screening Overview + Lesion Types) */}
                <div className="charts-dual-row">
                  <ScreeningChart />
                  <LesionDonutChart />
                </div>

                {/* Recent Patients Table */}
                <RecentPatientsTable
                  onViewPatient={(p) => {
                    setSelectedPatient(p || defaultDemoPatient);
                    setIsProfileViewOpen(true);
                  }}
                />
              </>
            )}
          </div>

          {/* Right Action & Info Sidebar */}
          <RightSidebar onActionClick={handleActionClick} />
        </main>
      </div>

      {/* Footer with Bottom-Left Orange Wave and Copyright */}
      <footer className="dash-bottom-footer">
        <div className="footer-swoosh" />
        <div style={{ position: 'relative', zIndex: 2 }}>
          <strong>AAROGYA DRISHTI</strong> &nbsp;|&nbsp; PHC Dashboard
        </div>
        <div style={{ position: 'relative', zIndex: 2 }}>
          © 2025 AAROGYA DRISHTI. All rights reserved.
        </div>
      </footer>

      {/* Modals for actions */}
      <PatientModal
        isOpen={isPatientModalOpen}
        onClose={() => setIsPatientModalOpen(false)}
        onSave={handlePatientSaved}
        currentUser={user}
      />

      <ScreeningModal
        isOpen={isScreeningModalOpen}
        onClose={() => setIsScreeningModalOpen(false)}
        onComplete={handleScreeningComplete}
        patient={selectedPatient || defaultDemoPatient}
        currentUser={user}
      />

      {/* Escalate Specialist Referral Modal */}
      <InitiateReferralModal
        isOpen={isReferralModalOpen}
        patient={selectedPatient || defaultDemoPatient}
        currentUser={user}
        onClose={() => setIsReferralModalOpen(false)}
        onReferralCreated={(updated) => {
          setSelectedPatient(updated);
          if (onToast) onToast(`Referral issued to ${updated.referral?.destinationHospital}!`);
        }}
        onStartVideoCall={(pt) => {
          setSelectedPatient(pt);
          setIsTelehealthOpen(true);
        }}
      />

      {/* Appointment Scheduling & Slot Management Modal (Modules E & F) */}
      <AppointmentSchedulingModal
        isOpen={isAppointmentModalOpen}
        initialPatient={selectedPatient || defaultDemoPatient}
        currentUser={user}
        onClose={() => setIsAppointmentModalOpen(false)}
        onAppointmentBooked={(confirmation) => {
          if (onToast) {
            onToast(
              `Appointment ${confirmation.tokenNumber} scheduled with ${confirmation.doctor} for ${confirmation.slotDate}!`
            );
          }
        }}
        onLaunchTelehealth={(pt) => {
          setSelectedPatient(pt);
          setIsTelehealthOpen(true);
        }}
      />

      {/* Facility Utilization & Clinical Reports Modal (Module J) */}
      <FacilityUtilizationReportModal
        isOpen={isFacilityReportModalOpen}
        onClose={() => setIsFacilityReportModalOpen(false)}
      />

      {/* Clinician Profile & ABHA Credentials Modal */}
      <ClinicianProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        user={user}
        demoMode={demoMode}
        onSwitchDashboard={onSwitchDashboard}
        onLogout={onLogout}
      />

      {/* Care Continuity Tracking & Longitudinal Patient Navigation Console (Modules H & I) */}
      <CareContinuityModal
        isOpen={isNavigationModalOpen}
        initialPatient={selectedPatient || defaultDemoPatient}
        currentUser={user}
        onClose={() => setIsNavigationModalOpen(false)}
      />

      {/* Patient Profile View (Matching Source Image 1) */}
      {isProfileViewOpen && (
        <PatientProfileView
          patient={selectedPatient || defaultDemoPatient}
          currentUser={{
            name: clinicianName,
            role: `${clinicianRole} (${clinicianRegId})`,
            avatar: clinicianAvatar,
          }}
          onBack={() => setIsProfileViewOpen(false)}
          onScheduleVisit={() => setIsAppointmentModalOpen(true)}
          onStartTeleconsult={() => {
            setIsProfileViewOpen(false);
            setIsTelehealthOpen(true);
          }}
        />
      )}

      {/* AI Clinical Copilot Chatbot */}
      <AIChatBot dashboardType="phc_dashboard" />
    </div>
  );
}
