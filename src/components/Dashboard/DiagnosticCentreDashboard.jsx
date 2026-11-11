import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  BarChart3,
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
  Hospital,
  MapPin,
  MessageSquare,
  Microscope,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import DashboardNavbar from './DashboardNavbar';
import Sidebar from './Sidebar';
import ClinicalChatModal from '../common/ClinicalChatModal';
import {
  createDiagnosticId,
  getDiagnosticCentreDemoData,
  saveDiagnosticCentreDemoData,
} from '../../services/diagnosticCentreDemoService';
import {
  downloadEhrDocument,
  fetchDiagnosticLabOrders,
  fetchEhrDocuments,
  updateLabOrderStatus,
  uploadDiagnosticLabReport,
} from '../../services/workflowService';
import {
  getAllPatients,
  syncPatientsFromServer,
} from '../../services/referralRoutingService';
import '../../styles/dashboard.css';
import './diagnosticCentreDashboard.css';

const menuItems = [
  ['Dashboard', BarChart3],
  ['Patient Records', Users],
  ['Test Requests', ClipboardList],
  ['Sample Collection', FlaskConical],
  ['Laboratory Tests', Microscope],
  ['Report Management', FileCheck2],
  ['PHC & Doctor Connections', Hospital],
  ['Analytics & Reports', Activity],
  ['Settings', ShieldCheck],
  ['Profile', UserRound],
  ['Logout', X],
].map(([name, Icon]) => ({ name, icon: <Icon aria-hidden="true" /> }));

const PAGE_SIZE = 6;

