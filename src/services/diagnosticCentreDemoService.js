const STORAGE_KEY = 'aarogya_diagnostic_centre_demo_v1';

const demoData = {
  patients: [
    { id: 'ADP-2026-0046', name: 'Appa Rao', age: 46, gender: 'Male', mobile: '+91 98480 12345', village: 'Vanabhasingi', mandal: 'G. Madugula', district: 'Alluri Sitharama Raju', phc: 'G. Madugula PHC', history: 'Oral lesion screening; biopsy requested', latestReport: 'Awaiting Verification', medicalHistory: 'Tobacco exposure noted; referred for diagnostic evaluation.', screeningHistory: 'Oral screening completed 08 Jun 2026; clinician referral recorded.', referrals: 'Referred by Dr. Sandeep Kumar to Area Hospital Paderu.' },
    { id: 'ADP-2026-0047', name: 'Savitri K.', age: 52, gender: 'Female', mobile: '+91 94912 77889', village: 'Chintapalli Main', mandal: 'Chintapalli', district: 'Alluri Sitharama Raju', phc: 'Chintapalli PHC', history: 'Brush cytology; oral mucosa review', latestReport: 'Completed', medicalHistory: 'No known drug allergies recorded.', screeningHistory: 'Oral screening completed 06 Jun 2026; follow-up requested.', referrals: 'Referred by Dr. Sandeep Kumar.' },
    { id: 'ADP-2026-0048', name: 'Govinda Raju', age: 38, gender: 'Male', mobile: '+91 98480 55124', village: 'Araku Town', mandal: 'Araku Valley', district: 'Alluri Sitharama Raju', phc: 'Araku PHC', history: 'Histopathology slide review', latestReport: 'Finalized', medicalHistory: 'Prior biopsy sample submitted for specialist review.', screeningHistory: 'Screening recorded 04 Jun 2026.', referrals: 'Referred by Dr. V. Madhavan.' },
    { id: 'ADP-2026-0049', name: 'Mangamma K.', age: 61, gender: 'Female', mobile: '+91 94912 38011', village: 'Minumuluru', mandal: 'Paderu', district: 'Alluri Sitharama Raju', phc: 'Paderu PHC', history: 'Oral lesion biopsy', latestReport: 'In Progress', medicalHistory: 'Diabetes reported by patient; verify with referring clinician.', screeningHistory: 'Screening completed 02 Jun 2026.', referrals: 'Referred by Dr. K. Prasad.' },
    { id: 'ADP-2026-0050', name: 'Rama Rao', age: 44, gender: 'Male', mobile: '+91 98480 11223', village: 'G. Madugula', mandal: 'G. Madugula', district: 'Alluri Sitharama Raju', phc: 'G. Madugula PHC', history: 'Oral lesion biopsy', latestReport: 'Pending', medicalHistory: 'Medical history not provided.', screeningHistory: 'Screening completed 01 Jun 2026.', referrals: 'Referred by Dr. Sandeep Kumar.' },
    { id: 'ADP-2026-0051', name: 'Kamala B.', age: 34, gender: 'Female', mobile: '+91 94912 38028', village: 'Paderu', mandal: 'Paderu', district: 'Alluri Sitharama Raju', phc: 'Paderu PHC', history: 'Complete blood count', latestReport: 'Completed', medicalHistory: 'No significant history provided.', screeningHistory: 'PHC appointment 10 Jun 2026.', referrals: 'Referred by Dr. R. Devi.' },
  ],
  requests: [
    { id: 'REQ-2026-141', patientId: 'ADP-2026-0046', patientName: 'Appa Rao', age: 46, gender: 'Male', district: 'Alluri Sitharama Raju', mandal: 'G. Madugula', village: 'Vanabhasingi', phc: 'G. Madugula PHC', doctor: 'Dr. Sandeep Kumar', test: 'Oral lesion biopsy & histopathology', date: '2026-06-08', priority: 'Urgent', status: 'Awaiting Collection', history: [{ status: 'Requested', actor: 'Dr. Sandeep Kumar', date: '2026-06-08T09:30:00.000Z', note: 'Doctor referral received.' }] },
    { id: 'REQ-2026-142', patientId: 'ADP-2026-0047', patientName: 'Savitri K.', age: 52, gender: 'Female', district: 'Alluri Sitharama Raju', mandal: 'Chintapalli', village: 'Chintapalli Main', phc: 'Chintapalli PHC', doctor: 'Dr. Sandeep Kumar', test: 'Brush cytology', date: '2026-06-07', priority: 'High', status: 'Processing', history: [{ status: 'Requested', actor: 'Dr. Sandeep Kumar', date: '2026-06-07T10:15:00.000Z', note: 'Request created.' }, { status: 'Accepted', actor: 'Lakshmi N. Rao', date: '2026-06-07T11:00:00.000Z', note: 'Accepted by diagnostic centre.' }] },
    { id: 'REQ-2026-143', patientId: 'ADP-2026-0048', patientName: 'Govinda Raju', age: 38, gender: 'Male', district: 'Alluri Sitharama Raju', mandal: 'Araku Valley', village: 'Araku Town', phc: 'Araku PHC', doctor: 'Dr. V. Madhavan', test: 'Histopathology slide review (H&E)', date: '2026-06-06', priority: 'Routine', status: 'Completed', history: [{ status: 'Requested', actor: 'Dr. V. Madhavan', date: '2026-06-06T09:00:00.000Z', note: 'Request created.' }, { status: 'Completed', actor: 'Dr. Ananya Varma', date: '2026-06-09T14:00:00.000Z', note: 'Pathology review completed.' }] },
    { id: 'REQ-2026-144', patientId: 'ADP-2026-0049', patientName: 'Mangamma K.', age: 61, gender: 'Female', district: 'Alluri Sitharama Raju', mandal: 'Paderu', village: 'Minumuluru', phc: 'Paderu PHC', doctor: 'Dr. K. Prasad', test: 'Oral lesion biopsy & histopathology', date: '2026-06-09', priority: 'High', status: 'Accepted', history: [{ status: 'Requested', actor: 'Dr. K. Prasad', date: '2026-06-09T08:30:00.000Z', note: 'Request received.' }, { status: 'Accepted', actor: 'Lakshmi N. Rao', date: '2026-06-09T09:15:00.000Z', note: 'Accepted by diagnostic centre.' }] },
    { id: 'REQ-2026-145', patientId: 'ADP-2026-0050', patientName: 'Rama Rao', age: 44, gender: 'Male', district: 'Alluri Sitharama Raju', mandal: 'G. Madugula', village: 'G. Madugula', phc: 'G. Madugula PHC', doctor: 'Dr. Sandeep Kumar', test: 'Oral lesion biopsy & histopathology', date: '2026-06-10', priority: 'Routine', status: 'Awaiting Verification', history: [{ status: 'Requested', actor: 'Dr. Sandeep Kumar', date: '2026-06-10T09:30:00.000Z', note: 'Request created.' }] },
    { id: 'REQ-2026-146', patientId: 'ADP-2026-0051', patientName: 'Kamala B.', age: 34, gender: 'Female', district: 'Alluri Sitharama Raju', mandal: 'Paderu', village: 'Paderu', phc: 'Paderu PHC', doctor: 'Dr. R. Devi', test: 'Complete blood count', date: '2026-06-10', priority: 'Routine', status: 'Completed', history: [{ status: 'Requested', actor: 'Dr. R. Devi', date: '2026-06-10T10:30:00.000Z', note: 'Request created.' }] },
  ],
  samples: [
    { id: 'SMP-2026-028', requestId: 'REQ-2026-142', patientId: 'ADP-2026-0047', patientName: 'Savitri K.', type: 'Oral brush sample', collectedAt: '2026-06-07T12:15', technician: 'Lakshmi N. Rao', condition: 'Received in good condition', status: 'Processing', history: [{ status: 'Collected', actor: 'Lakshmi N. Rao', date: '2026-06-07T12:15:00.000Z', note: 'Sample collected.' }] },
    { id: 'SMP-2026-029', requestId: 'REQ-2026-143', patientId: 'ADP-2026-0048', patientName: 'Govinda Raju', type: 'Histopathology slide', collectedAt: '2026-06-06T14:10', technician: 'Lakshmi N. Rao', condition: 'Slides intact; identifiers verified', status: 'Accepted', history: [{ status: 'Accepted', actor: 'Lakshmi N. Rao', date: '2026-06-06T14:10:00.000Z', note: 'Sample received and accepted.' }] },
    { id: 'SMP-2026-030', requestId: 'REQ-2026-145', patientId: 'ADP-2026-0050', patientName: 'Rama Rao', type: 'Histopathology tissue', collectedAt: '2026-06-10T10:20', technician: 'Lakshmi N. Rao', condition: 'Specimen received in good condition', status: 'Completed', history: [{ status: 'Collected', actor: 'Lakshmi N. Rao', date: '2026-06-10T10:20:00.000Z' }, { status: 'Accepted', actor: 'Lakshmi N. Rao', date: '2026-06-10T10:25:00.000Z' }, { status: 'Processing', actor: 'Lakshmi N. Rao', date: '2026-06-10T11:00:00.000Z' }, { status: 'Completed', actor: 'Lakshmi N. Rao', date: '2026-06-10T12:30:00.000Z' }] },
    { id: 'SMP-2026-031', requestId: 'REQ-2026-146', patientId: 'ADP-2026-0051', patientName: 'Kamala B.', type: 'Blood sample', collectedAt: '2026-06-10T11:10', technician: 'Lakshmi N. Rao', condition: 'Tube intact and labeled', status: 'Completed', history: [{ status: 'Collected', actor: 'Lakshmi N. Rao', date: '2026-06-10T11:10:00.000Z' }, { status: 'Accepted', actor: 'Lakshmi N. Rao', date: '2026-06-10T11:15:00.000Z' }, { status: 'Completed', actor: 'Lakshmi N. Rao', date: '2026-06-10T14:00:00.000Z' }] },
  ],
  tests: [
    { id: 'TST-2026-087', requestId: 'REQ-2026-141', patientId: 'ADP-2026-0046', patientName: 'Appa Rao', sampleId: '', name: 'Oral lesion biopsy & histopathology', doctor: 'Dr. Sandeep Kumar', collectedAt: '', technician: 'Unassigned', startedAt: '', status: 'New', history: [{ status: 'New', actor: 'System', date: '2026-06-08T09:30:00.000Z', note: 'Test request received.' }] },
    { id: 'TST-2026-088', requestId: 'REQ-2026-142', patientId: 'ADP-2026-0047', patientName: 'Savitri K.', sampleId: 'SMP-2026-028', name: 'Brush cytology', doctor: 'Dr. Sandeep Kumar', collectedAt: '2026-06-07', technician: 'Lakshmi N. Rao', startedAt: '2026-06-07', status: 'Processing', history: [{ status: 'Processing', actor: 'Lakshmi N. Rao', date: '2026-06-07T13:00:00.000Z', note: 'Processing started.' }] },
    { id: 'TST-2026-089', requestId: 'REQ-2026-143', patientId: 'ADP-2026-0048', patientName: 'Govinda Raju', sampleId: 'SMP-2026-029', name: 'Histopathology slide review (H&E)', doctor: 'Dr. V. Madhavan', collectedAt: '2026-06-06', technician: 'Lakshmi N. Rao', startedAt: '2026-06-06', status: 'Finalized', history: [{ status: 'Completed', actor: 'Dr. Ananya Varma', date: '2026-06-09T12:00:00.000Z', note: 'Pathology review complete.' }, { status: 'Finalized', actor: 'Dr. Ananya Varma', date: '2026-06-09T14:00:00.000Z', note: 'Report verified.' }] },
    { id: 'TST-2026-090', requestId: 'REQ-2026-145', patientId: 'ADP-2026-0050', patientName: 'Rama Rao', sampleId: 'SMP-2026-030', name: 'Oral lesion biopsy & histopathology', doctor: 'Dr. Sandeep Kumar', collectedAt: '2026-06-10', technician: 'Lakshmi N. Rao', startedAt: '2026-06-10', status: 'Awaiting Verification', history: [{ status: 'Awaiting Verification', actor: 'Lakshmi N. Rao', date: '2026-06-10T11:00:00.000Z', note: 'Processing completed; report submitted.' }] },
    { id: 'TST-2026-091', requestId: 'REQ-2026-146', patientId: 'ADP-2026-0051', patientName: 'Kamala B.', sampleId: 'SMP-2026-031', name: 'Complete blood count', doctor: 'Dr. R. Devi', collectedAt: '2026-06-10', technician: 'Lakshmi N. Rao', startedAt: '2026-06-10', status: 'Completed', history: [{ status: 'Completed', actor: 'Lakshmi N. Rao', date: '2026-06-10T15:00:00.000Z', note: 'Test run complete; report pending verification.' }] },
  ],
  reports: [
    { id: 'RPT-2026-040', testId: 'TST-2026-089', requestId: 'REQ-2026-143', sampleId: 'SMP-2026-029', patientId: 'ADP-2026-0048', patientName: 'Govinda Raju', testName: 'Histopathology slide review (H&E)', phc: 'Araku PHC', date: '2026-06-09', findings: 'Reviewed slides show epithelial changes. Correlate with clinical findings.', observations: 'Demo report; clinical correlation required.', pathologist: 'Dr. Ananya Varma', status: 'Finalized', verificationHistory: [{ action: 'Submitted for verification', actor: 'Lakshmi N. Rao', date: '2026-06-09T13:00:00.000Z' }, { action: 'Verified and finalized', actor: 'Dr. Ananya Varma', date: '2026-06-09T14:00:00.000Z' }], version: 1 },
    { id: 'RPT-2026-041', testId: 'TST-2026-090', requestId: 'REQ-2026-145', sampleId: 'SMP-2026-030', patientId: 'ADP-2026-0050', patientName: 'Rama Rao', testName: 'Oral lesion biopsy & histopathology', phc: 'G. Madugula PHC', date: '2026-06-10', findings: 'Awaiting authorized pathologist review.', observations: 'Demo data only. No diagnosis is represented.', pathologist: 'Dr. Ananya Varma', status: 'Awaiting Verification', verificationHistory: [{ action: 'Submitted for verification', actor: 'Lakshmi N. Rao', date: '2026-06-10T11:00:00.000Z' }], version: 1 },
  ],
  appointments: [
    { id: 'APT-2026-021', patientId: 'ADP-2026-0046', patientName: 'Appa Rao', date: '2026-06-13', time: '10:30', testName: 'Oral lesion biopsy & histopathology', phc: 'G. Madugula PHC', status: 'Scheduled', history: [] },
    { id: 'APT-2026-022', patientId: 'ADP-2026-0047', patientName: 'Savitri K.', date: '2026-06-11', time: '11:00', testName: 'Brush cytology', phc: 'Chintapalli PHC', status: 'Arrived', history: [{ action: 'Patient arrived', date: '2026-06-11T10:50:00.000Z' }] },
    { id: 'APT-2026-023', patientId: 'ADP-2026-0049', patientName: 'Mangamma K.', date: '2026-06-14', time: '09:30', testName: 'Oral lesion biopsy & histopathology', phc: 'Paderu PHC', status: 'Scheduled', history: [] },
  ],
  alerts: [
    { id: 'ALT-2026-007', patientId: 'ADP-2026-0050', patientName: 'Rama Rao', testId: 'TST-2026-090', description: 'Result submitted for clinician review; not clinically classified as critical.', status: 'Review Requested', notifications: [], history: [{ action: 'Review requested by referring clinician', date: '2026-06-10T11:00:00.000Z' }] },
  ],
  settings: {
    centreName: 'Aarogya Diagnostic Centre',
    centreId: 'ADC-ASR-01',
    address: 'Area Hospital Road, Paderu',
    district: 'Alluri Sitharama Raju',
    mandal: 'Paderu',
    contact: '+91 89123 44000',
    email: 'diagnostics.paderu@aarogyadrishti.in',
    staff: 'Lakshmi N. Rao - Laboratory Technician',
    pathologist: 'Dr. Ananya Varma, APMC-PATH-2026-001',
    notifications: 'Email and in-app alerts',
  },
};

function cloneDemoData() {
  return JSON.parse(JSON.stringify(demoData));
}

export function getDiagnosticCentreDemoData() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return cloneDemoData();
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.requests) || !Array.isArray(parsed.patients)) {
      throw new Error('Stored diagnostic centre demo data has an invalid shape.');
    }
    return { ...cloneDemoData(), ...parsed };
  } catch (error) {
    console.error('Unable to load diagnostic centre demo data; initializing a fresh demo dataset:', error);
    return cloneDemoData();
  }
}

export function saveDiagnosticCentreDemoData(data) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function createDiagnosticId(prefix, records = []) {
  const year = new Date().getFullYear();
  const latest = records.reduce((max, record) => {
    const match = String(record.id || '').match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${prefix}-${year}-${String(latest + 1).padStart(3, '0')}`;
}

export function makeDiagnosticHistoryEntry(status, actor, note = '') {
  return { status, actor, note, date: new Date().toISOString() };
}
