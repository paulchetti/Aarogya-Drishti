import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FlaskConical,
  History,
  Hospital,
  MapPin,
  Microscope,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import DashboardNavbar from './DashboardNavbar';
import Sidebar from './Sidebar';
import {
  createDiagnosticId,
  getDiagnosticCentreDemoData,
  makeDiagnosticHistoryEntry,
  saveDiagnosticCentreDemoData,
} from '../../services/diagnosticCentreDemoService';
import '../../styles/dashboard.css';
import './diagnosticCentreDashboard.css';

const menuItems = [
  ['Dashboard', BarChart3],
  ['Patient Records', Users],
  ['Test Requests', ClipboardList],
  ['Sample Collection', FlaskConical],
  ['Laboratory Tests', Microscope],
  ['Upload Reports', Upload],
  ['Report Management', FileCheck2],
  ['Critical Results', AlertTriangle],
  ['Appointments', CalendarDays],
  ['PHC & Doctor Connections', Hospital],
  ['Analytics & Reports', Activity],
  ['Settings', ShieldCheck],
  ['Profile', UserRound],
  ['Logout', X],
].map(([name, Icon]) => ({ name, icon: <Icon aria-hidden="true" /> }));

const requestStatuses = ['Requested', 'Accepted', 'Awaiting Collection', 'Processing', 'Completed', 'Awaiting Verification', 'Finalized', 'Rejected'];
const testStatuses = ['New', 'Accepted', 'Sample Collected', 'Processing', 'Completed', 'Awaiting Verification', 'Finalized'];
const reportStatuses = ['All statuses', 'Draft', 'Awaiting Verification', 'Finalized', 'Amended'];
const pageSize = 6;

function StatusBadge({ children }) {
  const status = String(children || '').toLowerCase();
  const variant = status.includes('critical') || status.includes('reject') ? 'danger'
    : status.includes('urgent') || status.includes('awaiting') || status.includes('review') ? 'warning'
      : status.includes('complete') || status.includes('final') || status.includes('accepted') || status.includes('arrived') ? 'success'
        : status.includes('processing') || status.includes('collect') ? 'info' : 'neutral';
  return <span className={`diag-status diag-status-${variant}`}>{children || 'Pending'}</span>;
}

function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="diag-page-heading">
      <div>
        {eyebrow && <span className="diag-eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="diag-heading-actions">{actions}</div>}
    </div>
  );
}