function StatusBadge({ children }) {
  const status = String(children || '').toLowerCase();
  const variant = status.includes('reject')
    ? 'danger'
    : status.includes('urgent') || status.includes('stat') || status.includes('awaiting')
      ? 'warning'
      : status.includes('ready') || status.includes('complete') || status.includes('accept') || status.includes('collected')
        ? 'success'
        : status.includes('processing')
          ? 'info'
          : 'neutral';
  return <span className={`diag-status diag-status-${variant}`}>{children || 'Ordered'}</span>;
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

function Table({ columns, rows, emptyMessage, emptyTitle }) {
  if (!rows.length) return <EmptyState title={emptyTitle} message={emptyMessage} />;
  return (
    <div className="diag-table-scroll">
      <table className="diag-table">
        <thead>
          <tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => (
                <td key={column.key}>{column.render ? column.render(row) : row[column.key] || '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({ page, total, onPageChange }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="diag-pagination">
      <span>{total ? `${(page - 1) * PAGE_SIZE + 1}-${Math.min(page * PAGE_SIZE, total)} of ${total}` : '0 records'}</span>
      <div>
        <button
          type="button"
          className="diag-icon-button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
        </button>
        <span>Page {page} / {pages}</span>
        <button
          type="button"
          className="diag-icon-button"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={16} />
        </button>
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
            <div className="diag-bar-track">
              <span style={{ height: `${Math.max(6, (values[index] / max) * 100)}%`, background: color }} />
            </div>
            <span className="diag-bar-label">{label}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function DonutBreakdown({ orders }) {
  const groups = [
    { label: 'Biopsy / histopathology', count: orders.filter((o) => /biopsy|histopathology/i.test(o.testType)).length, color: '#f47732' },
    { label: 'Cytology / swab', count: orders.filter((o) => /cytology|brush|swab/i.test(o.testType)).length, color: '#0d9488' },
    { label: 'Blood / other tests', count: orders.filter((o) => !/biopsy|histopathology|cytology|brush|swab/i.test(o.testType)).length, color: '#60a5fa' },
  ];
  const total = orders.length || 1;
  const gradient = groups
    .reduce((result, group, index) => {
      const start = index ? groups.slice(0, index).reduce((sum, item) => sum + item.count, 0) : 0;
      const end = start + group.count;
      return [...result, `${group.color} ${(start / total) * 100}% ${(end / total) * 100}%`];
    }, [])
    .join(', ');

  return (
    <Panel title="Test distribution by type" subtitle="Doctor-requested clinical tests" className="diag-chart-panel">
      <div className="diag-donut-content">
        <div className="diag-donut" style={{ background: `conic-gradient(${gradient || '#e2e8f0 0 100%'})` }}>
          <span><strong>{orders.length}</strong><small>tests</small></span>
        </div>
        <div className="diag-legend">
          {groups.map((item) => (
            <div key={item.label}>
              <i style={{ background: item.color }} />
              <span>{item.label}</span>
              <strong>{item.count}</strong>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function extractReportFindings(notes = '', fallback = '') {
  const match = String(notes || '').match(/Diagnostic findings:\s*([\s\S]*?)(?:\nLab order:|$)/i);
  if (match?.[1]) return match[1].trim();
  return fallback || notes || 'Uploaded diagnostic report.';
}

function extractReportDate(notes = '', createdAt = '') {
  const match = String(notes || '').match(/Report date:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
  if (match?.[1]) return match[1];
  return createdAt ? String(createdAt).slice(0, 10) : '';
}

function parseReportNotes(notes = '') {
  return String(notes || '');
}

export default function DiagnosticCentreDashboard({
  user = null,
  demoMode = false,
  onToast,
  onSwitchDashboard,
  onLogout,
  onChangePassword,
}) {
  const [demoState, setDemoState] = useState(() => getDiagnosticCentreDemoData());
  const [liveOrders, setLiveOrders] = useState([]);
  const [liveDocs, setLiveDocs] = useState([]);
  const [registryPatients, setRegistryPatients] = useState(() => getAllPatients());
  const [ordersError, setOrdersError] = useState('');
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);

  const [activeNav, setActiveNav] = useState('Dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState(null);

  const [search, setSearch] = useState('');
  const [requestStatusFilter, setRequestStatusFilter] = useState('All statuses');
  const [sortNewest, setSortNewest] = useState(true);
  const [page, setPage] = useState(1);

  const [patientSearch, setPatientSearch] = useState('');
  const [labFilter, setLabFilter] = useState('All statuses');

  const [sampleForm, setSampleForm] = useState({
    orderId: '',
    sampleType: 'Oral lesion biopsy',
    collectedAt: new Date().toISOString().slice(0, 16),
    condition: 'Received in good condition',
    accepted: true,
    rejectionReason: '',
  });
  const [isSavingSample, setIsSavingSample] = useState(false);

  const [uploadOrder, setUploadOrder] = useState(null);
  const [reportForm, setReportForm] = useState({
    reportDate: new Date().toISOString().slice(0, 10),
    findings: '',
    file: null,
  });
  const [reportError, setReportError] = useState('');
  const [isUploadingReport, setIsUploadingReport] = useState(false);

  const [reportSearch, setReportSearch] = useState('');
  const [reportTypeFilter, setReportTypeFilter] = useState('All test types');
  const [reportPhcFilter, setReportPhcFilter] = useState('All PHCs');
  const [reportDateFilter, setReportDateFilter] = useState('');

  const [analyticsFrom, setAnalyticsFrom] = useState('');
  const [analyticsTo, setAnalyticsTo] = useState('');
  const [settingsEdit, setSettingsEdit] = useState(false);

  const actor = user?.name || 'Lakshmi N. Rao';
  const roleName = user?.roleLabel && user.roleLabel !== user.designation
    ? user.roleLabel
    : 'Diagnostic Centre Staff';
  const facilityName = user?.facility || demoState.settings.centreName || 'Aarogya Diagnostic Centre, Paderu';

  const loadWorkspaceData = useCallback(async () => {
    if (demoMode) return;
    setIsLoadingOrders(true);
    const [ordersResult, docsResult] = await Promise.all([
      fetchDiagnosticLabOrders(),
      fetchEhrDocuments().catch(() => []),
    ]);
    syncPatientsFromServer().then(() => setRegistryPatients(getAllPatients())).catch(() => {});
    setRegistryPatients(getAllPatients());
    setIsLoadingOrders(false);

    if (!ordersResult.success) {
      setOrdersError(ordersResult.message);
    } else {
      setOrdersError('');
      setLiveOrders(ordersResult.labOrders || []);
    }
    setLiveDocs(Array.isArray(docsResult) ? docsResult : []);
  }, [demoMode]);

  useEffect(() => {
    if (demoMode) return undefined;
    loadWorkspaceData();
    const refreshPatients = () => setRegistryPatients(getAllPatients());
    window.addEventListener('aarogya_patients_updated', refreshPatients);
    return () => window.removeEventListener('aarogya_patients_updated', refreshPatients);
  }, [demoMode, loadWorkspaceData]);

  const orders = demoMode ? demoState.orders : liveOrders;
  const knownPatients = demoMode ? demoState.patients : registryPatients;

  const commitDemo = (next, message = '') => {
    try {
      saveDiagnosticCentreDemoData(next);
      setDemoState(next);
      if (message) onToast?.(message);
      return true;
    } catch (error) {
      console.error('Unable to save demo data:', error);
      return false;
    }
  };

  // Requirement 1: Patient Records shows ONLY patients with clinical testing requested by a doctor
  const patientRows = useMemo(() => {
    const byKey = new Map();
    orders.forEach((order) => {
      const key = String(order.patientId || order.patientName || '').trim().toLowerCase();
      if (!key) return;
      const existing = byKey.get(key);
      const matched = knownPatients.find(
        (pt) => (order.patientId && pt.id === order.patientId) || pt.name?.toLowerCase() === String(order.patientName || '').toLowerCase()
      );
      if (!existing) {
        byKey.set(key, {
          id: order.patientId || matched?.id || order.id,
          patientName: matched?.name || order.patientName || 'Patient',
          age: matched?.age || '—',
          gender: matched?.gender || '—',
          mobile: matched?.phone || matched?.mobile || '—',
          village: matched?.village || '—',
          mandal: matched?.mandal || '—',
          phc: order.phcName || matched?.catchmentPhc || matched?.phc || '—',
          medicalHistory: matched?.medicalHistory || matched?.chiefComplaint || 'Doctor-ordered clinical testing active.',
          orders: [order],
        });
      } else {
        existing.orders.push(order);
      }
    });

    const q = patientSearch.trim().toLowerCase();
    return Array.from(byKey.values())
      .map((entry) => {
        const sortedOrders = [...entry.orders].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        const latestOrder = sortedOrders[0];
        return {
          ...entry,
          requestedTests: sortedOrders.map((o) => o.testType).filter(Boolean).join(', '),
          orderedBy: Array.from(new Set(sortedOrders.map((o) => o.orderedBy).filter(Boolean))).join(', ') || 'Doctor',
          sampleStatus: sortedOrders.some((o) => o.sampleRequired && !o.sampleCollected)
            ? 'Sample Collection Required (Patient Notified)'
            : sortedOrders.some((o) => o.sampleCollected)
              ? 'Sample Collected'
              : 'No Sample Needed',
          latestStatus: latestOrder?.status || 'Ordered',
          latestOrder,
          orders: sortedOrders,
        };
      })
      .filter((row) =>
        `${row.id} ${row.patientName} ${row.mobile} ${row.village} ${row.mandal} ${row.phc} ${row.requestedTests} ${row.orderedBy}`
          .toLowerCase()
          .includes(q)
      );
  }, [orders, knownPatients, patientSearch]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((order) => requestStatusFilter === 'All statuses' || order.status === requestStatusFilter)
      .filter((order) =>
        `${order.id} ${order.patientId} ${order.patientName} ${order.phcName} ${order.orderedBy} ${order.testType} ${order.specimen}`
          .toLowerCase()
          .includes(q)
      )
      .sort((a, b) =>
        sortNewest
          ? String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
          : String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      );
  }, [orders, requestStatusFilter, search, sortNewest]);

  // Requirement 5: All reports available under Report Management
  const allReports = useMemo(() => {
    const docs = demoMode ? demoState.reports : liveDocs;
    const seenIds = new Set();
    const list = [];

    docs
      .filter((doc) => !doc.docType || /lab|diagnostic|report/i.test(doc.docType) || /test:/i.test(parseReportNotes(doc.notes)))
      .forEach((doc) => {
        seenIds.add(doc.id);
        const linkedOrder = orders.find(
          (o) =>
            o.reportDocId === doc.id ||
            (doc.notes && String(doc.notes).includes(o.id)) ||
            (doc.patientId && doc.patientId === o.patientId && doc.title?.toLowerCase().includes(String(o.testType || '').toLowerCase()))
        );
        list.push({
          id: doc.id,
          labOrderId: doc.labOrderId || linkedOrder?.id || '',
          patientId: doc.patientId || linkedOrder?.patientId || '—',
          patientName: doc.patientName || linkedOrder?.patientName || 'Patient',
          testType: doc.testType || linkedOrder?.testType || doc.title || 'Diagnostic Report',
          phc: doc.phc || linkedOrder?.phcName || 'Referring PHC',
          reportDate: extractReportDate(doc.notes, doc.createdAt),
          findings: extractReportFindings(doc.notes, linkedOrder?.resultSummary),
          uploadedBy: doc.uploadedBy || doc.doctor || actor,
          fileName: doc.fileName || `${doc.id}.pdf`,
          dataUrl: doc.dataUrl || '',
          status: 'Uploaded',
          rawDoc: doc,
        });
      });

    orders
      .filter((order) => order.status === 'Report Ready' && !seenIds.has(order.reportDocId))
      .forEach((order) => {
        if (order.reportDocId && seenIds.has(order.reportDocId)) return;
        list.push({
          id: order.reportDocId || `RPT-${order.id}`,
          labOrderId: order.id,
          patientId: order.patientId || '—',
          patientName: order.patientName || 'Patient',
          testType: order.testType,
          phc: order.phcName || 'Referring PHC',
          reportDate: String(order.updatedAt || order.createdAt || '').slice(0, 10),
          findings: order.resultSummary || 'Report ready.',
          uploadedBy: actor,
          fileName: order.reportFileName || `${order.id}.pdf`,
          dataUrl: '',
          status: 'Report Ready',
          rawDoc: order.reportDocId ? { id: order.reportDocId, fileName: order.reportFileName } : null,
        });
      });

    return list.sort((a, b) => String(b.reportDate || '').localeCompare(String(a.reportDate || '')));
  }, [demoMode, demoState.reports, liveDocs, orders, actor]);

  const filteredReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return allReports
      .filter((r) => reportTypeFilter === 'All test types' || r.testType === reportTypeFilter)
      .filter((r) => reportPhcFilter === 'All PHCs' || r.phc === reportPhcFilter)
      .filter((r) => !reportDateFilter || r.reportDate >= reportDateFilter)
      .filter((r) =>
        `${r.id} ${r.patientId} ${r.patientName} ${r.testType} ${r.phc} ${r.fileName} ${r.findings}`.toLowerCase().includes(q)
      );
  }, [allReports, reportSearch, reportTypeFilter, reportPhcFilter, reportDateFilter]);

  const handleNav = (name) => {
    if (name === 'Logout') {
      onLogout?.();
      return;
    }
    setActiveNav(name);
    setPage(1);
  };

  const handleUpdateOrderStatus = async (order, nextStatus, extraPayload = {}) => {
    if (demoMode) {
      const next = {
        ...demoState,
        orders: demoState.orders.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: nextStatus,
                ...extraPayload,
                updatedAt: new Date().toISOString(),
              }
            : item
        ),
      };
      commitDemo(next, `${order.id} updated to ${nextStatus}.`);
      return true;
    }

    const res = await updateLabOrderStatus(order.id, { status: nextStatus, ...extraPayload });
    if (!res) {
      onToast?.(`Unable to update ${order.id}. Check your connection and permissions.`);
      return false;
    }
    const updatedOrder = res.labOrder || { ...order, status: nextStatus, ...extraPayload };
    setLiveOrders((prev) => prev.map((item) => (item.id === order.id ? updatedOrder : item)));
    onToast?.(`${order.testType} for ${order.patientName} updated to ${nextStatus}.`);
    return true;
  };

  const handleRecordSampleCollection = async (event) => {
    event.preventDefault();
    const order = orders.find((o) => o.id === sampleForm.orderId);
    if (!order) {
      onToast?.('Select a doctor-ordered test request before recording a sample.');
      return;
    }
    if (!sampleForm.accepted && !sampleForm.rejectionReason.trim()) {
      onToast?.('Enter a rejection reason if the sample cannot be accepted.');
      return;
    }

    setIsSavingSample(true);
    const existingIds = orders.filter((o) => o.sampleId).map((o) => ({ id: o.sampleId }));
    const sampleId = order.sampleId || createDiagnosticId('SMP', existingIds);
    const nextStatus = sampleForm.accepted ? 'Sample Collected' : 'Sample Rejected';
    const ok = await handleUpdateOrderStatus(order, nextStatus, {
      sampleCollected: Boolean(sampleForm.accepted),
      sampleId: sampleForm.accepted ? sampleId : '',
      sampleCollectedAt: sampleForm.collectedAt || new Date().toISOString(),
      sampleCondition: sampleForm.accepted ? sampleForm.condition : sampleForm.rejectionReason.trim(),
    });
    setIsSavingSample(false);
    if (ok) {
      setSampleForm((prev) => ({
        ...prev,
        orderId: '',
        rejectionReason: '',
        accepted: true,
      }));
    }
  };

  const handleUploadReportSubmit = async (event) => {
    event.preventDefault();
    if (!uploadOrder || !reportForm.file) {
      setReportError('Select a PDF test report file to upload.');
      return;
    }
    if (reportForm.file.size > 10 * 1024 * 1024) {
      setReportError('The PDF report must be under 10 MB.');
      return;
    }
    if (!reportForm.findings.trim()) {
      setReportError('Enter diagnostic findings before saving.');
      return;
    }

    setReportError('');
    setIsUploadingReport(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (demoMode) {
        const docId = createDiagnosticId('DOC', demoState.reports);
        const newReport = {
          id: docId,
          labOrderId: uploadOrder.id,
          patientId: uploadOrder.patientId,
          patientName: uploadOrder.patientName,
          docType: 'Laboratory Test Report',
          title: `${uploadOrder.testType} Report`,
          testType: uploadOrder.testType,
          facility: facilityName,
          phc: uploadOrder.phcName || 'Referring PHC',
          doctor: actor,
          uploadedBy: actor,
          fileName: reportForm.file.name,
          mimeType: 'application/pdf',
          dataUrl,
          notes: `Test: ${uploadOrder.testType}\nReport date: ${reportForm.reportDate}\nDiagnostic findings: ${reportForm.findings.trim()}\nLab order: ${uploadOrder.id}`,
          createdAt: new Date().toISOString(),
        };
        const next = {
          ...demoState,
          orders: demoState.orders.map((item) =>
            item.id === uploadOrder.id
              ? {
                  ...item,
                  status: 'Report Ready',
                  resultSummary: reportForm.findings.trim(),
                  reportDocId: docId,
                  reportFileName: reportForm.file.name,
                  updatedAt: new Date().toISOString(),
                }
              : item
          ),
          reports: [newReport, ...demoState.reports],
        };
        setIsUploadingReport(false);
        commitDemo(next, `Test report uploaded and added to Report Management for ${uploadOrder.patientName}.`);
        setUploadOrder(null);
        setReportForm({ reportDate: new Date().toISOString().slice(0, 10), findings: '', file: null });
        return;
      }

      const result = await uploadDiagnosticLabReport(uploadOrder.id, {
        reportDate: reportForm.reportDate,
        findings: reportForm.findings.trim(),
        fileName: reportForm.file.name,
        dataUrl,
      });
      setIsUploadingReport(false);
      if (!result.success) {
        setReportError(result.message);
        return;
      }

      setLiveOrders((prev) =>
        prev.map((order) => (order.id === result.labOrder.id ? result.labOrder : order))
      );
      if (result.document) {
        setLiveDocs((prev) => [result.document, ...prev.filter((d) => d.id !== result.document.id)]);
      }
      setUploadOrder(null);
      setReportForm({ reportDate: new Date().toISOString().slice(0, 10), findings: '', file: null });
      onToast?.(`Report saved for ${result.labOrder.patientName} and available under Report Management.`);
    };
    reader.onerror = () => {
      setIsUploadingReport(false);
      setReportError('Unable to read the selected PDF file.');
    };
    reader.readAsDataURL(reportForm.file);
  };

  const handleDownloadReport = async (report) => {
    if (report.dataUrl) {
      const link = document.createElement('a');
      link.href = report.dataUrl;
      link.download = report.fileName || `${report.id}.pdf`;
      link.click();
      return;
    }
    if (report.rawDoc?.id) {
      const ok = await downloadEhrDocument(report.rawDoc);
      if (!ok) onToast?.('Could not download report PDF from server.');
      return;
    }
    onToast?.('No PDF file is attached to this summary entry.');
  };

  const pendingSamples = orders.filter((o) => o.sampleRequired && !o.sampleCollected && o.status !== 'Report Ready');
  const activeTests = orders.filter((o) => ['Sample Collected', 'Processing', 'Completed'].includes(o.status));
  const completedCount = orders.filter((o) => ['Completed', 'Report Ready'].includes(o.status)).length;
  const awaitingReportCount = orders.filter((o) => o.status !== 'Report Ready').length;

  const renderOverview = () => {
    const phcLabels = Array.from(new Set(orders.map((o) => o.phcName || 'PHC'))).map((p) => p.replace(/\s*PHC$/i, ''));
    const phcCounts = Array.from(new Set(orders.map((o) => o.phcName || 'PHC'))).map(
      (phc) => orders.filter((o) => (o.phcName || 'PHC') === phc).length
    );
    const statusLabels = ['Ordered', 'Collected', 'Processing', 'Completed', 'Ready'];
    const statusCounts = [
      orders.filter((o) => ['Ordered', 'Accepted', 'Awaiting Sample Collection'].includes(o.status)).length,
      orders.filter((o) => o.status === 'Sample Collected').length,
      orders.filter((o) => o.status === 'Processing').length,
      orders.filter((o) => o.status === 'Completed').length,
      orders.filter((o) => o.status === 'Report Ready').length,
    ];

    return (
      <>
        <PageHeading
          eyebrow="Diagnostic Centre Staff Workspace"
          title="Diagnostic Centre Dashboard"
          description="Track doctor-ordered clinical tests, sample collections, laboratory processing, report uploads, and PHC/Doctor chat."
          actions={
            demoMode
              ? <span className="diag-demo-label"><i /> DEMO WORKSPACE</span>
              : (
                <button type="button" className="diag-secondary-button" onClick={loadWorkspaceData}>
                  Refresh Queue
                </button>
              )
          }
        />

        <div className="diag-metrics-grid">
          <MetricCard title="Patients With Test Orders" value={patientRows.length} note="Testing requested" icon={Users} tone="orange" />
          <MetricCard title="Test Requests" value={orders.length} note="Doctor ordered" icon={ClipboardList} tone="teal" />
          <MetricCard title="Sample Collection Due" value={pendingSamples.length} note="Patients notified" icon={FlaskConical} tone="blue" />
          <MetricCard title="Active Laboratory Tests" value={activeTests.length} note="In lab workflow" icon={Microscope} tone="green" />
          <MetricCard title="Completed Tests" value={completedCount} note="Ready / done" icon={CheckCircle2} tone="green" />
          <MetricCard title="Uploaded Reports" value={allReports.length} note="In Report Management" icon={FileCheck2} tone="teal" />
        </div>

        <div className="diag-charts-grid">
          <MiniBars
            title="Test pipeline stages"
            subtitle="Live counts by status"
            labels={statusLabels}
            values={statusCounts}
          />
          <MiniBars
            title="Requests by PHC"
            subtitle="Ordering facilities"
            labels={phcLabels.length ? phcLabels : ['No orders']}
            values={phcCounts.length ? phcCounts : [0]}
            color="#0d9488"
          />
          <DonutBreakdown orders={orders} />
        </div>

        <div className="diag-bottom-grid">
          <Panel
            title="Recent doctor-ordered tests"
            subtitle="Patients appear here only when a doctor orders clinical testing"
            action={<button type="button" className="diag-text-button" onClick={() => handleNav('Laboratory Tests')}>Manage Lab Tests</button>}
          >
            <Table
              emptyTitle="No test requests yet"
              emptyMessage="Waiting for doctors to order clinical tests from Patient Medical Records."
              columns={[
                { key: 'id', label: 'Order ID' },
                {
                  key: 'patientName',
                  label: 'Patient',
                  render: (order) => (
                    <div className="diag-person">
                      <strong>{order.patientName}</strong>
                      <small>{order.patientId || '—'}</small>
                    </div>
                  ),
                },
                { key: 'testType', label: 'Test Requested' },
                { key: 'orderedBy', label: 'Ordering Doctor' },
                { key: 'status', label: 'Status', render: (order) => <StatusBadge>{order.status}</StatusBadge> },
              ]}
              rows={orders.slice(0, 5)}
            />
          </Panel>

          <Panel title="Quick Staff Actions" subtitle="Jump directly to active workflows" className="diag-report-summary">
            <div className="diag-compact-list">
              <button type="button" onClick={() => handleNav('Patient Records')}>
                <Users size={16} />
                <span><strong>Patient Records</strong><small>{patientRows.length} patients needing clinical testing</small></span>
                <ChevronRight size={15} />
              </button>
              <button type="button" onClick={() => handleNav('Sample Collection')}>
                <FlaskConical size={16} />
                <span><strong>Sample Collection</strong><small>{pendingSamples.length} pending patient visits</small></span>
                <ChevronRight size={15} />
              </button>
              <button type="button" onClick={() => handleNav('Laboratory Tests')}>
                <Microscope size={16} />
                <span><strong>Laboratory Tests &amp; Upload</strong><small>{awaitingReportCount} awaiting completion / upload</small></span>
                <ChevronRight size={15} />
              </button>
              <button type="button" onClick={() => handleNav('Report Management')}>
                <FileCheck2 size={16} />
                <span><strong>Report Management</strong><small>{allReports.length} reports available</small></span>
                <ChevronRight size={15} />
              </button>
              <button type="button" onClick={() => handleNav('PHC & Doctor Connections')}>
                <MessageSquare size={16} />
                <span><strong>PHC &amp; Doctor Chat</strong><small>Open real-time chat channel</small></span>
                <ChevronRight size={15} />
              </button>
            </div>
          </Panel>
        </div>
      </>
    );
  };

  const renderPatients = () => {
    const visiblePatients = patientRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    return (
      <>
        <PageHeading
          eyebrow="Testing-gated patient access"
          title="Patient Records"
          description="Only patients with clinical testing requested by a doctor in Patient Medical Records appear here."
        />
        <Panel title="Patients Requiring Clinical Testing" subtitle={`${patientRows.length} patients with active test requests`}>
          <div className="diag-toolbar">
            <SearchBox
              value={patientSearch}
              onChange={(value) => { setPatientSearch(value); setPage(1); }}
              placeholder="Search patient, ID, test type, doctor, PHC..."
            />
          </div>
          <Table
            emptyTitle="No patients with clinical test orders"
            emptyMessage="Patients appear here only after a doctor orders a clinical test inside Patient Medical Records."
            columns={[
              { key: 'id', label: 'Patient ID' },
              {
                key: 'patientName',
                label: 'Patient Name',
                render: (row) => (
                  <button type="button" className="diag-link-button" onClick={() => setModal({ type: 'patient-details', record: row })}>
                    {row.patientName}
                  </button>
                ),
              },
              { key: 'age', label: 'Age' },
              { key: 'gender', label: 'Gender' },
              { key: 'phc', label: 'PHC' },
              { key: 'requestedTests', label: 'Requested Test Type(s)' },
              { key: 'orderedBy', label: 'Ordering Doctor' },
              { key: 'sampleStatus', label: 'Sample Requirement', render: (row) => <StatusBadge>{row.sampleStatus}</StatusBadge> },
              { key: 'latestStatus', label: 'Latest Test Status', render: (row) => <StatusBadge>{row.latestStatus}</StatusBadge> },
            ]}
            rows={visiblePatients}
          />
          <Pagination page={page} total={patientRows.length} onPageChange={setPage} />
        </Panel>
      </>
    );
  };

  const renderRequests = () => {
    const visible = filteredRequests.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    return (
      <>
        <PageHeading
          eyebrow="Doctor Requisitions"
          title="Test Requests"
          description="Incoming clinical test requests with test type specified by the ordering doctor."
        />
        <Panel title="Clinical Test Requests" subtitle={`${filteredRequests.length} test requests`}>
          <div className="diag-toolbar diag-toolbar-wrap">
            <SearchBox
              value={search}
              onChange={(value) => { setSearch(value); setPage(1); }}
              placeholder="Search order ID, patient, test type, doctor, PHC..."
            />
            <select
              className="diag-control"
              aria-label="Filter requests by status"
              value={requestStatusFilter}
              onChange={(event) => { setRequestStatusFilter(event.target.value); setPage(1); }}
            >
              <option>All statuses</option>
              {['Ordered', 'Awaiting Sample Collection', 'Accepted', 'Sample Collected', 'Processing', 'Completed', 'Report Ready'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button type="button" className="diag-secondary-button" onClick={() => setSortNewest((v) => !v)}>
              {sortNewest ? <ArrowDownWideNarrow size={15} /> : <ArrowUpWideNarrow size={15} />}
              {sortNewest ? 'Newest first' : 'Oldest first'}
            </button>
          </div>
          {ordersError && <p role="alert" style={{ color: '#b91c1c', fontWeight: 700 }}>{ordersError}</p>}
          <Table
            emptyTitle="No test requests found"
            emptyMessage="Doctor-ordered tests appear here automatically."
            columns={[
              { key: 'id', label: 'Order ID' },
              {
                key: 'patientName',
                label: 'Patient',
                render: (o) => (
                  <div className="diag-person">
                    <strong>{o.patientName}</strong>
                    <small>{o.patientId || '—'}</small>
                  </div>
                ),
              },
              { key: 'testType', label: 'Type of Test Requested' },
              {
                key: 'orderedBy',
                label: 'Doctor / PHC',
                render: (o) => (
                  <div>
                    {o.orderedBy || 'Doctor'}
                    <small className="diag-subcell">{o.phcName || 'PHC'}</small>
                  </div>
                ),
              },
              {
                key: 'sampleRequired',
                label: 'Sample Collection',
                render: (o) =>
                  o.sampleRequired
                    ? o.sampleCollected
                      ? `Collected (${o.sampleId || 'SMP'})`
                      : 'Required (Patient Notified)'
                    : 'Not Required',
              },
              { key: 'urgency', label: 'Priority', render: (o) => <StatusBadge>{o.urgency}</StatusBadge> },
              { key: 'status', label: 'Status', render: (o) => <StatusBadge>{o.status}</StatusBadge> },
              {
                key: 'actions',
                label: 'Actions',
                render: (o) => (
                  <div className="diag-row-actions">
                    <button type="button" title="View request details" onClick={() => setModal({ type: 'request-details', record: o })}>
                      <Eye size={14} />
                    </button>
                    {['Ordered', 'Awaiting Sample Collection'].includes(o.status) && (
                      <button
                        type="button"
                        title="Accept request"
                        onClick={() => handleUpdateOrderStatus(o, o.sampleRequired && !o.sampleCollected ? 'Awaiting Sample Collection' : 'Accepted')}
                      >
                        <Check size={14} />
                      </button>
                    )}
                    {o.sampleRequired && !o.sampleCollected && o.status !== 'Report Ready' && (
                      <button
                        type="button"
                        title="Collect sample"
                        onClick={() => {
                          setSampleForm((prev) => ({ ...prev, orderId: o.id, sampleType: o.specimen || o.testType }));
                          handleNav('Sample Collection');
                        }}
                      >
                        <FlaskConical size={14} />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            rows={visible}
          />
          <Pagination page={page} total={filteredRequests.length} onPageChange={setPage} />
        </Panel>
      </>
    );
  };

  const renderSamples = () => {
    const sampleEligibleOrders = orders.filter((o) => o.sampleRequired !== false);
    const awaitingSample = sampleEligibleOrders.filter((o) => !o.sampleCollected && o.status !== 'Report Ready');

    return (
      <>
        <PageHeading
          eyebrow="Specimen Intake"
          title="Sample Collection"
          description="Patients with sample-required tests are automatically notified on their Citizen Portal to visit the Diagnostic Center."
        />
        <div className="diag-two-columns">
          <Panel title="Record Sample Collection" subtitle="Select a doctor-ordered test request and log specimen details.">
            <form className="diag-form-grid" onSubmit={handleRecordSampleCollection}>
              <label className="diag-field diag-field-full">
                Doctor-Ordered Test Request
                <select
                  className="diag-control"
                  value={sampleForm.orderId}
                  onChange={(event) => {
                    const ord = sampleEligibleOrders.find((o) => o.id === event.target.value);
                    setSampleForm((prev) => ({
                      ...prev,
                      orderId: event.target.value,
                      sampleType: ord?.specimen || prev.sampleType,
                    }));
                  }}
                  required
                >
                  <option value="">Select test request needing sample collection</option>
                  {sampleEligibleOrders
                    .filter((o) => o.status !== 'Report Ready')
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.id} · {o.patientName} ({o.patientId || 'No ID'}) — {o.testType}
                      </option>
                    ))}
                </select>
              </label>

              <label className="diag-field">
                Sample Type
                <input
                  className="diag-control"
                  value={sampleForm.sampleType}
                  onChange={(event) => setSampleForm((prev) => ({ ...prev, sampleType: event.target.value }))}
                  required
                />
              </label>

              <label className="diag-field">
                Collection Date &amp; Time
                <input
                  className="diag-control"
                  type="datetime-local"
                  value={sampleForm.collectedAt}
                  onChange={(event) => setSampleForm((prev) => ({ ...prev, collectedAt: event.target.value }))}
                />
              </label>

              <label className="diag-field">
                Collected By
                <input className="diag-control" value={actor} readOnly />
              </label>

              <label className="diag-field">
                Sample Condition
                <input
                  className="diag-control"
                  value={sampleForm.condition}
                  onChange={(event) => setSampleForm((prev) => ({ ...prev, condition: event.target.value }))}
                  required
                />
              </label>

              <label className="diag-field diag-field-full diag-checkbox">
                <input
                  type="checkbox"
                  checked={sampleForm.accepted}
                  onChange={(event) => setSampleForm((prev) => ({ ...prev, accepted: event.target.checked }))}
                />
                Sample accepted for laboratory testing
              </label>

              {!sampleForm.accepted && (
                <label className="diag-field diag-field-full">
                  Rejection Reason
                  <textarea
                    className="diag-control"
                    rows="3"
                    value={sampleForm.rejectionReason}
                    onChange={(event) => setSampleForm((prev) => ({ ...prev, rejectionReason: event.target.value }))}
                    required
                  />
                </label>
              )}

              <div className="diag-form-actions diag-field-full">
                <button type="submit" className="diag-primary-button" disabled={isSavingSample}>
                  <Plus size={16} /> {isSavingSample ? 'Saving…' : 'Mark Sample Collected'}
                </button>
              </div>
            </form>
          </Panel>

          <Panel title="Pending Patient Visits for Sample Collection" subtitle={`${awaitingSample.length} patients notified on their portal`}>
            <Table
              emptyTitle="No pending sample collections"
              emptyMessage="All sample-required orders have already been collected."
              columns={[
                { key: 'patientName', label: 'Patient' },
                { key: 'testType', label: 'Test Type' },
                {
                  key: 'notify',
                  label: 'Notification Status',
                  render: () => <StatusBadge>Patient Notified to Visit</StatusBadge>,
                },
                {
                  key: 'action',
                  label: '',
                  render: (o) => (
                    <button
                      type="button"
                      className="diag-secondary-button diag-compact-button"
                      onClick={() => setSampleForm((prev) => ({ ...prev, orderId: o.id, sampleType: o.specimen || o.testType }))}
                    >
                      Select
                    </button>
                  ),
                },
              ]}
              rows={awaitingSample}
            />
          </Panel>
        </div>

        <Panel title="Sample Tracking Register" subtitle="Collected and pending specimens linked to test orders">
          <Table
            columns={[
              { key: 'id', label: 'Order ID' },
              { key: 'sampleId', label: 'Sample ID', render: (o) => o.sampleId || 'Pending visit' },
              { key: 'patientName', label: 'Patient' },
              { key: 'testType', label: 'Test Type' },
              { key: 'sampleCondition', label: 'Condition', render: (o) => o.sampleCondition || (o.sampleRequired ? 'Awaiting collection' : 'No sample required') },
              { key: 'status', label: 'Status', render: (o) => <StatusBadge>{o.status}</StatusBadge> },
            ]}
            rows={sampleEligibleOrders}
          />
        </Panel>
      </>
    );
  };

  const renderTests = () => {
    const visibleTests = orders.filter((o) => labFilter === 'All statuses' || o.status === labFilter);
    return (
      <>
        <PageHeading
          eyebrow="Laboratory Workflow"
          title="Laboratory Tests"
          description="Update test status after sample collection and completion, and upload the test report directly from here."
        />
        <Panel title="Active &amp; Completed Laboratory Tests" subtitle={`${visibleTests.length} clinical tests`}>
          <div className="diag-toolbar diag-toolbar-wrap">
            <select
              className="diag-control"
              aria-label="Filter laboratory tests by status"
              value={labFilter}
              onChange={(event) => setLabFilter(event.target.value)}
            >
              <option>All statuses</option>
              {['Ordered', 'Awaiting Sample Collection', 'Accepted', 'Sample Collected', 'Processing', 'Completed', 'Report Ready'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {isLoadingOrders && <span className="diag-muted">Refreshing tests…</span>}
          </div>

          <Table
            emptyTitle="No laboratory tests matching filter"
            emptyMessage="Doctor-ordered tests appear here for status updates and report uploads."
            columns={[
              { key: 'id', label: 'Order ID' },
              {
                key: 'patientName',
                label: 'Patient',
                render: (o) => (
                  <div className="diag-person">
                    <strong>{o.patientName}</strong>
                    <small>{o.patientId || '—'}</small>
                  </div>
                ),
              },
              { key: 'testType', label: 'Test Type' },
              {
                key: 'orderedBy',
                label: 'Doctor / PHC',
                render: (o) => (
                  <div>
                    {o.orderedBy || 'Doctor'}
                    <small className="diag-subcell">{o.phcName || 'PHC'}</small>
                  </div>
                ),
              },
              {
                key: 'sampleId',
                label: 'Sample Status',
                render: (o) =>
                  o.sampleCollected
                    ? `Collected (${o.sampleId || 'SMP'})`
                    : o.sampleRequired
                      ? 'Awaiting sample (Patient notified)'
                      : 'No sample needed',
              },
              { key: 'status', label: 'Status', render: (o) => <StatusBadge>{o.status}</StatusBadge> },
              {
                key: 'progress',
                label: 'Status Update & Report Upload',
                render: (o) => (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                    {['Ordered', 'Awaiting Sample Collection', 'Accepted'].includes(o.status) && o.sampleRequired && !o.sampleCollected && (
                      <button
                        type="button"
                        className="diag-secondary-button diag-compact-button"
                        onClick={() =>
                          handleUpdateOrderStatus(o, 'Sample Collected', {
                            sampleCollected: true,
                            sampleId: createDiagnosticId('SMP', orders.filter((x) => x.sampleId).map((x) => ({ id: x.sampleId }))),
                            sampleCollectedAt: new Date().toISOString(),
                            sampleCondition: 'Received at lab',
                          })
                        }
                      >
                        Mark Sample Collected
                      </button>
                    )}
                    {((['Ordered', 'Accepted'].includes(o.status) && !o.sampleRequired) || o.status === 'Sample Collected') && (
                      <button
                        type="button"
                        className="diag-secondary-button diag-compact-button"
                        onClick={() => handleUpdateOrderStatus(o, 'Processing')}
                      >
                        Start Processing
                      </button>
                    )}
                    {o.status === 'Processing' && (
                      <button
                        type="button"
                        className="diag-secondary-button diag-compact-button"
                        onClick={() => handleUpdateOrderStatus(o, 'Completed')}
                      >
                        Mark Completed
                      </button>
                    )}
                    {o.status === 'Completed' && (
                      <button
                        type="button"
                        className="diag-primary-button diag-compact-button"
                        onClick={() => {
                          setUploadOrder(o);
                          setReportError('');
                        }}
                      >
                        <Upload size={14} /> Upload Test Report
                      </button>
                    )}
                    {o.status === 'Report Ready' && (
                      <button
                        type="button"
                        className="diag-text-button"
                        onClick={() => handleNav('Report Management')}
                      >
                        View Report
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            rows={visibleTests}
          />

          {uploadOrder && (
            <form
              className="diag-form-grid"
              onSubmit={handleUploadReportSubmit}
              style={{ marginTop: '20px', padding: '18px', border: '1px solid #cbd5e1', borderRadius: '12px', background: '#f8fafc' }}
            >
              <strong className="diag-field-full">
                Upload Test Report · {uploadOrder.testType} for {uploadOrder.patientName} ({uploadOrder.patientId || uploadOrder.id})
              </strong>
              <label className="diag-field">
                Report Date
                <input
                  className="diag-control"
                  type="date"
                  required
                  value={reportForm.reportDate}
                  onChange={(event) => setReportForm((prev) => ({ ...prev, reportDate: event.target.value }))}
                />
              </label>
              <label className="diag-field">
                Sample Reference
                <input className="diag-control" value={uploadOrder.sampleId || (uploadOrder.sampleRequired ? 'Collected' : 'Not required')} readOnly />
              </label>
              <label className="diag-field diag-field-full">
                Diagnostic Findings
                <textarea
                  className="diag-control"
                  rows="4"
                  required
                  maxLength={4000}
                  placeholder="Enter laboratory findings and test observations..."
                  value={reportForm.findings}
                  onChange={(event) => setReportForm((prev) => ({ ...prev, findings: event.target.value }))}
                />
              </label>
              <label className="diag-field diag-field-full">
                Upload PDF Test Report (maximum 10 MB)
                <input
                  className="diag-control"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(event) => setReportForm((prev) => ({ ...prev, file: event.target.files?.[0] || null }))}
                />
              </label>
              {reportError && (
                <p role="alert" className="diag-field-full" style={{ margin: 0, color: '#b91c1c', fontWeight: 700 }}>
                  {reportError}
                </p>
              )}
              <div className="diag-form-actions diag-field-full">
                <button
                  type="button"
                  className="diag-secondary-button"
                  onClick={() => { setUploadOrder(null); setReportError(''); }}
                >
                  Cancel
                </button>
                <button type="submit" className="diag-primary-button" disabled={isUploadingReport}>
                  <Upload size={15} /> {isUploadingReport ? 'Uploading report…' : 'Save & Upload Test Report'}
                </button>
              </div>
            </form>
          )}
        </Panel>
      </>
    );
  };

  const renderReports = () => (
    <>
      <PageHeading
        eyebrow="Report Archive"
        title="Report Management"
        description="All uploaded laboratory and diagnostic test reports are archived and downloadable here."
      />
      <Panel title="Uploaded Diagnostic Reports" subtitle={`${filteredReports.length} reports available`}>
        <div className="diag-toolbar diag-toolbar-wrap">
          <SearchBox
            value={reportSearch}
            onChange={setReportSearch}
            placeholder="Search patient, test type, PHC, file name..."
          />
          <select
            className="diag-control"
            value={reportTypeFilter}
            onChange={(event) => setReportTypeFilter(event.target.value)}
            aria-label="Filter reports by test type"
          >
            <option>All test types</option>
            {Array.from(new Set(allReports.map((r) => r.testType).filter(Boolean))).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select
            className="diag-control"
            value={reportPhcFilter}
            onChange={(event) => setReportPhcFilter(event.target.value)}
            aria-label="Filter reports by PHC"
          >
            <option>All PHCs</option>
            {Array.from(new Set(allReports.map((r) => r.phc).filter(Boolean))).map((phc) => (
              <option key={phc}>{phc}</option>
            ))}
          </select>
          <input
            className="diag-control"
            type="date"
            value={reportDateFilter}
            aria-label="Filter reports from date"
            onChange={(event) => setReportDateFilter(event.target.value)}
          />
        </div>
        <Table
          emptyTitle="No reports uploaded yet"
          emptyMessage="Upload test reports under Laboratory Tests to view and download them here."
          columns={[
            { key: 'id', label: 'Report ID' },
            {
              key: 'patientName',
              label: 'Patient',
              render: (r) => (
                <div className="diag-person">
                  <strong>{r.patientName}</strong>
                  <small>{r.patientId}</small>
                </div>
              ),
            },
            { key: 'testType', label: 'Test Type' },
            { key: 'phc', label: 'PHC' },
            { key: 'reportDate', label: 'Report Date' },
            { key: 'fileName', label: 'File Name' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge>{r.status}</StatusBadge> },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => (
                <div className="diag-row-actions">
                  <button type="button" title="View report details" onClick={() => setModal({ type: 'report-preview', record: r })}>
                    <Eye size={14} />
                  </button>
                  <button type="button" title="Download PDF" onClick={() => handleDownloadReport(r)}>
                    <Download size={14} />
                  </button>
                </div>
              ),
            },
          ]}
          rows={filteredReports}
        />
      </Panel>
    </>
  );

  const renderConnections = () => (
    <>
      <PageHeading
        eyebrow="Care Network Communication"
        title="PHC & Doctor Connections"
        description="PHC and Doctor communication happens strictly through live Chat."
      />
      <ClinicalChatModal
        embedded
        currentUser={user}
        patients={knownPatients}
        defaultRecipientRole="all"
        title="PHC & Doctor Chat"
        subtitle="Real-time clinical messaging between Diagnostic Centre Staff, PHC Medical Officers, and Specialist Doctors"
      />
    </>
  );

  const renderAnalytics = () => {
    const inRange = (date) => !date || ((!analyticsFrom || date >= analyticsFrom) && (!analyticsTo || date <= analyticsTo));
    const filteredOrders = orders.filter((o) => inRange(String(o.createdAt || '').slice(0, 10)));
    const phcs = Array.from(new Set(filteredOrders.map((o) => o.phcName || 'PHC'))).map((phc) => ({
      label: phc.replace(/\s*PHC$/i, ''),
      count: filteredOrders.filter((o) => (o.phcName || 'PHC') === phc).length,
    }));

    const downloadCsv = () => {
      const rows = [
        ['Order ID', 'Patient ID', 'Patient Name', 'Test Type', 'PHC', 'Ordering Doctor', 'Sample Required', 'Status', 'Created Date'],
        ...filteredOrders.map((o) => [
          o.id,
          o.patientId,
          o.patientName,
          o.testType,
          o.phcName || '',
          o.orderedBy || '',
          o.sampleRequired ? 'Yes' : 'No',
          o.status,
          String(o.createdAt || '').slice(0, 10),
        ]),
      ];
      const csv = rows.map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'aarogya-diagnostic-staff-analytics.csv';
      link.click();
      URL.revokeObjectURL(url);
      onToast?.('Diagnostic operations CSV exported.');
    };

    return (
      <>
        <PageHeading
          eyebrow="Operations"
          title="Analytics & Reports"
          description="Operational summary across doctor-ordered tests, sample collection, and uploaded reports."
          actions={
            <div className="diag-analytics-filters">
              <label>
                From
                <input
                  className="diag-control"
                  type="date"
                  value={analyticsFrom}
                  max={analyticsTo || undefined}
                  onChange={(event) => setAnalyticsFrom(event.target.value)}
                />
              </label>
              <label>
                To
                <input
                  className="diag-control"
                  type="date"
                  value={analyticsTo}
                  min={analyticsFrom || undefined}
                  onChange={(event) => setAnalyticsTo(event.target.value)}
                />
              </label>
              <button type="button" className="diag-secondary-button" onClick={downloadCsv}>
                <Download size={15} /> Export CSV
              </button>
            </div>
          }
        />
        <div className="diag-metrics-grid diag-analytics-metrics">
          <MetricCard title="Doctor Test Requests" value={filteredOrders.length} note="In selected range" icon={ClipboardList} tone="orange" />
          <MetricCard title="Completed / Ready" value={filteredOrders.filter((o) => ['Completed', 'Report Ready'].includes(o.status)).length} note="Processed" icon={CheckCircle2} tone="green" />
          <MetricCard title="Sample Collection Pending" value={filteredOrders.filter((o) => o.sampleRequired && !o.sampleCollected).length} note="Patient notified" icon={FlaskConical} tone="blue" />
          <MetricCard title="Reports Archived" value={allReports.length} note="Report Management" icon={FileCheck2} tone="teal" />
        </div>
        <div className="diag-charts-grid">
          <MiniBars
            title="PHC-wise Test Requests"
            subtitle="Orders by referring PHC"
            labels={phcs.length ? phcs.map((i) => i.label) : ['No orders']}
            values={phcs.length ? phcs.map((i) => i.count) : [0]}
          />
          <DonutBreakdown orders={filteredOrders} />
        </div>
      </>
    );
  };

  const renderSettings = (profileOnly = false) => {
    const saveSettings = (event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const next = { ...demoState, settings: { ...demoState.settings } };
      ['centreName', 'centreId', 'address', 'district', 'mandal', 'contact', 'email', 'staff', 'notifications'].forEach((key) => {
        const val = values.get(key);
        if (val !== null) next.settings[key] = String(val).trim();
      });
      if (commitDemo(next, 'Diagnostic centre staff settings updated.')) setSettingsEdit(false);
    };

    return (
      <>
        <PageHeading
          eyebrow={profileOnly ? 'Account Profile' : 'Centre Configuration'}
          title={profileOnly ? 'Profile' : 'Settings'}
          description="Diagnostic Centre Staff dashboard settings and account details."
          actions={!settingsEdit && (
            <button type="button" className="diag-secondary-button" onClick={() => setSettingsEdit(true)}>
              Edit Profile
            </button>
          )}
        />
        <Panel title={profileOnly ? 'Signed-in Diagnostic Staff Profile' : 'Diagnostic Centre Configuration'}>
          <form key={settingsEdit ? 'editing' : JSON.stringify(demoState.settings)} className="diag-form-grid diag-settings-form" onSubmit={saveSettings}>
            {[
              ['centreName', 'Diagnostic centre name'],
              ['centreId', 'Centre ID'],
              ['address', 'Address'],
              ['district', 'District'],
              ['mandal', 'Mandal'],
              ['contact', 'Contact number'],
              ['email', 'Email'],
              ['staff', 'Assigned staff'],
              ['notifications', 'Notification settings'],
            ].map(([key, label]) => (
              <label className="diag-field" key={key}>
                {label}
                <input className="diag-control" name={key} defaultValue={demoState.settings[key]} readOnly={!settingsEdit} />
              </label>
            ))}
            <label className="diag-field">
              Access Role
              <input className="diag-control" value={roleName} readOnly />
            </label>
            {settingsEdit && (
              <div className="diag-form-actions diag-field-full">
                <button type="submit" className="diag-primary-button">Save Changes</button>
                <button type="button" className="diag-secondary-button" onClick={() => setSettingsEdit(false)}>Cancel</button>
              </div>
            )}
          </form>
        </Panel>
      </>
    );
  };

  const content = activeNav === 'Dashboard'
    ? renderOverview()
    : activeNav === 'Patient Records'
      ? renderPatients()
      : activeNav === 'Test Requests'
        ? renderRequests()
        : activeNav === 'Sample Collection'
          ? renderSamples()
          : activeNav === 'Laboratory Tests'
            ? renderTests()
            : activeNav === 'Report Management'
              ? renderReports()
              : activeNav === 'PHC & Doctor Connections'
                ? renderConnections()
                : activeNav === 'Analytics & Reports'
                  ? renderAnalytics()
                  : activeNav === 'Profile'
                    ? renderSettings(true)
                    : renderSettings(false);

  return (
    <div className="dashboard-root diag-dashboard-root">
      <div className="dashboard-watermark-bg" aria-hidden="true">
        <img src="/caduceus-watermark.png" alt="" className="watermark-img" />
      </div>
      <DashboardNavbar
        dashboardTitle="Diagnostic Centre Staff Dashboard"
        userName={actor}
        userRole={roleName}
        userRegId={user?.regId || 'LAB-ASR-001'}
        userFacility={facilityName}
        userMandal={user?.mandal || 'Paderu'}
        userAvatar={user?.avatar || ''}
        demoMode={demoMode}
        notificationCount={pendingSamples.length}
        onSwitchDashboard={onSwitchDashboard}
        onChangePassword={onChangePassword}
        onLogout={onLogout}
      />
      <div className="dash-main-layout full-display">
        <div className="dash-top-menu-bar">
          <Sidebar
            activeNav={activeNav}
            onNavSelect={handleNav}
            isMenuOpen={menuOpen}
            onToggleMenu={() => setMenuOpen((prev) => !prev)}
            menuTitle="Diagnostic Staff Menu"
            customItems={menuItems}
          />
          <span className="diag-layout-context">
            <MapPin size={14} /> {facilityName}
            {demoMode && <span className="diag-inline-demo-label">DEMO MODE</span>}
          </span>
        </div>
        <main className="dash-content-canvas diag-content-canvas">
          <div className="diag-content-column">{content}</div>
        </main>
      </div>
      <footer className="dash-bottom-footer">
        <div className="footer-swoosh" />
        <span>© 2026 <strong>Aarogya Drishti</strong> Diagnostic Centre Staff</span>
        <span><ShieldCheck size={12} /> Clinical Testing &amp; Report Management</span>
      </footer>

      {modal && (
        <div
          className="dash-modal-backdrop diag-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <section className="dash-modal diag-modal" role="dialog" aria-modal="true" aria-labelledby="diag-modal-title">
            <div className="diag-modal-heading">
              <div>
                <span className="diag-eyebrow">Diagnostic Centre Staff</span>
                <h2 id="diag-modal-title">
                  {modal.type === 'patient-details'
                    ? `Patient Record · ${modal.record.patientName}`
                    : modal.type === 'request-details'
                      ? `Test Request · ${modal.record.id}`
                      : 'Diagnostic Report Details'}
                </h2>
              </div>
              <button type="button" className="diag-icon-button" onClick={() => setModal(null)} aria-label="Close dialog">
                <X size={18} />
              </button>
            </div>

            {modal.type === 'request-details' && (
              <div className="diag-modal-body">
                <div className="diag-detail-grid">
                  {[
                    ['Order ID', modal.record.id],
                    ['Patient', `${modal.record.patientName} (${modal.record.patientId || '—'})`],
                    ['Test Type Requested', modal.record.testType],
                    ['Specimen', modal.record.specimen || '—'],
                    ['Ordering Doctor', modal.record.orderedBy || 'Doctor'],
                    ['PHC Facility', modal.record.phcName || '—'],
                    ['Sample Collection Required', modal.record.sampleRequired ? 'Yes (Patient Notified)' : 'No'],
                    ['Sample ID', modal.record.sampleId || 'Not yet collected'],
                    ['Priority', modal.record.urgency],
                    ['Status', modal.record.status],
                    ['Notes / Findings', modal.record.resultSummary || '—'],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {modal.type === 'patient-details' && (
              <div className="diag-modal-body">
                <div className="diag-patient-header">
                  <span><UserRound size={24} /></span>
                  <div>
                    <strong>{modal.record.patientName}</strong>
                    <small>{modal.record.id} · {modal.record.age} yrs · {modal.record.gender}</small>
                  </div>
                </div>
                <div className="diag-detail-grid">
                  {[
                    ['Mobile', modal.record.mobile],
                    ['Village / Mandal', `${modal.record.village}, ${modal.record.mandal}`],
                    ['PHC', modal.record.phc],
                    ['Medical History', modal.record.medicalHistory],
                    ['Ordering Doctor(s)', modal.record.orderedBy],
                    ['Sample Status', modal.record.sampleStatus],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
                <Panel title="Doctor-Requested Clinical Tests" subtitle="Tracked tests for this patient">
                  <Table
                    columns={[
                      { key: 'id', label: 'Order ID' },
                      { key: 'testType', label: 'Requested Test' },
                      { key: 'orderedBy', label: 'Ordering Doctor' },
                      { key: 'sampleId', label: 'Sample ID', render: (o) => o.sampleId || (o.sampleRequired ? 'Pending' : 'N/A') },
                      { key: 'status', label: 'Status', render: (o) => <StatusBadge>{o.status}</StatusBadge> },
                    ]}
                    rows={modal.record.orders || []}
                  />
                </Panel>
              </div>
            )}

            {modal.type === 'report-preview' && (
              <div className="diag-modal-body">
                <div className="diag-report-preview-head">
                  <div>
                    <span>{modal.record.id}</span>
                    <StatusBadge>{modal.record.status}</StatusBadge>
                  </div>
                  <h3>{modal.record.testType}</h3>
                  <p>{modal.record.patientName} · {modal.record.patientId} · {modal.record.reportDate}</p>
                </div>
                <div className="diag-report-preview-section">
                  <strong>Referring PHC</strong>
                  <p>{modal.record.phc}</p>
                  <strong>Diagnostic Findings</strong>
                  <p>{modal.record.findings}</p>
                  <strong>Uploaded By</strong>
                  <p>{modal.record.uploadedBy}</p>
                  <strong>Report File</strong>
                  <p>{modal.record.fileName}</p>
                </div>
                <div className="diag-form-actions">
                  <button type="button" className="diag-primary-button" onClick={() => handleDownloadReport(modal.record)}>
                    <Download size={15} /> Download PDF Report
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
