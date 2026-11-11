// Demo-only diagnostic workspace. Kept separate from clinical records until diagnostic APIs are provisioned.
const KEY = 'aarogya_diagnostic_demo_v1';
export const diagnosticRequests = [
  { id: 'DR-26041', patientId: 'ADP-2026-0046', patient: 'Appa Rao', age: 52, gender: 'Male', district: 'ASR', mandal: 'G. Madugula', village: 'Gadiguda', phc: 'G. Madugula PHC', doctor: 'Dr. Sandeep Kumar', test: 'Oral lesion biopsy & histopathology', date: '11 Nov 2026', priority: 'Urgent', status: 'New', history: ['Requested by PHC'] },
  { id: 'DR-26040', patientId: 'ADP-2026-0051', patient: 'Savitri Janni', age: 43, gender: 'Female', district: 'ASR', mandal: 'Paderu', village: 'Minumuluru', phc: 'Paderu PHC', doctor: 'Dr. A. Madhavi', test: 'CBC & ESR', date: '11 Nov 2026', priority: 'Routine', status: 'Accepted', history: ['Requested by PHC', 'Accepted by centre'] },
  { id: 'DR-26039', patientId: 'ADP-2026-0038', patient: 'Somulu Korra', age: 61, gender: 'Male', district: 'ASR', mandal: 'Araku', village: 'Madagada', phc: 'Araku PHC', doctor: 'Dr. N. Ravi', test: 'Blood glucose (HbA1c)', date: '10 Nov 2026', priority: 'Routine', status: 'Sample Collected', history: ['Requested by PHC', 'Sample collected'] },
  { id: 'DR-26038', patientId: 'ADP-2026-0042', patient: 'Kumari Pangi', age: 36, gender: 'Female', district: 'ASR', mandal: 'Chintapalli', village: 'Lambasingi', phc: 'Chintapalli PHC', doctor: 'Dr. K. Ramesh', test: 'Histopathology', date: '10 Nov 2026', priority: 'Urgent', status: 'Awaiting Verification', history: ['Requested by PHC', 'Completed', 'Awaiting verification'] },
];

export function loadDiagnosticRequests() {
  try { return JSON.parse(localStorage.getItem(KEY)) || diagnosticRequests; } catch { return diagnosticRequests; }
}
export function saveDiagnosticRequests(rows) { localStorage.setItem(KEY, JSON.stringify(rows)); return rows; }
export function updateDiagnosticRequest(id, patch) {
  const rows = loadDiagnosticRequests().map((r) => r.id === id ? { ...r, ...patch } : r);
  return saveDiagnosticRequests(rows);
}