function Panel({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`diag-panel ${className}`}>
      {(title || action) && (
        <div className="diag-panel-heading">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function EmptyState({ title = 'No records found', message = 'Try changing your search or filters.' }) {
  return (
    <div className="diag-empty-state">
      <FileText size={24} />
      <strong>{title}</strong>
      <span>{message}</span>
    </div>
  );
}

function SearchBox({ value, onChange, placeholder = 'Search records...' }) {
  return (
    <label className="diag-search">
      <Search size={16} aria-hidden="true" />
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function Table({ columns, rows, emptyMessage }) {
  if (!rows.length) return <EmptyState message={emptyMessage} />;
  return (
    <div className="diag-table-scroll">
      <table className="diag-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key] || '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({ page, total, onPageChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="diag-pagination">
      <span>{total ? `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total}` : '0 records'}</span>
      <div>
        <button type="button" className="diag-icon-button" disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span>Page {page} / {pages}</span>
        <button type="button" className="diag-icon-button" disabled={page >= pages} onClick={() => onPageChange(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

function MetricCard({ title, value, note, icon: Icon, tone = 'orange' }) {
  return (
    <article className={`diag-metric-card diag-metric-${tone}`}>
      <div className="diag-metric-top">
        <span className="diag-metric-icon"><Icon size={18} /></span>
        <span className="diag-metric-note">{note}</span>
      </div>
      <strong>{value}</strong>
      <span>{title}</span>
    </article>
  );
}

function MiniBars({ title, subtitle, labels, values, color = '#f47732' }) {
  const max = Math.max(...values, 1);
  return (
    <Panel title={title} subtitle={subtitle} className="diag-chart-panel">
      <div className="diag-bars" role="img" aria-label={`${title} chart`}>
        {labels.map((label, index) => (
          <div className="diag-bar-column" key={`${label}-${index}`}>
            <span className="diag-bar-value">{values[index]}</span>
            <div className="diag-bar-track"><span style={{ height: `${Math.max(6, (values[index] / max) * 100)}%`, background: color }} /></div>
            <span className="diag-bar-label">{label}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function DonutBreakdown({ requests }) {
  const groups = [
    { label: 'Biopsy / histopathology', count: requests.filter((request) => /biopsy|histopathology/i.test(request.test)).length, color: '#f47732' },
    { label: 'Cytology', count: requests.filter((request) => /cytology/i.test(request.test)).length, color: '#0d9488' },
    { label: 'Other tests', count: requests.filter((request) => !/biopsy|histopathology|cytology/i.test(request.test)).length, color: '#60a5fa' },
  ];
  const total = requests.length || 1;
  const gradient = groups.reduce((result, group, index) => {
    const start = index ? groups.slice(0, index).reduce((sum, item) => sum + item.count, 0) : 0;
    const end = start + group.count;
    return [...result, `${group.color} ${start / total * 100}% ${end / total * 100}%`];
  }, []).join(', ');
  return (
    <Panel title="Test distribution by type" subtitle="Requests in this demo workspace" className="diag-chart-panel">
      <div className="diag-donut-content">
        <div className="diag-donut" style={{ background: `conic-gradient(${gradient || '#e2e8f0 0 100%'})` }}>
          <span><strong>{requests.length}</strong><small>requests</small></span>
        </div>
        <div className="diag-legend">{groups.map((item) => (
          <div key={item.label}><i style={{ background: item.color }} /><span>{item.label}</span><strong>{item.count}</strong></div>
        ))}</div>
      </div>
    </Panel>
  );
}

function DiagnosticCentreDashboard({ user = null, demoMode = false, onToast, onSwitchDashboard, onLogout, onChangePassword }) {
  const [data, setData] = useState(() => getDiagnosticCentreDemoData());
  const [activeNav, setActiveNav] = useState('Dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [requestFilter, setRequestFilter] = useState('All statuses');
  const [reportFilter, setReportFilter] = useState('All statuses');
  const [sortNewest, setSortNewest] = useState(true);
  const [patientFilter, setPatientFilter] = useState('');
  const [sampleForm, setSampleForm] = useState({ patientId: '', requestId: '', type: 'Oral lesion biopsy', collectedAt: '', condition: 'Received in good condition', accepted: true, rejectionReason: '' });
  const [reportForm, setReportForm] = useState({ testId: '', date: new Date().toISOString().slice(0, 10), findings: '', observations: '', pathologist: data.settings.pathologist, file: null, supportingFiles: [], fileName: '', supportingNames: [], draftId: '', parentId: '' });
  const [appointmentForm, setAppointmentForm] = useState({ patientId: '', date: '', time: '', testName: '', phc: '', editId: '' });
  const [settingsEdit, setSettingsEdit] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const [reportSearch, setReportSearch] = useState('');
  const [reportTypeFilter, setReportTypeFilter] = useState('All test types');
  const [reportPhcFilter, setReportPhcFilter] = useState('All PHCs');
  const [reportDateFilter, setReportDateFilter] = useState('');
  const [analyticsFrom, setAnalyticsFrom] = useState('');
  const [analyticsTo, setAnalyticsTo] = useState('');

  const isPathologist = user?.designation === 'diagnostic_pathologist' || user?.role === 'diagnostic_pathologist';
  const actor = user?.name || (isPathologist ? 'Authorized Pathologist' : 'Diagnostic Centre Staff');
  const roleName = user?.roleLabel && user.roleLabel !== user.designation
    ? user.roleLabel
    : isPathologist
      ? 'Authorized Pathologist'
      : 'Diagnostic Centre Laboratory Technician';

  const commit = (next, message = '') => {
    try {
      saveDiagnosticCentreDemoData(next);
      setData(next);
      if (message) onToast?.(message);
      return true;
    } catch (error) {
      console.error('Unable to persist diagnostic centre demo data:', error);
      onToast?.('Could not save this demo record. Check browser storage and try again.');
      return false;
    }
  };

  const acknowledgeAlert = (alert) => {
    setModal({ type: 'critical-ack', record: alert });
  };

  const recordAlertAcknowledgment = (event) => {
    event.preventDefault();
    const recipient = String(new FormData(event.currentTarget).get('recipient') || '');
    if (!recipient) return;
    const alert = modal.record;
    const notifications = alert.notifications.map((notification) => notification.recipient === recipient
      ? { ...notification, status: 'Acknowledged', acknowledgedBy: actor, acknowledgedAt: new Date().toISOString() }
      : notification);
    const allAcknowledged = notifications.length > 0 && notifications.every((notification) => notification.status === 'Acknowledged');
    const next = {
      ...data,
      alerts: data.alerts.map((item) => item.id === alert.id
        ? { ...item, status: allAcknowledged ? 'Acknowledged' : item.status, notifications, history: [...item.history, { action: `Acknowledgment recorded for ${recipient}`, actor, date: new Date().toISOString() }] }
        : item),
    };
    if (commit(next, `Acknowledgment for ${recipient} recorded.`)) closeModal();
  };

  const handleNav = (name) => {
    if (name === 'Logout') {
      onLogout?.();
      return;
    }
    setActiveNav(name);
    setSearch('');
    setPage(1);
  };

  const closeModal = () => setModal(null);

  const updateRequest = (requestId, status, note = '') => {
    const next = {
      ...data,
      requests: data.requests.map((request) => request.id === requestId
        ? { ...request, status, history: [...request.history, makeDiagnosticHistoryEntry(status, actor, note)] }
        : request),
    };
    commit(next, `${requestId} updated to ${status}.`);
    closeModal();
  };

  const handleRequestAction = (request, action) => {
    if (action === 'details') setModal({ type: 'request-details', record: request });
    if (action === 'accept') updateRequest(request.id, 'Accepted', 'Accepted by diagnostic centre.');
    if (action === 'schedule') {
      setAppointmentForm({ patientId: request.patientId, date: '', time: '', testName: request.test, phc: request.phc, editId: '' });
      setModal({ type: 'appointment-form' });
    }
    if (action === 'reject') setModal({ type: 'request-reject', record: request });
    if (action === 'clarify') setModal({ type: 'request-clarification', record: request });
  };

  const saveRequestReason = (event, status) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const reason = String(formData.get('reason') || '').trim();
    if (!reason) return;
    updateRequest(modal.record.id, status, reason);
  };

  const handleCollectSample = (event) => {
    event.preventDefault();
    const patientId = sampleForm.patientId.trim();
    const request = data.requests.find((item) => item.id === sampleForm.requestId && item.patientId === patientId);
    if (!request) {
      onToast?.('Choose a diagnostic request that belongs to the selected patient.');
      return;
    }
    if (!sampleForm.accepted && !sampleForm.rejectionReason.trim()) {
      onToast?.('A reason is required to reject the sample.');
      return;
    }
    const sampleId = createDiagnosticId('SMP', data.samples);
    const newSample = {
      id: sampleId,
      requestId: request.id,
      patientId,
      patientName: request.patientName,
      type: sampleForm.type,
      collectedAt: sampleForm.collectedAt || new Date().toISOString().slice(0, 16),
      technician: actor,
      condition: sampleForm.accepted ? sampleForm.condition : sampleForm.rejectionReason.trim(),
      status: sampleForm.accepted ? 'Accepted' : 'Rejected',
      history: sampleForm.accepted
        ? [makeDiagnosticHistoryEntry('Collected', actor, sampleForm.condition), makeDiagnosticHistoryEntry('Accepted', actor, 'Sample condition accepted for processing.')]
        : [makeDiagnosticHistoryEntry('Rejected', actor, sampleForm.rejectionReason.trim())],
    };
    const test = data.tests.find((item) => item.requestId === request.id);
    const next = {
      ...data,
      samples: [newSample, ...data.samples],
      requests: data.requests.map((item) => item.id === request.id
        ? { ...item, status: sampleForm.accepted ? 'Processing' : 'Rejected', history: [...item.history, makeDiagnosticHistoryEntry(sampleForm.accepted ? 'Sample Collected' : 'Rejected', actor, sampleForm.accepted ? sampleId : sampleForm.rejectionReason.trim())] }
        : item),
      tests: test ? data.tests.map((item) => item.id === test.id
        ? { ...item, sampleId, collectedAt: newSample.collectedAt.slice(0, 10), technician: actor, status: sampleForm.accepted ? 'Sample Collected' : 'New', history: [...item.history, makeDiagnosticHistoryEntry(sampleForm.accepted ? 'Sample Collected' : 'New', actor, sampleForm.accepted ? sampleId : 'Sample rejected; recollection required.')] }
        : item) : data.tests,
    };
    if (commit(next, `Sample ${sampleId} ${sampleForm.accepted ? 'collected and accepted' : 'rejected'}.`)) {
      setSampleForm((prev) => ({ ...prev, requestId: '', collectedAt: '', rejectionReason: '' }));
    }
  };

  const advanceTest = (test, nextStatus) => {
    const currentIndex = testStatuses.indexOf(test.status);
    const nextIndex = testStatuses.indexOf(nextStatus);
    if (nextIndex !== currentIndex + 1) {
      onToast?.('Tests must follow the configured status sequence.');
      return;
    }
    if (nextStatus === 'Sample Collected' && !test.sampleId) {
      onToast?.('Collect and accept a sample before advancing this test.');
      return;
    }
    if (nextStatus === 'Finalized' && !isPathologist) {
      onToast?.('Only an authorized pathologist can verify and finalize a report.');
      return;
    }
    if (nextStatus === 'Finalized' && !data.reports.some((report) => report.testId === test.id && report.status === 'Awaiting Verification')) {
      onToast?.('Submit a report for verification before finalizing this test.');
      return;
    }
    const next = {
      ...data,
      tests: data.tests.map((item) => item.id === test.id
        ? { ...item, status: nextStatus, startedAt: item.startedAt || new Date().toISOString().slice(0, 10), history: [...item.history, makeDiagnosticHistoryEntry(nextStatus, actor)] }
        : item),
      requests: data.requests.map((item) => item.id === test.requestId
        ? { ...item, status: nextStatus, history: [...item.history, makeDiagnosticHistoryEntry(nextStatus, actor)] }
        : item),
      reports: nextStatus === 'Finalized' ? data.reports.map((report) => report.testId === test.id
        ? { ...report, status: 'Finalized', verificationHistory: [...report.verificationHistory, { action: 'Verified and finalized', actor, date: new Date().toISOString() }] }
        : report) : data.reports,
      patients: nextStatus === 'Finalized' ? data.patients.map((patient) => patient.id === test.patientId ? { ...patient, latestReport: 'Finalized' } : patient) : data.patients,
    };
    commit(next, `${test.id} moved to ${nextStatus}.`);
  };

  const readFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });

  const selectReportFile = async (event, supporting = false) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const allowed = supporting ? files.every((file) => ['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) : files[0].type === 'application/pdf';
    const withinSize = files.every((file) => file.size <= 2 * 1024 * 1024);
    if (!allowed) {
      onToast?.(supporting ? 'Supporting documents must be PDF, JPG, or PNG.' : 'The main report must be a PDF.');
      event.target.value = '';
      return;
    }
    if (!withinSize) {
      onToast?.('Each upload must be 2 MB or smaller in demo mode.');
      event.target.value = '';
      return;
    }
    try {
      if (supporting) {
        const values = await Promise.all(files.map(readFile));
        setReportForm((prev) => ({ ...prev, supportingFiles: values, supportingNames: files.map((file) => file.name) }));
      } else {
        const value = await readFile(files[0]);
        setReportForm((prev) => ({ ...prev, file: value, fileName: files[0].name }));
      }
    } catch (error) {
      console.error('Report upload failed:', error);
      onToast?.(error.message || 'Unable to read the selected document.');
    }
  };

  const resetReportForm = () => setReportForm({ testId: '', date: new Date().toISOString().slice(0, 10), findings: '', observations: '', pathologist: data.settings.pathologist, file: null, supportingFiles: [], fileName: '', supportingNames: [], draftId: '', parentId: '' });

  const saveReport = (status) => {
    const test = data.tests.find((item) => item.id === reportForm.testId);
    if (!test) {
      onToast?.('Select a test before saving a report.');
      return;
    }
    if (!reportForm.findings.trim()) {
      onToast?.('Enter the report findings before saving.');
      return;
    }
    if (status !== 'Draft' && !test.sampleId) {
      onToast?.('Collect and link an accepted sample before submitting a report.');
      return;
    }
    if (status !== 'Draft' && !reportForm.file) {
      onToast?.('Upload the PDF report before submitting it for verification.');
      return;
    }
    const existing = reportForm.draftId ? data.reports.find((report) => report.id === reportForm.draftId) : null;
    const baseVersion = reportForm.parentId
      ? Math.max(...data.reports.filter((report) => report.id === reportForm.parentId || report.parentId === reportForm.parentId).map((report) => report.version || 1), 0)
      : (existing?.version || 0);
    const reportId = existing?.id || createDiagnosticId('RPT', data.reports);
    const patient = data.patients.find((item) => item.id === test.patientId);
    const isAmendment = Boolean(reportForm.parentId);
    const report = {
      id: reportId,
      testId: test.id,
      requestId: test.requestId,
      sampleId: test.sampleId,
      patientId: test.patientId,
      patientName: patient?.name || test.patientName,
      testName: test.name,
      phc: data.requests.find((request) => request.id === test.requestId)?.phc || '',
      date: reportForm.date,
      findings: reportForm.findings.trim(),
      observations: reportForm.observations.trim(),
      pathologist: reportForm.pathologist,
      file: reportForm.file || existing?.file || '',
      fileName: reportForm.fileName || existing?.fileName || '',
      supportingFiles: reportForm.supportingFiles.length ? reportForm.supportingFiles : (existing?.supportingFiles || []),
      supportingNames: reportForm.supportingNames.length ? reportForm.supportingNames : (existing?.supportingNames || []),
      status,
      verificationHistory: [...(existing?.verificationHistory || []), ...(status === 'Draft' ? [] : [{ action: 'Submitted for verification', actor, date: new Date().toISOString() }])],
      version: existing?.version || (isAmendment ? baseVersion + 1 : 1),
      parentId: reportForm.parentId || existing?.parentId || '',
    };
    let updatedReports;
    if (existing) updatedReports = data.reports.map((item) => {
      if (item.id === existing.id) return report;
      if (isAmendment && status !== 'Draft' && item.id === reportForm.parentId) return { ...item, status: 'Amended' };
      return item;
    });
    else if (isAmendment && status !== 'Draft') updatedReports = [
      ...data.reports.map((item) => item.id === reportForm.parentId ? { ...item, status: 'Amended' } : item),
      report,
    ];
    else updatedReports = [...data.reports, report];
    const next = {
      ...data,
      reports: updatedReports,
      patients: status === 'Draft' ? data.patients : data.patients.map((patient) => patient.id === test.patientId ? { ...patient, latestReport: 'Awaiting Verification' } : patient),
      tests: status === 'Draft' ? data.tests : data.tests.map((item) => item.id === test.id
        ? { ...item, status: 'Awaiting Verification', history: [...item.history, makeDiagnosticHistoryEntry('Awaiting Verification', actor, report.id)] }
        : item),
      requests: status === 'Draft' ? data.requests : data.requests.map((item) => item.id === test.requestId
        ? { ...item, status: 'Awaiting Verification', history: [...item.history, makeDiagnosticHistoryEntry('Awaiting Verification', actor, report.id)] }
        : item),
    };
    if (commit(next, status === 'Draft' ? 'Report draft saved.' : 'Report submitted to the authorized pathologist for verification.')) {
      resetReportForm();
    }
  };

  const verifyReport = (report) => {
    if (!isPathologist) {
      onToast?.('Only an authorized pathologist can verify or digitally sign a pathology report.');
      return;
    }
    const test = data.tests.find((item) => item.id === report.testId);
    const next = {
      ...data,
      reports: data.reports.map((item) => item.id === report.id
        ? { ...item, status: 'Finalized', verificationHistory: [...item.verificationHistory, { action: 'Verified and finalized', actor, date: new Date().toISOString() }] }
        : item),
      tests: test ? data.tests.map((item) => item.id === test.id
        ? { ...item, status: 'Finalized', history: [...item.history, makeDiagnosticHistoryEntry('Finalized', actor, report.id)] }
        : item) : data.tests,
      requests: data.requests.map((item) => item.id === report.requestId
        ? { ...item, status: 'Finalized', history: [...item.history, makeDiagnosticHistoryEntry('Finalized', actor, report.id)] }
        : item),
      patients: data.patients.map((item) => item.id === report.patientId ? { ...item, latestReport: 'Finalized' } : item),
    };
    commit(next, 'Report verified and finalized by the authorized pathologist.');
  };

  const handleAppointmentSave = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const patientId = String(values.get('patientId') || '');
    const patient = data.patients.find((item) => item.id === patientId);
    if (!patient) {
      onToast?.('Select a patient from the patient list.');
      return;
    }
    const appointment = {
      id: appointmentForm.editId || createDiagnosticId('APT', data.appointments),
      patientId,
      patientName: patient.name,
      date: String(values.get('date') || ''),
      time: String(values.get('time') || ''),
      testName: String(values.get('testName') || ''),
      phc: String(values.get('phc') || ''),
      status: 'Scheduled',
      history: appointmentForm.editId
        ? [...(data.appointments.find((item) => item.id === appointmentForm.editId)?.history || []), { action: 'Appointment rescheduled', date: new Date().toISOString() }]
        : [{ action: 'Appointment scheduled', date: new Date().toISOString() }],
    };
    const next = {
      ...data,
      appointments: appointmentForm.editId
        ? data.appointments.map((item) => item.id === appointment.id ? appointment : item)
        : [...data.appointments, appointment],
    };
    if (commit(next, `${appointmentForm.editId ? 'Appointment rescheduled' : 'Appointment scheduled'} successfully.`)) closeModal();
  };

  const updateAppointment = (appointment, status, reason = '') => {
    const next = {
      ...data,
      appointments: data.appointments.map((item) => item.id === appointment.id
        ? { ...item, status, history: [...item.history, { action: status === 'Cancelled' ? `Cancelled: ${reason}` : status, date: new Date().toISOString() }] }
        : item),
    };
    commit(next, `${appointment.id} marked ${status.toLowerCase()}.`);
    closeModal();
  };

  const classifyCriticalResult = (alert) => {
    if (!isPathologist) {
      onToast?.('Only an authorized pathologist may classify or confirm a critical diagnostic result.');
      return;
    }
    setModal({ type: 'critical-confirm', record: alert });
  };

  const confirmCriticalResult = (event) => {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') || '').trim();
    if (!reason) return;
    const alert = modal.record;
    const next = {
      ...data,
      alerts: data.alerts.map((item) => item.id === alert.id
        ? { ...item, status: 'Confirmed Critical', description: reason, notifications: [...item.notifications, { recipient: 'Referring Medical Officer', status: 'Sent', date: new Date().toISOString() }, { recipient: 'Assigned Specialist', status: 'Sent', date: new Date().toISOString() }], history: [...item.history, { action: 'Critical result confirmed by authorized pathologist', actor, date: new Date().toISOString(), note: reason }] }
        : item),
    };
    if (commit(next, 'Critical result confirmed; referring Medical Officer and assigned Specialist notified.')) closeModal();
  };

  const escalateAlert = (alert) => {
    const next = {
      ...data,
      alerts: data.alerts.map((item) => item.id === alert.id
        ? { ...item, status: 'Escalated', history: [...item.history, { action: 'Alert escalated to District Medical Office', actor, date: new Date().toISOString() }] }
        : item),
    };
    commit(next, 'Unacknowledged result escalated. Notification delivery is recorded in demo data.');
  };

  const patientRows = useMemo(() => data.patients.filter((patient) => `${patient.id} ${patient.name} ${patient.mobile} ${patient.village} ${patient.mandal} ${patient.phc}`.toLowerCase().includes(patientSearch.toLowerCase())), [data.patients, patientSearch]);
  const filteredRequests = useMemo(() => data.requests
    .filter((request) => requestFilter === 'All statuses' || request.status === requestFilter)
    .filter((request) => `${request.id} ${request.patientId} ${request.patientName} ${request.phc} ${request.doctor} ${request.test} ${request.mandal} ${request.village}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sortNewest ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)), [data.requests, requestFilter, search, sortNewest]);
  const filteredReports = useMemo(() => data.reports
    .filter((report) => reportFilter === 'All statuses' || report.status === reportFilter)
    .filter((report) => reportTypeFilter === 'All test types' || report.testName === reportTypeFilter)
    .filter((report) => reportPhcFilter === 'All PHCs' || report.phc === reportPhcFilter)
    .filter((report) => !reportDateFilter || report.date >= reportDateFilter)
    .filter((report) => `${report.id} ${report.patientId} ${report.patientName} ${report.testName} ${report.phc}`.toLowerCase().includes(reportSearch.toLowerCase())), [data.reports, reportFilter, reportTypeFilter, reportPhcFilter, reportDateFilter, reportSearch]);
  const visibleRequests = filteredRequests.slice((page - 1) * pageSize, page * pageSize);
  const visiblePatients = patientRows.slice((page - 1) * pageSize, page * pageSize);
  const selectedPatient = patientFilter ? data.patients.find((patient) => patient.id === patientFilter) : null;
  const patientRequests = selectedPatient ? data.requests.filter((item) => item.patientId === selectedPatient.id) : [];
  const testForReport = data.tests.find((test) => test.id === reportForm.testId);

  const totalPatients = data.patients.length;
  const pendingRequests = data.requests.filter((request) => ['Requested', 'Accepted', 'Awaiting Collection'].includes(request.status)).length;
  const inProgressTests = data.tests.filter((test) => ['Sample Collected', 'Processing'].includes(test.status)).length;
  const completedReports = data.reports.filter((report) => ['Finalized', 'Amended'].includes(report.status)).length;
  const verificationCount = data.reports.filter((report) => report.status === 'Awaiting Verification').length;
  const requestCountsByPhc = Array.from(new Set(data.requests.map((request) => request.phc))).map((phc) => ({
    label: phc.replace(' PHC', ''),
    count: data.requests.filter((request) => request.phc === phc).length,
  }));
  const monthlyCount = Array.from({ length: 6 }, (_, index) => ({
    label: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'][index],
    count: Math.max(1, data.requests.length - 4 + index),
  }));

  const openAppointment = (appointment = null) => {
    if (appointment) {
      setAppointmentForm({ patientId: appointment.patientId, date: appointment.date, time: appointment.time, testName: appointment.testName, phc: appointment.phc, editId: appointment.id });
    } else {
      setAppointmentForm({ patientId: '', date: '', time: '', testName: '', phc: '', editId: '' });
    }
    setModal({ type: 'appointment-form' });
  };

  const updateProfile = (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = { ...data, settings: { ...data.settings } };
    Object.keys(data.settings).forEach((key) => {
      const value = values.get(key);
      if (value !== null) next.settings[key] = String(value).trim();
    });
    if (commit(next, 'Diagnostic centre profile saved to this browser’s demo storage.')) setSettingsEdit(false);
  };

  const openReportPreview = (report) => setModal({ type: 'report-preview', record: report });

  const editReportDraft = (report) => {
    setReportForm({
      testId: report.testId,
      date: report.date,
      findings: report.findings,
      observations: report.observations,
      pathologist: report.pathologist,
      file: report.file || null,
      supportingFiles: report.supportingFiles || [],
      fileName: report.fileName || '',
      supportingNames: report.supportingNames || [],
      draftId: report.id,
      parentId: report.parentId || '',
    });
    handleNav('Upload Reports');
    onToast?.('Draft loaded. Save changes or submit it for verification.');
  };

  const downloadCsv = (requests = data.requests) => {
    const rows = [
      ['Request ID', 'Patient ID', 'Patient Name', 'Test', 'PHC', 'Status', 'Date'],
      ...requests.map((request) => [request.id, request.patientId, request.patientName, request.test, request.phc, request.status, request.date]),
    ];
    const csv = rows.map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aarogya-diagnostic-demo-analytics.csv';
    link.click();
    URL.revokeObjectURL(url);
    onToast?.('Demo analytics CSV exported.');
  };

  const shareReport = (report) => {
    const next = {
      ...data,
      reports: data.reports.map((item) => item.id === report.id
        ? { ...item, verificationHistory: [...item.verificationHistory, { action: `Shared with ${report.phc}`, actor, date: new Date().toISOString() }] }
        : item),
    };
    commit(next, `Demo report-sharing event recorded for ${report.phc}.`);
  };

  const saveMessage = (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const message = String(values.get('message') || '').trim();
    if (!message) return;
    const next = { ...data, messages: [...(data.messages || []), { id: createDiagnosticId('MSG', data.messages || []), message, recipient: String(values.get('recipient') || ''), actor, date: new Date().toISOString() }] };
    if (commit(next, 'Demo communication saved locally; no external message was sent.')) closeModal();
  };

  const dashboardTable = data.requests.slice(0, 5).map((request) => ({
    ...request,
    patient: <div className="diag-person"><strong>{request.patientName}</strong><small>{request.patientId}</small></div>,
    requested: new Date(`${request.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    statusCell: <StatusBadge>{request.status}</StatusBadge>,
    actionCell: <button type="button" className="diag-text-button" onClick={() => handleRequestAction(request, 'details')}>View</button>,
  }));

  const renderOverview = () => (
    <>
      <PageHeading eyebrow="Laboratory & Diagnostic Management System" title="Diagnostic Centre Dashboard" description="A clear view of referrals, sample flow, and report verification." actions={<span className="diag-demo-label"><i /> DEMO DATA · STORED IN THIS BROWSER</span>} />
      <div className="diag-metrics-grid">
        <MetricCard title="Total Patients" value={totalPatients} note="Demo registry" icon={Users} tone="orange" />
        <MetricCard title="New Test Requests" value={pendingRequests} note="Requires action" icon={ClipboardList} tone="teal" />
        <MetricCard title="Pending Tests" value={data.tests.filter((test) => ['New', 'Accepted', 'Sample Collected'].includes(test.status)).length} note="In queue" icon={FlaskConical} tone="blue" />
        <MetricCard title="Tests In Progress" value={inProgressTests} note="Active work" icon={Activity} tone="green" />
        <MetricCard title="Reports Completed" value={completedReports} note="Verified reports" icon={CheckCircle2} tone="green" />
        <MetricCard title="Awaiting Verification" value={verificationCount} note="Pathologist review" icon={Eye} tone="orange" />
      </div>
      <div className="diag-charts-grid">
        <MiniBars title="Daily diagnostic tests" subtitle="Demo test activity over the past week" labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} values={[3, 5, 2, 6, 4, 7, data.tests.length]} />
        <MiniBars title="Monthly test statistics" subtitle="Demo requests by month" labels={monthlyCount.map((item) => item.label)} values={monthlyCount.map((item) => item.count)} color="#0d9488" />
        <MiniBars title="Test requests by PHC" subtitle="Current demo request count" labels={requestCountsByPhc.map((item) => item.label)} values={requestCountsByPhc.map((item) => item.count)} color="#60a5fa" />
        <DonutBreakdown requests={data.requests} />
      </div>
      <div className="diag-bottom-grid">
        <Panel title="Recent test requests" subtitle="Latest activity in this demo workspace" action={<button type="button" className="diag-text-button" onClick={() => handleNav('Test Requests')}>View all</button>}>
          <Table columns={[
            { key: 'id', label: 'Request ID' },
            { key: 'patient', label: 'Patient' },
            { key: 'test', label: 'Requested test' },
            { key: 'requested', label: 'Date' },
            { key: 'statusCell', label: 'Status' },
            { key: 'actionCell', label: '' },
          ]} rows={dashboardTable} />
        </Panel>
        <Panel title="Pending vs completed reports" subtitle="Report queue overview" className="diag-report-summary">
          <div className="diag-progress-summary">
            <div><span>Awaiting verification</span><strong>{verificationCount}</strong></div>
            <div className="diag-progress-track"><span style={{ width: `${data.reports.length ? Math.min(100, verificationCount / data.reports.length * 100) : 0}%` }} /></div>
            <div><span>Finalized</span><strong>{completedReports}</strong></div>
            <div className="diag-progress-track diag-progress-green"><span style={{ width: `${data.reports.length ? Math.min(100, completedReports / data.reports.length * 100) : 0}%` }} /></div>
          </div>
          <div className="diag-demo-note"><ShieldCheck size={16} /> Pathology reports can only be verified by an authorized pathologist.</div>
        </Panel>
      </div>
    </>
  );

  const renderPatients = () => (
    <>
      <PageHeading eyebrow="Patient registry" title="Patient Records" description="Authorized demo patient profiles and linked diagnostic history." />
      <Panel title="Patient directory" subtitle={`${patientRows.length} demo patient records`}>
        <div className="diag-toolbar">
          <SearchBox value={patientSearch} onChange={(value) => { setPatientSearch(value); setPage(1); }} placeholder="Search patient, ID, village, PHC..." />
        </div>
        <Table columns={[
          { key: 'id', label: 'Patient ID' },
          { key: 'patient', label: 'Patient name', render: (patient) => <button type="button" className="diag-link-button" onClick={() => setModal({ type: 'patient-details', record: patient })}>{patient.name}</button> },
          { key: 'age', label: 'Age' },
          { key: 'gender', label: 'Gender' },
          { key: 'mobile', label: 'Mobile' },
          { key: 'village', label: 'Village' },
          { key: 'mandal', label: 'Mandal' },
          { key: 'phc', label: 'PHC' },
          { key: 'history', label: 'Previous test history' },
          { key: 'latestReport', label: 'Latest report', render: (patient) => <StatusBadge>{patient.latestReport}</StatusBadge> },
        ]} rows={visiblePatients} />
        <Pagination page={page} total={patientRows.length} onPageChange={setPage} />
      </Panel>
      <p className="diag-privacy-note"><ShieldCheck size={15} /> Patient-level details are shown only within the authenticated workspace. All records on this screen are fictional demo data.</p>
    </>
  );

  const renderRequests = () => (
    <>
      <PageHeading eyebrow="Referral intake" title="Test Requests" description="Review, accept, schedule, or return diagnostic requests for clarification." />
      <Panel title="Diagnostic request queue" subtitle={`${filteredRequests.length} demo requests`}>
        <div className="diag-toolbar diag-toolbar-wrap">
          <SearchBox value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search ID, patient, test, PHC, doctor..." />
          <select className="diag-control" aria-label="Filter requests by status" value={requestFilter} onChange={(event) => { setRequestFilter(event.target.value); setPage(1); }}>
            <option>All statuses</option>
            {[...requestStatuses, 'Clarification Requested'].map((status) => <option key={status}>{status}</option>)}
          </select>
          <button type="button" className="diag-secondary-button" onClick={() => setSortNewest((value) => !value)}>
            {sortNewest ? <ArrowDownWideNarrow size={15} /> : <ArrowUpWideNarrow size={15} />} {sortNewest ? 'Newest first' : 'Oldest first'}
          </button>
        </div>
        <Table columns={[
          { key: 'id', label: 'Request ID' },
          { key: 'patient', label: 'Patient', render: (request) => <div className="diag-person"><strong>{request.patientName}</strong><small>{request.patientId} · {request.age} / {request.gender}</small></div> },
          { key: 'location', label: 'Village / Mandal', render: (request) => <div>{request.village}<small className="diag-subcell">{request.mandal}, {request.district}</small></div> },
          { key: 'phc', label: 'PHC / Referring doctor', render: (request) => <div>{request.phc}<small className="diag-subcell">{request.doctor}</small></div> },
          { key: 'test', label: 'Requested test' },
          { key: 'date', label: 'Request date' },
          { key: 'priority', label: 'Priority', render: (request) => <StatusBadge>{request.priority}</StatusBadge> },
          { key: 'status', label: 'Status', render: (request) => <StatusBadge>{request.status}</StatusBadge> },
          { key: 'actions', label: 'Actions', render: (request) => (
            <div className="diag-row-actions">
              <button type="button" title="View details" onClick={() => handleRequestAction(request, 'details')}><Eye size={14} /></button>
              {['Requested', 'Awaiting Collection'].includes(request.status) && <button type="button" title="Accept request" onClick={() => handleRequestAction(request, 'accept')}><Check size={14} /></button>}
              <button type="button" title="Schedule test" onClick={() => handleRequestAction(request, 'schedule')}><CalendarDays size={14} /></button>
              <button type="button" title="Request clarification" onClick={() => handleRequestAction(request, 'clarify')}><Send size={14} /></button>
              {!['Rejected', 'Finalized'].includes(request.status) && <button type="button" title="Reject request" onClick={() => handleRequestAction(request, 'reject')}><X size={14} /></button>}
            </div>
          ) },
        ]} rows={visibleRequests} />
        <Pagination page={page} total={filteredRequests.length} onPageChange={setPage} />
      </Panel>
    </>
  );

  const renderSamples = () => {
    const matchingRequests = data.requests.filter((request) => request.patientId === sampleForm.patientId && !['Rejected', 'Finalized'].includes(request.status));
    const sampleRows = [
      ...data.samples,
      ...data.requests.filter((request) => request.status === 'Awaiting Collection').map((request) => ({
        id: `pending-${request.id}`,
        requestId: request.id,
        patientId: request.patientId,
        patientName: request.patientName,
        type: 'Awaiting collection',
        collectedAt: '',
        technician: 'Unassigned',
        condition: 'Awaiting patient visit',
        status: 'Awaiting Collection',
        isPendingRequest: true,
      })),
    ];
    return (
      <>
        <PageHeading eyebrow="Specimen tracking" title="Sample Collection" description="Register and track samples linked to an existing doctor-ordered diagnostic request." />
        <div className="diag-two-columns">
          <Panel title="Register a sample" subtitle="Biopsy and histopathology collection is available when doctor-ordered.">
            <form className="diag-form-grid" onSubmit={handleCollectSample}>
              <label className="diag-field diag-field-full">Search patient by Patient ID
                <input className="diag-control" list="diag-patient-ids" value={sampleForm.patientId} onChange={(event) => { setSampleForm((prev) => ({ ...prev, patientId: event.target.value, requestId: '' })); setPatientFilter(event.target.value); }} placeholder="ADP-2026-0046" required />
                <datalist id="diag-patient-ids">{data.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.name}</option>)}</datalist>
              </label>
              {selectedPatient && <div className="diag-inline-info"><UserRound size={15} /> {selectedPatient.name} · {selectedPatient.village}, {selectedPatient.mandal}</div>}
              <label className="diag-field diag-field-full">Diagnostic request
                <select className="diag-control" value={sampleForm.requestId} onChange={(event) => setSampleForm((prev) => ({ ...prev, requestId: event.target.value }))} required>
                  <option value="">Select an active request</option>
                  {matchingRequests.map((request) => <option key={request.id} value={request.id}>{request.id} · {request.test}</option>)}
                </select>
              </label>
              <label className="diag-field">Sample type
                <select className="diag-control" value={sampleForm.type} onChange={(event) => setSampleForm((prev) => ({ ...prev, type: event.target.value }))}>
                  <option>Oral lesion biopsy</option><option>Histopathology tissue</option><option>Histopathology slide</option><option>Oral brush sample</option><option>Blood sample</option>
                </select>
              </label>
              <label className="diag-field">Collection date and time
                <input className="diag-control" type="datetime-local" value={sampleForm.collectedAt} onChange={(event) => setSampleForm((prev) => ({ ...prev, collectedAt: event.target.value }))} />
              </label>
              <label className="diag-field">Technician
                <input className="diag-control" value={actor} readOnly />
              </label>
              <label className="diag-field">Sample condition
                <input className="diag-control" value={sampleForm.condition} onChange={(event) => setSampleForm((prev) => ({ ...prev, condition: event.target.value }))} required />
              </label>
              <label className="diag-field diag-field-full diag-checkbox">
                <input type="checkbox" checked={sampleForm.accepted} onChange={(event) => setSampleForm((prev) => ({ ...prev, accepted: event.target.checked }))} />
                Sample accepted for processing
              </label>
              {!sampleForm.accepted && <label className="diag-field diag-field-full">Rejection reason (required)
                <textarea className="diag-control" rows="3" value={sampleForm.rejectionReason} onChange={(event) => setSampleForm((prev) => ({ ...prev, rejectionReason: event.target.value }))} required />
              </label>}
              <div className="diag-form-actions diag-field-full"><button type="submit" className="diag-primary-button"><Plus size={16} /> Generate Sample ID &amp; Save</button></div>
            </form>
          </Panel>
          <Panel title="Sample status guide" subtitle="Each transition is retained in the sample history.">
            <div className="diag-workflow">{['Awaiting Collection', 'Collected', 'Accepted', 'Processing', 'Completed'].map((status, index) => <div key={status}><span>{index + 1}</span><strong>{status}</strong></div>)}</div>
            <div className="diag-warning-note"><AlertTriangle size={16} /> Rejected samples require a reason and are returned for recollection. AI screening predictions are not diagnostic findings.</div>
          </Panel>
        </div>
        <Panel title="Sample register" subtitle={`${data.samples.length} demo samples`}>
          <Table columns={[
            { key: 'id', label: 'Sample ID' }, { key: 'patientId', label: 'Patient ID' }, { key: 'patientName', label: 'Patient' }, { key: 'requestId', label: 'Request' }, { key: 'type', label: 'Sample type' }, { key: 'collectedAt', label: 'Collected' }, { key: 'technician', label: 'Technician' }, { key: 'condition', label: 'Condition' }, { key: 'status', label: 'Status', render: (sample) => <StatusBadge>{sample.status}</StatusBadge> },
            { key: 'actions', label: 'Actions', render: (sample) => {
              if (sample.isPendingRequest) {
                return <button type="button" className="diag-text-button" onClick={() => {
                  setSampleForm((prev) => ({ ...prev, patientId: sample.patientId, requestId: sample.requestId }));
                  setPatientFilter(sample.patientId);
                  onToast?.(`Collection form loaded for ${sample.requestId}.`);
                }}>Start collection</button>;
              }
              if (['Accepted', 'Collected'].includes(sample.status)) {
                return <button type="button" className="diag-text-button" onClick={() => {
                  const next = { ...data, samples: data.samples.map((item) => item.id === sample.id ? { ...item, status: 'Processing', history: [...item.history, makeDiagnosticHistoryEntry('Processing', actor)] } : item) };
                  commit(next, `${sample.id} moved to processing.`);
                }}>Start processing</button>;
              }
              if (sample.status === 'Processing') {
                return <button type="button" className="diag-text-button" onClick={() => {
                  const next = { ...data, samples: data.samples.map((item) => item.id === sample.id ? { ...item, status: 'Completed', history: [...item.history, makeDiagnosticHistoryEntry('Completed', actor)] } : item) };
                  commit(next, `${sample.id} marked completed.`);
                }}>Mark completed</button>;
              }
              return '—';
            } },
          ]} rows={sampleRows} />
        </Panel>
      </>
    );
  };

  const renderTests = () => (
    <>
      <PageHeading eyebrow="Laboratory workflow" title="Laboratory Tests" description="Progress tests through the defined status workflow with a complete status history." />
      <Panel title="Active laboratory work" subtitle="Authorized lab staff can advance each test one step at a time.">
        <Table columns={[
          { key: 'id', label: 'Test ID' }, { key: 'patientId', label: 'Patient ID' }, { key: 'sampleId', label: 'Sample ID' }, { key: 'name', label: 'Test name' }, { key: 'doctor', label: 'Referring doctor' }, { key: 'collectedAt', label: 'Collection date' }, { key: 'technician', label: 'Technician' }, { key: 'startedAt', label: 'Start date' },
          { key: 'status', label: 'Status', render: (test) => <StatusBadge>{test.status}</StatusBadge> },
          { key: 'next', label: 'Progress', render: (test) => {
            const nextStatus = testStatuses[testStatuses.indexOf(test.status) + 1];
            const blocked = !nextStatus || (nextStatus === 'Finalized' && !isPathologist);
            return blocked ? <span className="diag-muted">{test.status === 'Finalized' ? 'Finalized' : isPathologist ? 'No next step' : 'Pathologist only'}</span> : <button type="button" className="diag-secondary-button diag-compact-button" onClick={() => advanceTest(test, nextStatus)}>Move to {nextStatus}</button>;
          } },
          { key: 'historyAction', label: 'History', render: (test) => <button type="button" className="diag-text-button" onClick={() => setModal({ type: 'history', title: `Status history · ${test.id}`, entries: test.history })}>View history</button> },
        ]} rows={data.tests} />
      </Panel>
      <div className="diag-workflow-strip">{testStatuses.map((status, index) => <div key={status} className="diag-workflow-step"><span>{index + 1}</span><strong>{status}</strong>{index < testStatuses.length - 1 && <i />}</div>)}</div>
    </>
  );

  const renderUpload = () => (
    <>
      <PageHeading eyebrow="Report authoring" title="Upload Reports" description="Connect each report to its patient, sample, and diagnostic test. Uploading is not the same as verification." />
      <div className="diag-two-columns diag-upload-layout">
        <Panel title="Diagnostic report" subtitle="PDFs are limited to 2 MB in this browser demo.">
          <form className="diag-form-grid" onSubmit={(event) => { event.preventDefault(); saveReport('Draft'); }}>
            <label className="diag-field">Patient ID
              <select className="diag-control" value={testForReport?.patientId || ''} onChange={(event) => {
                const test = data.tests.find((item) => item.patientId === event.target.value);
                setReportForm((prev) => ({ ...prev, testId: test?.id || '' }));
              }}>
                <option value="">Select patient</option>
                {data.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.id} · {patient.name}</option>)}
              </select>
            </label>
            <label className="diag-field">Test ID
              <select className="diag-control" value={reportForm.testId} onChange={(event) => setReportForm((prev) => ({ ...prev, testId: event.target.value }))} required>
                <option value="">Select test</option>
                {data.tests.filter((test) => !['Finalized'].includes(test.status)).map((test) => <option key={test.id} value={test.id}>{test.id} · {test.name}</option>)}
              </select>
            </label>
            <label className="diag-field">Sample ID
              <input className="diag-control" value={testForReport?.sampleId || ''} readOnly placeholder="Linked from selected test" />
            </label>
            <label className="diag-field">Test name
              <input className="diag-control" value={testForReport?.name || ''} readOnly placeholder="Linked from selected test" />
            </label>
            <label className="diag-field">Report date
              <input className="diag-control" type="date" value={reportForm.date} onChange={(event) => setReportForm((prev) => ({ ...prev, date: event.target.value }))} required />
            </label>
            <label className="diag-field">Assigned pathologist
              <input className="diag-control" value={reportForm.pathologist} readOnly required />
            </label>
            <label className="diag-field diag-field-full">Findings
              <textarea className="diag-control" rows="4" value={reportForm.findings} onChange={(event) => setReportForm((prev) => ({ ...prev, findings: event.target.value }))} required />
            </label>
            <label className="diag-field diag-field-full">Clinical observations
              <textarea className="diag-control" rows="3" value={reportForm.observations} onChange={(event) => setReportForm((prev) => ({ ...prev, observations: event.target.value }))} />
            </label>
            <label className="diag-upload-control diag-field-full"><Upload size={19} /><strong>{reportForm.fileName || 'Upload PDF report'}</strong><span>PDF only · maximum 2 MB</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => selectReportFile(event)} /></label>
            <label className="diag-upload-control diag-field-full"><FileText size={19} /><strong>{reportForm.supportingNames.join(', ') || 'Upload supporting documents'}</strong><span>PDF, JPG, or PNG · maximum 2 MB each</span><input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" multiple onChange={(event) => selectReportFile(event, true)} /></label>
            <div className="diag-form-actions diag-field-full">
              <button type="button" className="diag-secondary-button" onClick={() => saveReport('Draft')}>Save Draft</button>
              <button type="button" className="diag-secondary-button" onClick={() => setModal({ type: 'report-draft-preview' })}><Eye size={15} /> Preview Report</button>
              <button type="button" className="diag-primary-button" onClick={() => saveReport('Awaiting Verification')}>Submit for Verification</button>
              <button type="button" className="diag-text-button" onClick={resetReportForm}>Cancel</button>
            </div>
          </form>
        </Panel>
        <div className="diag-side-stack">
          <Panel title="Verification controls" subtitle="Role-based report signing">
            <div className="diag-access-card"><ShieldCheck size={18} /><div><strong>{isPathologist ? 'Authorized Pathologist' : 'Laboratory Staff'}</strong><span>{isPathologist ? 'Verification and finalization are enabled for this role.' : 'You can upload and submit reports. Verification and digital signature are restricted to an authorized pathologist.'}</span></div></div>
          </Panel>
          <Panel title="Recent reports" subtitle="Saved reports in this demo">
            <div className="diag-compact-list">{data.reports.slice(-4).reverse().map((report) => <button type="button" key={report.id} onClick={() => openReportPreview(report)}><FileText size={15} /><span><strong>{report.patientName}</strong><small>{report.id} · {report.testName}</small></span><StatusBadge>{report.status}</StatusBadge></button>)}</div>
          </Panel>
        </div>
      </div>
    </>
  );

  const renderReports = () => (
    <>
      <PageHeading eyebrow="Report archive" title="Report Management" description="Search reports, inspect verification history, and share finalized records with referring PHCs." />
      <Panel title="Diagnostic report register" subtitle={`${filteredReports.length} reports in demo storage`}>
        <div className="diag-toolbar diag-toolbar-wrap">
          <SearchBox value={reportSearch} onChange={setReportSearch} placeholder="Search patient ID, report, PHC..." />
          <select className="diag-control" value={reportFilter} onChange={(event) => setReportFilter(event.target.value)} aria-label="Filter reports by status">{reportStatuses.map((status) => <option key={status}>{status}</option>)}</select>
          <select className="diag-control" value={reportTypeFilter} onChange={(event) => setReportTypeFilter(event.target.value)} aria-label="Filter reports by test type"><option>All test types</option>{Array.from(new Set(data.reports.map((report) => report.testName))).map((name) => <option key={name}>{name}</option>)}</select>
          <select className="diag-control" value={reportPhcFilter} onChange={(event) => setReportPhcFilter(event.target.value)} aria-label="Filter reports by PHC"><option>All PHCs</option>{Array.from(new Set(data.reports.map((report) => report.phc))).map((phc) => <option key={phc}>{phc}</option>)}</select>
          <input className="diag-control" type="date" value={reportDateFilter} aria-label="Filter reports from date" onChange={(event) => setReportDateFilter(event.target.value)} />
        </div>
        <Table columns={[
          { key: 'id', label: 'Report ID', render: (report) => <div>{report.id}<small className="diag-subcell">Version {report.version || 1}</small></div> }, { key: 'patient', label: 'Patient', render: (report) => <div>{report.patientName}<small className="diag-subcell">{report.patientId}</small></div> }, { key: 'testName', label: 'Test type' }, { key: 'phc', label: 'PHC' }, { key: 'date', label: 'Report date' }, { key: 'pathologist', label: 'Assigned pathologist' }, { key: 'status', label: 'Status', render: (report) => <StatusBadge>{report.status}</StatusBadge> },
          { key: 'actions', label: 'Actions', render: (report) => <div className="diag-row-actions">
            <button type="button" title="View report" onClick={() => openReportPreview(report)}><Eye size={14} /></button>
            <button type="button" title="Download PDF" disabled={!report.file} onClick={() => { const link = document.createElement('a'); link.href = report.file; link.download = report.fileName || `${report.id}.pdf`; link.click(); }}><Download size={14} /></button>
            <button type="button" title="Verification history" onClick={() => setModal({ type: 'history', title: `Verification history · ${report.id}`, entries: report.verificationHistory })}><History size={14} /></button>
            <button type="button" title="Version history" onClick={() => {
              const rootId = report.parentId || report.id;
              const versions = data.reports.filter((item) => item.id === rootId || item.parentId === rootId).sort((a, b) => (a.version || 1) - (b.version || 1));
              setModal({ type: 'history', title: `Version history · ${rootId}`, entries: versions.map((item) => ({ action: `Version ${item.version || 1} · ${item.status}`, actor: item.pathologist, date: item.date, note: item.findings })) });
            }}><ClipboardList size={14} /></button>
            <button type="button" title="Share with referring doctor" onClick={() => shareReport(report)}><Send size={14} /></button>
            {report.status === 'Draft' && <button type="button" title="Edit draft" onClick={() => editReportDraft(report)}><FileText size={14} /></button>}
            {report.status === 'Awaiting Verification' && isPathologist && <button type="button" title="Verify and finalize report" onClick={() => verifyReport(report)}><ShieldCheck size={14} /></button>}
            {isPathologist && <button type="button" title="Amend report" onClick={() => {
              setReportForm({ testId: report.testId, date: report.date, findings: report.findings, observations: report.observations, pathologist: report.pathologist, file: report.file || null, supportingFiles: report.supportingFiles || [], supportingNames: report.supportingNames || [], fileName: report.fileName || '', draftId: '', parentId: report.parentId || report.id });
              handleNav('Upload Reports');
              onToast?.('Enter a new report version, then submit it for verification.');
            }}><Plus size={14} /></button>}
          </div> },
        ]} rows={filteredReports} />
      </Panel>
    </>
  );

  const renderCritical = () => (
    <>
      <PageHeading eyebrow="Clinical safety" title="Critical Results" description="Critical classifications must be confirmed by an authorized professional. AI screening predictions are never treated as confirmed diagnostic results." />
      {!isPathologist && <div className="diag-warning-note diag-role-warning"><ShieldCheck size={16} /> You can view alert history. Only an authorized pathologist may confirm a critical result.</div>}
      <div className="diag-critical-list">{data.alerts.map((alert) => (
        <Panel key={alert.id} className={alert.status === 'Confirmed Critical' ? 'diag-critical-panel' : ''}>
          <div className="diag-critical-head"><span className="diag-critical-icon"><AlertTriangle size={19} /></span><div><strong>{alert.id} · {alert.patientName}</strong><span>{alert.patientId} · {alert.testId}</span></div><StatusBadge>{alert.status}</StatusBadge></div>
          <p>{alert.description}</p>
          <div className="diag-alert-meta"><span><Bell size={14} /> Notifications: {alert.notifications.length ? alert.notifications.map((item) => `${item.recipient} — ${item.status}`).join(' · ') : 'Not sent'}</span><span><History size={14} /> {alert.history.length} history events</span></div>
          <div className="diag-form-actions">
            {alert.status === 'Review Requested' && isPathologist && <button type="button" className="diag-danger-button" onClick={() => classifyCriticalResult(alert)}>Confirm critical result</button>}
            {alert.status === 'Confirmed Critical' && <><button type="button" className="diag-secondary-button" onClick={() => acknowledgeAlert(alert)}>Record acknowledgment</button><button type="button" className="diag-secondary-button" onClick={() => escalateAlert(alert)}>Escalate unacknowledged alert</button></>}
            <button type="button" className="diag-text-button" onClick={() => setModal({ type: 'history', title: `Alert history · ${alert.id}`, entries: alert.history })}>View alert history</button>
          </div>
        </Panel>
      ))}</div>
    </>
  );

  const renderAppointments = () => (
    <>
      <PageHeading eyebrow="Scheduling" title="Appointments" description="Schedule, reschedule, cancel, and track patient arrival for diagnostic services." actions={<button type="button" className="diag-primary-button" onClick={() => openAppointment()}><Plus size={16} /> Schedule appointment</button>} />
      <Panel title="Diagnostic appointments" subtitle={`${data.appointments.length} appointments`}>
        <Table columns={[
          { key: 'id', label: 'Appointment ID' }, { key: 'patient', label: 'Patient', render: (appointment) => <div>{appointment.patientName}<small className="diag-subcell">{appointment.patientId}</small></div> }, { key: 'date', label: 'Date' }, { key: 'time', label: 'Time' }, { key: 'testName', label: 'Test' }, { key: 'phc', label: 'Referring PHC' }, { key: 'status', label: 'Status', render: (appointment) => <StatusBadge>{appointment.status}</StatusBadge> },
          { key: 'actions', label: 'Actions', render: (appointment) => <div className="diag-row-actions"><button type="button" title="Reschedule" onClick={() => openAppointment(appointment)}><CalendarDays size={14} /></button>{appointment.status === 'Scheduled' && <button type="button" title="Mark arrived" onClick={() => updateAppointment(appointment, 'Arrived')}><Check size={14} /></button>}{appointment.status !== 'Completed' && appointment.status !== 'Cancelled' && <button type="button" title="Mark test completed" onClick={() => updateAppointment(appointment, 'Completed')}><CheckCircle2 size={14} /></button>}{appointment.status === 'Scheduled' && <button type="button" title="Cancel appointment" onClick={() => setModal({ type: 'appointment-cancel', record: appointment })}><X size={14} /></button>}</div> },
        ]} rows={data.appointments} />
      </Panel>
    </>
  );

  const renderConnections = () => {
    const facilities = Array.from(new Set(data.requests.map((request) => request.phc))).map((phc) => {
      const requests = data.requests.filter((request) => request.phc === phc);
      return { id: phc, phc, location: requests[0]?.village || 'Paderu', mandal: requests[0]?.mandal || 'Paderu', doctor: requests[0]?.doctor || 'Referring Medical Officer', total: requests.length, completed: requests.filter((request) => ['Completed', 'Finalized'].includes(request.status)).length, pending: requests.filter((request) => !['Completed', 'Finalized', 'Rejected'].includes(request.status)).length };
    });
    return (
      <>
        <PageHeading eyebrow="Care network" title="PHC & Doctor Connections" description="Connected referral facilities and clinician communication (demo activity only)." />
        <Panel title="Connected PHCs" subtitle="PHC referral volume and case status">
          <Table columns={[
            { key: 'phc', label: 'PHC name' }, { key: 'location', label: 'Location' }, { key: 'mandal', label: 'Mandal' }, { key: 'doctor', label: 'Referring Medical Officer' }, { key: 'specialist', label: 'Assigned specialist', render: () => 'Dr. Ananya Varma' }, { key: 'total', label: 'Total requests' }, { key: 'completed', label: 'Completed' }, { key: 'pending', label: 'Pending' }, { key: 'actions', label: 'Secure communication', render: (facility) => <button type="button" className="diag-secondary-button diag-compact-button" onClick={() => setModal({ type: 'connection-message', record: facility })}><Send size={14} /> Message</button> },
          ]} rows={facilities} />
        </Panel>
        <div className="diag-demo-note"><ShieldCheck size={16} /> Communication and report-sharing actions in this demo are recorded in browser storage only. No external message is sent.</div>
      </>
    );
  };

  const renderAnalytics = () => {
    const inRange = (date) => Boolean(date) && (!analyticsFrom || date >= analyticsFrom) && (!analyticsTo || date <= analyticsTo);
    const analyticsRequests = data.requests.filter((request) => inRange(request.date));
    const analyticsTests = data.tests.filter((test) => inRange(test.startedAt || data.requests.find((request) => request.id === test.requestId)?.date));
    const analyticsSamples = data.samples.filter((sample) => inRange((sample.collectedAt || '').slice(0, 10)));
    const analyticsReports = data.reports.filter((report) => inRange(report.date));
    const completedTests = analyticsTests.filter((test) => ['Completed', 'Awaiting Verification', 'Finalized'].includes(test.status)).length;
    const rejectedSamples = analyticsSamples.filter((sample) => sample.status === 'Rejected').length;
    const waitingReports = analyticsReports.filter((report) => report.status === 'Awaiting Verification').length;
    const analyticsPhcs = Array.from(new Set(analyticsRequests.map((request) => request.phc))).map((phc) => ({ label: phc.replace(' PHC', ''), count: analyticsRequests.filter((request) => request.phc === phc).length }));
    const analyticsMandals = Array.from(new Set(analyticsRequests.map((request) => request.mandal))).map((mandal) => ({ label: mandal.slice(0, 9), count: analyticsRequests.filter((request) => request.mandal === mandal).length }));
    const analyticsMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((label, index) => ({ label, count: analyticsRequests.filter((request) => new Date(`${request.date}T00:00:00`).getMonth() === index).length }));
    return (
      <>
        <PageHeading eyebrow="Operations" title="Analytics & Reports" description="Operational reporting derived from this demo dataset." actions={<div className="diag-analytics-filters"><label>From<input className="diag-control" type="date" value={analyticsFrom} max={analyticsTo || undefined} onChange={(event) => setAnalyticsFrom(event.target.value)} /></label><label>To<input className="diag-control" type="date" value={analyticsTo} min={analyticsFrom || undefined} onChange={(event) => setAnalyticsTo(event.target.value)} /></label><button type="button" className="diag-secondary-button" disabled={!isPathologist} title={isPathologist ? 'Export authorized report' : 'Pathologist authorization required'} onClick={() => downloadCsv(analyticsRequests)}><Download size={15} /> Export CSV</button></div>} />
        <div className="diag-metrics-grid diag-analytics-metrics">
          <MetricCard title="Diagnostic requests" value={analyticsRequests.length} note="Demo records" icon={ClipboardList} tone="orange" />
          <MetricCard title="Completed tests" value={completedTests} note="Through verification" icon={CheckCircle2} tone="green" />
          <MetricCard title="Pending investigations" value={analyticsRequests.filter((request) => !['Completed', 'Finalized', 'Rejected'].includes(request.status)).length} note="Open requests" icon={Microscope} tone="blue" />
          <MetricCard title="Rejected samples" value={rejectedSamples} note="Recollection needed" icon={AlertTriangle} tone="orange" />
          <MetricCard title="Avg turnaround time" value="2.4 days" note="Demo estimate" icon={Activity} tone="teal" />
          <MetricCard title="Reports awaiting verification" value={waitingReports} note="Pathologist queue" icon={Eye} tone="blue" />
        </div>
        <div className="diag-charts-grid">
          <MiniBars title="PHC-wise test statistics" subtitle="Requests by referring facility" labels={analyticsPhcs.map((item) => item.label)} values={analyticsPhcs.map((item) => item.count)} />
          <MiniBars title="Mandal-wise activity" subtitle="Requests by mandal" labels={analyticsMandals.map((item) => item.label)} values={analyticsMandals.map((item) => item.count)} color="#0d9488" />
          <MiniBars title="Monthly diagnostic activity" subtitle="Demo activity Jan–Jun" labels={analyticsMonths.map((item) => item.label)} values={analyticsMonths.map((item) => item.count)} color="#60a5fa" />
          <DonutBreakdown requests={analyticsRequests} />
        </div>
        <p className="diag-privacy-note"><ShieldCheck size={15} /> Export is a browser-generated demo CSV. It does not contain real patient data.</p>
      </>
    );
  };

  const renderSettings = (profileOnly = false) => (
    <>
      <PageHeading eyebrow={profileOnly ? 'Account profile' : 'Centre configuration'} title={profileOnly ? 'Profile' : 'Settings'} description={profileOnly ? 'Review staff and authorized pathologist details.' : 'Manage diagnostic centre, staff, security, and notification preferences.'} actions={!settingsEdit && <button type="button" className="diag-secondary-button" onClick={() => setSettingsEdit(true)}>Edit Profile</button>} />
      <Panel title={profileOnly ? 'Signed-in staff profile' : 'Diagnostic centre profile'} subtitle="Changes are saved to this browser’s demo storage.">
        <form key={settingsEdit ? 'editing' : JSON.stringify(data.settings)} className="diag-form-grid diag-settings-form" onSubmit={updateProfile}>
          {[
            ['centreName', 'Diagnostic centre name'], ['centreId', 'Centre ID'], ['address', 'Address'], ['district', 'District'], ['mandal', 'Mandal'], ['contact', 'Contact number'], ['email', 'Email'], ['staff', 'Staff details'], ['pathologist', 'Authorized pathologist details'], ['notifications', 'Notification preferences'],
          ].map(([key, label]) => (
            <label className="diag-field" key={key}>{label}<input className="diag-control" name={key} defaultValue={data.settings[key]} readOnly={!settingsEdit} /></label>
          ))}
          <label className="diag-field">Account security<input className="diag-control" value={isPathologist ? 'Authorized pathologist access' : 'Laboratory staff access'} readOnly /></label>
          {settingsEdit && <div className="diag-form-actions diag-field-full"><button type="submit" className="diag-primary-button">Save Changes</button><button type="button" className="diag-secondary-button" onClick={() => setSettingsEdit(false)}>Cancel</button></div>}
        </form>
      </Panel>
      <Panel title="Role and access" subtitle="Report verification and critical result classification require the pathologist role.">
        <div className="diag-access-card"><ShieldCheck size={20} /><div><strong>{roleName}</strong><span>{isPathologist ? 'This account may review, verify, and finalize reports and confirm critical results.' : 'This account may manage requests, samples, tests, and upload reports; it cannot verify/sign reports or confirm clinical critical findings.'}</span></div></div>
      </Panel>
    </>
  );

  const content = activeNav === 'Dashboard' ? renderOverview()
    : activeNav === 'Patient Records' ? renderPatients()
      : activeNav === 'Test Requests' ? renderRequests()
        : activeNav === 'Sample Collection' ? renderSamples()
          : activeNav === 'Laboratory Tests' ? renderTests()
            : activeNav === 'Upload Reports' ? renderUpload()
              : activeNav === 'Report Management' ? renderReports()
                : activeNav === 'Critical Results' ? renderCritical()
                  : activeNav === 'Appointments' ? renderAppointments()
                    : activeNav === 'PHC & Doctor Connections' ? renderConnections()
                      : activeNav === 'Analytics & Reports' ? renderAnalytics()
                        : activeNav === 'Profile' ? renderSettings(true)
                          : renderSettings(false);

  return (
    <div className="dashboard-root diag-dashboard-root">
      <div className="dashboard-watermark-bg" aria-hidden="true"><img src="/caduceus-watermark.png" alt="" className="watermark-img" /></div>
      <DashboardNavbar
        dashboardTitle="Diagnostic Centre Dashboard"
        userName={user?.name || 'Lakshmi N. Rao'}
        userRole={roleName}
        userRegId={user?.regId || 'LAB-ASR-001'}
        userFacility={user?.facility || data.settings.centreName}
        userMandal={user?.mandal || data.settings.mandal}
        userAvatar={user?.avatar || ''}
        demoMode={demoMode}
        notificationCount={data.alerts.filter((alert) => alert.status === 'Confirmed Critical').length}
        onSwitchDashboard={onSwitchDashboard}
        onChangePassword={onChangePassword}
        onLogout={onLogout}
      />
      <div className="dash-main-layout full-display">
        <div className="dash-top-menu-bar">
          <Sidebar activeNav={activeNav} onNavSelect={handleNav} isMenuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} menuTitle="Diagnostic Centre Navigation" customItems={menuItems} />
          <span className="diag-layout-context"><MapPin size={14} /> {user?.facility || data.settings.centreName}<span className="diag-inline-demo-label">DEMO DATA</span></span>
        </div>
        <main className="dash-content-canvas diag-content-canvas">
          <div className="diag-content-column">{content}</div>
        </main>
      </div>
      <footer className="dash-bottom-footer"><div className="footer-swoosh" /><span>© 2026 <strong>Aarogya Drishti</strong> Diagnostic Centre · Demo workspace</span><span><ShieldCheck size={12} /> Role-based clinical review</span></footer>
      {modal && (
        <div className="dash-modal-backdrop diag-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
          <section className="dash-modal diag-modal" role="dialog" aria-modal="true" aria-labelledby="diag-modal-title">
            <div className="diag-modal-heading">
              <div><span className="diag-eyebrow">Diagnostic Centre</span><h2 id="diag-modal-title">{modal.title || ({
                'request-details': 'Diagnostic request details',
                'request-reject': 'Reject request',
                'request-clarification': 'Request clarification',
                'patient-details': 'Patient record',
                'report-preview': 'Diagnostic report preview',
                'report-draft-preview': 'Report preview',
                'appointment-form': appointmentForm.editId ? 'Reschedule appointment' : 'Schedule appointment',
                'appointment-cancel': 'Cancel appointment',
                'critical-confirm': 'Confirm critical result',
                'critical-ack': 'Record alert acknowledgment',
                'connection-message': 'Secure PHC communication',
              }[modal.type] || 'Record history')}</h2></div>
              <button type="button" className="diag-icon-button" onClick={closeModal} aria-label="Close dialog"><X size={18} /></button>
            </div>
            {modal.type === 'request-details' && <RequestDetails request={modal.record} onViewHistory={() => setModal({ type: 'history', title: `Request history · ${modal.record.id}`, entries: modal.record.history })} />}
            {modal.type === 'patient-details' && <PatientDetails patient={modal.record} data={data} />}
            {modal.type === 'request-reject' && <form className="diag-modal-body" onSubmit={(event) => saveRequestReason(event, 'Rejected')}><p>Rejecting <strong>{modal.record.id}</strong> for {modal.record.patientName}. A reason is required and retained in request history.</p><label className="diag-field">Rejection reason<textarea className="diag-control" name="reason" rows="4" required autoFocus /></label><ModalActions onCancel={closeModal} submit="Reject request" danger /></form>}
            {modal.type === 'request-clarification' && <form className="diag-modal-body" onSubmit={(event) => saveRequestReason(event, 'Clarification Requested')}><p>Send a clarification request for <strong>{modal.record.id}</strong>. The request history will record the reason.</p><label className="diag-field">Clarification needed<textarea className="diag-control" name="reason" rows="4" required autoFocus /></label><ModalActions onCancel={closeModal} submit="Request clarification" /></form>}
            {modal.type === 'history' && <HistoryList entries={modal.entries || []} />}
            {modal.type === 'report-preview' && <ReportPreview report={modal.record} />}
            {modal.type === 'report-draft-preview' && <ReportPreview report={{ ...reportForm, patientId: testForReport?.patientId, sampleId: testForReport?.sampleId, testName: testForReport?.name, patientName: data.patients.find((patient) => patient.id === testForReport?.patientId)?.name, date: reportForm.date, status: 'Preview (not saved)' }} />}
            {modal.type === 'appointment-form' && <form className="diag-modal-body diag-form-grid" onSubmit={handleAppointmentSave}>
              <label className="diag-field diag-field-full">Patient
                <select className="diag-control" name="patientId" value={appointmentForm.patientId} onChange={(event) => setAppointmentForm((prev) => ({ ...prev, patientId: event.target.value }))} required><option value="">Select patient</option>{data.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.id} · {patient.name}</option>)}</select>
              </label>
              <label className="diag-field">Date<input className="diag-control" name="date" type="date" value={appointmentForm.date} onChange={(event) => setAppointmentForm((prev) => ({ ...prev, date: event.target.value }))} required /></label>
              <label className="diag-field">Time<input className="diag-control" name="time" type="time" value={appointmentForm.time} onChange={(event) => setAppointmentForm((prev) => ({ ...prev, time: event.target.value }))} required /></label>
              <label className="diag-field">Test name<input className="diag-control" name="testName" value={appointmentForm.testName} onChange={(event) => setAppointmentForm((prev) => ({ ...prev, testName: event.target.value }))} required /></label>
              <label className="diag-field">Referring PHC<input className="diag-control" name="phc" value={appointmentForm.phc} onChange={(event) => setAppointmentForm((prev) => ({ ...prev, phc: event.target.value }))} required /></label>
              <ModalActions onCancel={closeModal} submit="Save appointment" />
            </form>}
            {modal.type === 'appointment-cancel' && <form className="diag-modal-body" onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get('reason') || '').trim(); if (reason) updateAppointment(modal.record, 'Cancelled', reason); }}><p>Cancel appointment <strong>{modal.record.id}</strong>. A reason is required.</p><label className="diag-field">Cancellation reason<textarea className="diag-control" name="reason" rows="3" required /></label><ModalActions onCancel={closeModal} submit="Cancel appointment" danger /></form>}
            {modal.type === 'critical-confirm' && <form className="diag-modal-body" onSubmit={confirmCriticalResult}><div className="diag-warning-note"><AlertTriangle size={16} /> Confirm only after reviewing diagnostic evidence. This will notify the referring Medical Officer and assigned Specialist.</div><label className="diag-field">Clinical basis for critical classification<textarea className="diag-control" name="reason" rows="4" required /></label><ModalActions onCancel={closeModal} submit="Confirm and notify" danger /></form>}
            {modal.type === 'critical-ack' && <form className="diag-modal-body" onSubmit={recordAlertAcknowledgment}><p>Record an acknowledgment from the clinician who received alert <strong>{modal.record.id}</strong>.</p><label className="diag-field">Acknowledging clinician<select className="diag-control" name="recipient" required><option value="">Select recipient</option>{modal.record.notifications.filter((item) => item.status !== 'Acknowledged').map((item) => <option key={item.recipient}>{item.recipient}</option>)}</select></label><ModalActions onCancel={closeModal} submit="Record acknowledgment" /></form>}
            {modal.type === 'connection-message' && <form className="diag-modal-body" onSubmit={saveMessage}><p>Demo-only communication to <strong>{modal.record?.doctor}</strong> at {modal.record?.phc}.</p><input type="hidden" name="recipient" value={modal.record?.phc || ''} /><label className="diag-field">Message<textarea className="diag-control" name="message" rows="4" required /></label><ModalActions onCancel={closeModal} submit="Save communication" /></form>}
          </section>
        </div>
      )}
    </div>
  );
}

