import React, { useState, useEffect } from 'react';
import '../../styles/dashboard.css';
import DashboardNavbar from './DashboardNavbar';
import Sidebar from './Sidebar';
import SampleAiTest from '../common/SampleAiTest';
import WelcomeBanner from './WelcomeBanner';
import StatCards from './StatCards';
import ScreeningChart from './ScreeningChart';
import LesionDonutChart from './LesionDonutChart';
import RecentPatientsTable from './RecentPatientsTable';
import RightSidebar from './RightSidebar';
import PatientModal from './PatientModal';
import AIChatBot from './AIChatBot';
import InitiateReferralModal from './InitiateReferralModal';
import AppointmentSchedulingModal from './AppointmentSchedulingModal';
import FacilityUtilizationReportModal from './FacilityUtilizationReportModal';
import ClinicianProfileModal from './ClinicianProfileModal';
import CareContinuityModal from './CareContinuityModal';
import PatientProfileView from '../clinical/PatientProfileView';
import PatientRecordsDirectory from './PatientRecordsDirectory';
import TeleconsultationSuite from '../clinical/TeleconsultationSuite';
import ClinicalChatModal from '../common/ClinicalChatModal';
import {
  getAllPatients,
  INITIAL_DEMO_PATIENTS,
  syncPatientsFromServer,
} from '../../services/referralRoutingService';
import { fetchFollowups } from '../../services/workflowService';

