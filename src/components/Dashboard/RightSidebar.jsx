import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  UserPlusIcon,
  CameraIcon,
  SearchIcon,
  CalendarIcon,
  AIIcon,
  ReportsIcon,
  HelpIcon,
  HeartPulseIcon,
} from '../Icons';

export default function RightSidebar({ onActionClick }) {
  const { language } = useLanguage();

  return (
    <aside className="dash-right-col">
      {/* Hero Card: Care Outreach */}
      <div className="early-detection-hero">
        <div className="hero-photo-layer">
          <img
            src="https://images.unsplash.com/photo-1509099836639-18ba1795216d?auto=format&fit=crop&w=600&q=85"
            alt="Rural health community"
            onError={(e) => {
              e.target.onerror = null;
              e.target.src = "https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=600&q=85";
            }}
          />
        </div>

        <div className="hero-gradient-overlay" />

        <div className="hero-content">
          <h3>
            {language === 'te' ? (
              <>
                ముందస్తు గుర్తింపు <br />
                <span>ప్రాణాలను కాపాడుతుంది</span>
              </>
            ) : (
              <>
                Early Detection <br />
                <span>Saves Lives</span>
              </>
            )}
          </h3>
          <p>
            {language === 'te'
              ? 'గ్రామీణ ప్రజలను స్పెషలిస్ట్ వైద్యంతో అనుసంధానించడం'
              : 'Connecting Rural Communities to Specialist Care'}
          </p>
        </div>
      </div>

      {/* 4 Action Buttons mapped to exact requested terms */}
      <div className="action-buttons-group">
        <button
          type="button"
          className="btn-action-hero orange-grad"
          onClick={() => onActionClick('direct-registration')}
          title={language === 'te' ? 'కొత్త రోగి నమోదు' : 'Register New Patient'}
        >
          <div className="btn-left">
            <UserPlusIcon className="w-4 h-4" />
            <span>{language === 'te' ? 'కొత్త రోగి నమోదు' : 'Register New Patient'}</span>
          </div>
          <span className="btn-chevron">›</span>
        </button>

        <button
          type="button"
          className="btn-action-hero teal-grad"
          onClick={() => onActionClick('diagnostic-triage')}
          title={language === 'te' ? 'నోటి తనిఖీ & ఏఐ స్కాన్' : 'Oral Checkup & AI Scan'}
        >
          <div className="btn-left">
            <CameraIcon className="w-4 h-4" />
            <span>{language === 'te' ? 'నోటి తనిఖీ & ఏఐ స్కాన్' : 'Oral Checkup & AI Scan'}</span>
          </div>
          <span className="btn-chevron">›</span>
        </button>

        <button
          type="button"
          className="btn-action-hero white-card"
          onClick={() => onActionClick('initiate-referral')}
          title={language === 'te' ? 'స్పెషలిస్ట్ డాక్టర్‌కు సిఫార్సు' : 'Refer to Specialist Doctor'}
        >
          <div className="btn-left">
            <SearchIcon className="w-4 h-4" style={{ color: '#0d9488' }} />
            <span>{language === 'te' ? 'స్పెషలిస్ట్ డాక్టర్‌కు సిఫార్సు' : 'Refer to Specialist Doctor'}</span>
          </div>
          <span className="btn-chevron" style={{ color: '#94a3b8' }}>›</span>
        </button>

        <button
          type="button"
          className="btn-action-hero white-card"
          onClick={() => onActionClick('appointment-scheduling')}
          title={language === 'te' ? 'డాక్టర్ అపాయింట్‌మెంట్ బుకింగ్' : 'Book Doctor Appointment'}
        >
          <div className="btn-left">
            <CalendarIcon className="w-4 h-4" style={{ color: '#ea580c' }} />
            <span>{language === 'te' ? 'డాక్టర్ అపాయింట్‌మెంట్ బుకింగ్' : 'Book Doctor Appointment'}</span>
          </div>
          <span className="btn-chevron" style={{ color: '#94a3b8' }}>›</span>
        </button>
      </div>

      {/* Quick Links Card mapped to exact terms */}
      <div className="quick-links-card">
        <h4>{language === 'te' ? 'శీఘ్ర లింకులు' : 'Quick Links'}</h4>
        <div className="quick-links-list">
          <button
            type="button"
            className="quick-link-row"
            onClick={() => onActionClick('virtual-consultation-queue')}
            title={language === 'te' ? 'డాక్టర్‌తో వీడియో కాల్' : 'Video Call with Doctor'}
          >
            <div className="quick-link-icon-circle">
              <AIIcon className="w-4 h-4" />
            </div>
            <span>{language === 'te' ? 'డాక్టర్‌తో వీడియో కాల్' : 'Video Call with Doctor'}</span>
          </button>

          <button
            type="button"
            className="quick-link-row"
            onClick={() => onActionClick('facility-reports')}
            title={language === 'te' ? 'క్లినిక్ రిపోర్టులు & సారాంశం' : 'Clinic Reports & Summary'}
          >
            <div className="quick-link-icon-circle">
              <ReportsIcon className="w-4 h-4" />
            </div>
            <span>{language === 'te' ? 'క్లినిక్ రిపోర్టులు & సారాంశం' : 'Clinic Reports & Summary'}</span>
          </button>

          <button
            type="button"
            className="quick-link-row"
            onClick={() => onActionClick('clinician-profile')}
            title={language === 'te' ? 'డాక్టర్ ప్రొఫైల్' : 'Doctor Profile'}
          >
            <div className="quick-link-icon-circle">
              <HelpIcon className="w-4 h-4" />
            </div>
            <span>{language === 'te' ? 'డాక్టర్ ప్రొఫైల్' : 'Doctor Profile'}</span>
          </button>
        </div>
      </div>

      {/* Care Continuity Tracking Card */}
      <div
        className="healthy-smiles-card"
        onClick={() => onActionClick('care-continuity')}
        style={{ cursor: 'pointer' }}
        title={language === 'te' ? 'రోగి ఫాలో-అప్ & సంరక్షణ' : 'Patient Follow-Up & Care'}
      >
        <div className="smiles-bg-wave" />
        <div className="smiles-icon-box">
          <HeartPulseIcon className="w-5 h-5" />
        </div>
        <div className="smiles-text">
          <strong>{language === 'te' ? 'రోగి ఫాలో-అప్ & సంరక్షణ' : 'Patient Follow-Up & Care'}</strong>
          <span>{language === 'te' ? 'గ్రామ ఆరోగ్య నెట్‌వర్క్' : 'Village Health Network'}</span>
        </div>
      </div>
    </aside>
  );
}