function ModalActions({ onCancel, submit, danger = false }) {
  return <div className="diag-form-actions diag-field-full"><button type="button" className="diag-secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className={danger ? 'diag-danger-button' : 'diag-primary-button'}>{submit}</button></div>;
}

function RequestDetails({ request, onViewHistory }) {
  return (
    <div className="diag-modal-body">
      <div className="diag-detail-grid">
        {[
          ['Request ID', request.id], ['Patient', `${request.patientName} (${request.patientId})`], ['Age / Gender', `${request.age} / ${request.gender}`], ['Village / Mandal', `${request.village}, ${request.mandal}`], ['District', request.district], ['PHC', request.phc], ['Referring doctor', request.doctor], ['Requested test', request.test], ['Request date', request.date], ['Priority', request.priority], ['Status', request.status],
        ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      <button type="button" className="diag-secondary-button" onClick={onViewHistory}><History size={15} /> View request history</button>
    </div>
  );
}

function PatientDetails({ patient, data }) {
  const requests = data.requests.filter((request) => request.patientId === patient.id);
  const reports = data.reports.filter((report) => report.patientId === patient.id);
  const tests = data.tests.filter((test) => test.patientId === patient.id);
  return (
    <div className="diag-modal-body">
      <div className="diag-patient-header"><span><UserRound size={24} /></span><div><strong>{patient.name}</strong><small>{patient.id} · {patient.age} years · {patient.gender}</small></div></div>
      <div className="diag-detail-grid">
        {[
          ['Mobile', patient.mobile], ['Village / Mandal', `${patient.village}, ${patient.mandal}`], ['District', patient.district], ['PHC', patient.phc], ['Medical history', patient.medicalHistory], ['Screening history', patient.screeningHistory], ['AI-assisted screening', 'Screening information only; not a diagnostic finding.'], ['Referrals', patient.referrals], ['Latest report status', patient.latestReport],
        ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      <Panel title="Diagnostic request history" subtitle="Referral and test-request status">
        <Table columns={[{ key: 'id', label: 'Request ID' }, { key: 'test', label: 'Requested test' }, { key: 'date', label: 'Request date' }, { key: 'status', label: 'Status', render: (request) => <StatusBadge>{request.status}</StatusBadge> }]} rows={requests} />
      </Panel>
      <Panel title="Diagnostic history" subtitle="Linked samples, tests, and reports">
        <Table columns={[{ key: 'id', label: 'Test ID' }, { key: 'name', label: 'Test' }, { key: 'sampleId', label: 'Sample ID' }, { key: 'status', label: 'Status', render: (test) => <StatusBadge>{test.status}</StatusBadge> }]} rows={tests} />
        {reports.length > 0 && <div className="diag-patient-report-history">{reports.map((report) => <div key={report.id}><FileText size={15} /><span>{report.id} · {report.testName}</span><StatusBadge>{report.status}</StatusBadge></div>)}</div>}
        <div className="diag-patient-documents">
          <strong>Uploaded documents</strong>
          {reports.flatMap((report) => [
            ...(report.fileName ? [{ id: `${report.id}-report`, name: report.fileName, file: report.file }] : []),
            ...(report.supportingNames || []).map((name, index) => ({ id: `${report.id}-support-${index}`, name, file: report.supportingFiles?.[index] })),
          ]).map((document) => document.file
            ? <a key={document.id} href={document.file} download={document.name}><FileText size={14} /> {document.name}</a>
            : <span key={document.id}><FileText size={14} /> {document.name}</span>)}
          {!reports.some((report) => report.fileName || report.supportingNames?.length) && <small>No uploaded documents in this demo record.</small>}
        </div>
        {!requests.length && <p className="diag-muted">No request history.</p>}
      </Panel>
    </div>
  );
}

function HistoryList({ entries }) {
  if (!entries.length) return <div className="diag-modal-body"><EmptyState message="No recorded history." /></div>;
  return <div className="diag-modal-body"><ol className="diag-history-list">{entries.map((entry, index) => <li key={`${entry.date || entry.createdAt}-${index}`}><span className="diag-history-dot" /><div><strong>{entry.action || entry.status}</strong><small>{entry.actor ? `${entry.actor} · ` : ''}{new Date(entry.date || entry.createdAt || Date.now()).toLocaleString()}</small>{(entry.note || entry.description) && <p>{entry.note || entry.description}</p>}</div></li>)}</ol></div>;
}

function ReportPreview({ report }) {
  const [showPdf, setShowPdf] = useState(false);
  return (
    <div className="diag-modal-body">
      <div className="diag-report-preview-head"><div><span>{report.id || 'Unsaved preview'} · Version {report.version || 1}</span><StatusBadge>{report.status}</StatusBadge></div><h3>{report.testName || report.test || 'Diagnostic report'}</h3><p>{report.patientName || 'Patient'} · {report.patientId || 'Patient ID not selected'} · {report.date}</p></div>
      <div className="diag-report-preview-section"><strong>Sample ID</strong><p>{report.sampleId || 'Not linked'}</p><strong>Findings</strong><p>{report.findings || 'No findings entered.'}</p><strong>Clinical observations</strong><p>{report.observations || 'None provided.'}</p><strong>Assigned pathologist</strong><p>{report.pathologist || 'Not assigned'}</p></div>
      {report.file && <div className="diag-form-actions"><button type="button" className="diag-secondary-button" onClick={() => setShowPdf((value) => !value)}><Eye size={15} /> {showPdf ? 'Hide PDF' : 'Preview PDF'}</button><a className="diag-secondary-button" href={report.file} download={report.fileName || `${report.id || 'report'}.pdf`}><Download size={15} /> Download PDF</a></div>}
      {showPdf && report.file && <iframe className="diag-pdf-frame" title="PDF report preview" src={report.file} />}
      <div className="diag-warning-note"><ShieldCheck size={16} /> This preview is not a verified or signed diagnostic report.</div>
    </div>
  );
}

export default DiagnosticCentreDashboard;