const demoPatientIds = new Set(INITIAL_DEMO_PATIENTS.map((patient) => patient.id));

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
  const clinicianAvatar = user?.avatar || '';

  const [activeNav, setActiveNav] = useState('Dashboard');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false);
  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);
  const [isAppointmentModalOpen, setIsAppointmentModalOpen] = useState(false);
  const [isFacilityReportModalOpen, setIsFacilityReportModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isNavigationModalOpen, setIsNavigationModalOpen] = useState(false);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [isProfileViewOpen, setIsProfileViewOpen] = useState(false);
  const [isPatientDirectoryOpen, setIsPatientDirectoryOpen] = useState(false);
  const [returnToPatientDirectory, setReturnToPatientDirectory] = useState(false);
  const [isTelehealthOpen, setIsTelehealthOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const p = new URLSearchParams(window.location.search);
    return p.get('teleconsult') === 'true' || !!p.get('room');
  });
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [livePatients, setLivePatients] = useState(() => getAllPatients());
  const [liveFollowups, setLiveFollowups] = useState([]);
  const [directoryStatus, setDirectoryStatus] = useState('');

  useEffect(() => {
    if (!isPatientDirectoryOpen) return;
    let active = true;
    setDirectoryStatus('Loading patient records…');
    syncPatientsFromServer({ reportFailure: true }).then(records => {
      if (!active) return;
      setLivePatients(records);
      setDirectoryStatus('');
    }).catch(() => {
      if (active) setDirectoryStatus('Unable to refresh records. Reopen the directory to retry.');
    });
    return () => { active = false; };
  }, [isPatientDirectoryOpen, user?.id]);

  useEffect(() => {
    const refresh = () => setLivePatients(getAllPatients());
    window.addEventListener('aarogya_patients_updated', refresh);
    syncPatientsFromServer();
    fetchFollowups().then((rows) => setLiveFollowups(rows || [])).catch(() => {});
    return () => window.removeEventListener('aarogya_patients_updated', refresh);
  }, []);

  const activePatient = selectedPatient || livePatients[0] || null;

  const handleNavSelect = (navName) => {
    setActiveNav(navName);
    setIsMenuOpen(false);
    if (navName === 'Register New Patient' || navName === 'Direct / Walk-in Registration') {
      setIsPatientModalOpen(true);
    } else if (navName === 'Patient Medical Records' || navName === 'EHR Clinical Documentation') {
      setSelectedPatient(null);
      setIsProfileViewOpen(false);
      setReturnToPatientDirectory(false);
      setIsPatientDirectoryOpen(true);
    } else if (navName === 'Patient Follow-Up & Care' || navName === 'Care Continuity Tracking') {
      setSelectedPatient(activePatient);
      setIsNavigationModalOpen(true);
    } else if (navName === 'Book Doctor Appointment' || navName === 'Appointment Scheduling & Slot Management') {
      setSelectedPatient(activePatient);
      setIsAppointmentModalOpen(true);
    } else if (navName === 'Clinic Reports & Summary' || navName === 'Facility Utilization & Clinical Reports') {
      setIsFacilityReportModalOpen(true);
    } else if (navName === 'Doctor Profile' || navName === 'Clinician Profile & Credentials') {
      setIsProfileModalOpen(true);
    } else if (navName === 'Video Call with Doctor' || navName === 'Virtual Consultation Queue') {
      setSelectedPatient(activePatient);
      setIsTelehealthOpen(true);
    } else if (navName === 'PHC & Doctor Chat') {
      setIsChatModalOpen(true);
    } else if (navName === 'Referred Patients List' || navName === 'Inbound Referral Triage Queue') {
      setSelectedPatient(activePatient);
      setIsReferralModalOpen(true);
    } else {
      setIsTelehealthOpen(false);
      setIsProfileViewOpen(false);
    }
  };

  const handleActionClick = (action) => {
    switch (action) {
      case 'direct-registration':
        setIsPatientModalOpen(true);
        break;
      case 'initiate-referral':
        setSelectedPatient(activePatient);
        setIsReferralModalOpen(true);
        break;
      case 'appointment-scheduling':
        setSelectedPatient(activePatient);
        setIsAppointmentModalOpen(true);
        break;
      case 'virtual-consultation-queue':
        setSelectedPatient(activePatient);
        setIsTelehealthOpen(true);
        break;
      case 'facility-reports':
        setIsFacilityReportModalOpen(true);
        break;
      case 'clinician-profile':
        setIsProfileModalOpen(true);
        break;
      case 'care-continuity':
        setSelectedPatient(activePatient);
        setIsNavigationModalOpen(true);
        break;
      case 'phc-doctor-chat':
        setIsChatModalOpen(true);
        break;
      default:
        break;
    }
  };

  const handlePatientSaved = (patient) => {
    setSelectedPatient(patient);
    setLivePatients(getAllPatients());
    if (onToast) onToast(`Registration complete for ${patient.name} (${patient.id})`);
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
        notificationCount={0}
        onSwitchDashboard={onSwitchDashboard}
        onChangePassword={onChangePassword}
        onLogout={onLogout}
      />

      {/* Main Body Grid - 100% Full Display Width */}
      {isPatientDirectoryOpen ? (
        <PatientRecordsDirectory
          status={directoryStatus}
          patients={livePatients.filter((patient) => !demoPatientIds.has(patient.id))}
          onBack={() => setIsPatientDirectoryOpen(false)}
          onSelectPatient={(patient) => {
            setSelectedPatient(patient);
            setReturnToPatientDirectory(true);
            setIsPatientDirectoryOpen(false);
            setIsProfileViewOpen(true);
          }}
        />
      ) : (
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

          <SampleAiTest designation={user?.designation} />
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
                  patientData={activePatient}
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

                {/* 4 Stat Metric Cards computed live from SQLite registry */}
                <StatCards patients={livePatients} />

                {/* Middle 2 Charts computed live from SQLite registry */}
                <div className="charts-dual-row">
                  <ScreeningChart patients={livePatients} followups={liveFollowups} />
                  <LesionDonutChart patients={livePatients} />
                </div>

                {/* Recent Patients Table */}
                <RecentPatientsTable
                  onViewPatient={(p) => {
                    setSelectedPatient(p || activePatient);
                    setReturnToPatientDirectory(false);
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
      )}

      {/* Footer with Bottom-Left Orange Wave and Copyright */}
      {!isPatientDirectoryOpen && <footer className="dash-bottom-footer">
        <div className="footer-swoosh" />
        <div style={{ position: 'relative', zIndex: 2 }}>
          <strong>AAROGYA DRISHTI</strong> &nbsp;|&nbsp; PHC Dashboard
        </div>
        <div style={{ position: 'relative', zIndex: 2 }}>
          © 2025 AAROGYA DRISHTI. All rights reserved.
        </div>
      </footer>}

      {/* Modals for actions */}
      <PatientModal
        isOpen={isPatientModalOpen}
        onClose={() => setIsPatientModalOpen(false)}
        onSave={handlePatientSaved}
        currentUser={user}
      />

      {/* Escalate Specialist Referral Modal */}
      <InitiateReferralModal
        isOpen={isReferralModalOpen}
        patient={activePatient}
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

      {/* Appointment Scheduling & Slot Management Modal */}
      <AppointmentSchedulingModal
        isOpen={isAppointmentModalOpen}
        initialPatient={activePatient}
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

      {/* Facility Utilization & Clinical Reports Modal */}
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

      {/* Care Continuity Tracking & Longitudinal Patient Navigation Console */}
      <CareContinuityModal
        isOpen={isNavigationModalOpen}
        initialPatient={activePatient}
        currentUser={user}
        onClose={() => setIsNavigationModalOpen(false)}
      />

      {/* PHC & Doctor Real-Time Chat Modal */}
      <ClinicalChatModal
        isOpen={isChatModalOpen}
        onClose={() => setIsChatModalOpen(false)}
        currentUser={user}
        patients={livePatients}
        defaultRecipientRole="specialist"
        title="PHC & Doctor Chat"
        subtitle="Real-time clinical messaging between PHC Medical Officers, Specialist Doctors & Diagnostic Staff"
      />

      {/* Patient Profile View (Matching Source Image 1) */}
      {isProfileViewOpen && (
        <PatientProfileView
          patient={activePatient}
          currentUser={{
            name: clinicianName,
            role: `${clinicianRole} (${clinicianRegId})`,
            avatar: clinicianAvatar,
          }}
          onBack={() => {
            setIsProfileViewOpen(false);
            if (returnToPatientDirectory) {
              setIsPatientDirectoryOpen(true);
              setReturnToPatientDirectory(false);
            }
          }}
          onScheduleVisit={() => setIsAppointmentModalOpen(true)}
          onStartTeleconsult={() => {
            setIsProfileViewOpen(false);
            setReturnToPatientDirectory(false);
            setIsTelehealthOpen(true);
          }}
        />
      )}

      {/* AI Clinical Copilot Chatbot */}
      <AIChatBot dashboardType="phc_dashboard" activePatient={activePatient} />
    </div>
  );
}
