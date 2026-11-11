import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  DashboardIcon,
  UserPlusIcon,
  HistoryIcon,
  ReferralIcon,
  CalendarIcon,
  ReportsIcon,
  AIIcon,
  SettingsIcon,
} from '../Icons';

export default function Sidebar({
  activeNav = 'Dashboard',
  onNavSelect,
  isMenuOpen = false,
  onToggleMenu,
  menuTitle = 'PHC Dashboard Options',
  customItems = null,
}) {
  const { language, t } = useLanguage();

  const teluguMap = {
    'Register New Patient': 'కొత్త రోగి నమోదు',
    'Patient Medical Records': 'రోగి మెడికల్ రికార్డులు',
    'Oral Checkup & AI Scan': 'నోటి తనిఖీ & ఏఐ స్కాన్',
    'Patient Follow-Up & Care': 'రోగి ఫాలో-అప్ & సంరక్షణ',
    'Book Doctor Appointment': 'డాక్టర్ అపాయింట్‌మెంట్ బుకింగ్',
    'Clinic Reports & Summary': 'క్లినిక్ రిపోర్టులు & సారాంశం',
    'PHC & Doctor Chat': 'PHC & డాక్టర్ చాట్',
    'Video Call with Doctor': 'డాక్టర్‌తో వీడియో కాల్',
    'Doctor Profile': 'డాక్టర్ ప్రొఫైల్ & వివరాలు',
    'Direct / Walk-in Registration': 'కొత్త రోగి నమోదు',
    'EHR Clinical Documentation': 'రోగి మెడికల్ రికార్డులు',
    'Diagnostic & Triage Assessment': 'నోటి తనిఖీ & ఏఐ స్కాన్',
    'Care Continuity Tracking': 'రోగి ఫాలో-అప్ & సంరక్షణ',
    'Appointment Scheduling & Slot Management': 'డాక్టర్ అపాయింట్‌మెంట్ బుకింగ్',
    'Facility Utilization & Clinical Reports': 'క్లినిక్ రిపోర్టులు & సారాంశం',
    'Virtual Consultation Queue': 'డాక్టర్‌తో వీడియో కాల్',
    'Clinician Profile & Credentials': 'డాక్టర్ ప్రొఫైల్ & వివరాలు',
  };

  const defaultItems = [
    { name: 'Register New Patient', icon: <UserPlusIcon /> },
    { name: 'Patient Medical Records', icon: <HistoryIcon /> },
    { name: 'Patient Follow-Up & Care', icon: <ReferralIcon /> },
    { name: 'Book Doctor Appointment', icon: <CalendarIcon /> },
    { name: 'Clinic Reports & Summary', icon: <ReportsIcon /> },
    { name: 'PHC & Doctor Chat', icon: <AIIcon /> },
    { name: 'Video Call with Doctor', icon: <AIIcon /> },
    { name: 'Doctor Profile', icon: <SettingsIcon /> },
  ];

  const menuItems = customItems || defaultItems;

  return (
    <div className="menu-anchor-below-logo">
      {/* Menu Toggle Button directly below the Logo */}
      <button
        type="button"
        className={`menu-toggle-btn-below-logo ${isMenuOpen ? 'active' : ''}`}
        onClick={onToggleMenu}
        title={isMenuOpen ? 'Collapse Menu' : 'Open Menu Options'}
      >
        <DashboardIcon />
        <span className="menu-btn-text">{language === 'te' ? 'మెనూ' : 'Menu'}</span>
        <span className="menu-btn-chevron">{isMenuOpen ? '▲' : '▼'}</span>
      </button>

      {/* Backdrop overlay when open */}
      {isMenuOpen && (
        <div
          className="menu-dropdown-backdrop"
          onClick={onToggleMenu}
          aria-label="Close menu"
        />
      )}

      {/* Clean Dropdown Card directly below the Menu button */}
      {isMenuOpen && (
        <div className="menu-dropdown-panel-below-logo">
          <div className="menu-dropdown-header">
            <span className="menu-dropdown-title">
              {language === 'te' ? (t(menuTitle) || teluguMap[menuTitle] || menuTitle) : menuTitle}
            </span>
            <button
              type="button"
              className="menu-dropdown-close"
              onClick={onToggleMenu}
            >
              ✕
            </button>
          </div>

          <nav className="menu-dropdown-nav">
            {menuItems.map((item) => (
              <button
                key={item.name}
                type="button"
                className={`menu-dropdown-item ${activeNav === item.name ? 'active' : ''}`}
                onClick={() => {
                  if (onNavSelect) onNavSelect(item.name);
                  if (onToggleMenu) onToggleMenu();
                }}
                title={item.name}
              >
                <span className="dropdown-item-icon">{item.icon}</span>
                <span className="dropdown-item-text">
                  {language === 'te' ? (t(item.name) || teluguMap[item.name] || item.name) : item.name}
                </span>
              </button>
            ))}
          </nav>
        </div>
      )}
    </div>
  );
}
