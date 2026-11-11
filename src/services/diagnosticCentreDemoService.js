const STORAGE_KEY = 'aarogya_diagnostic_centre_demo_v2';

const demoData = {
  patients: [
    {
      id: 'ADP-2026-0046',
      name: 'Appa Rao',
      age: 46,
      gender: 'Male',
      mobile: '+91 98480 12345',
      village: 'Vanabhasingi',
      mandal: 'G. Madugula',
      district: 'Alluri Sitharama Raju',
      phc: 'G. Madugula PHC',
      medicalHistory: 'Tobacco exposure noted; doctor requested biopsy testing.',
      referrals: 'Referred by Dr. Sandeep Kumar to Aarogya Diagnostic Centre, Paderu.',
    },
    {
      id: 'ADP-2026-0047',
      name: 'Savitri K.',
      age: 52,
      gender: 'Female',
      mobile: '+91 94912 77889',
      village: 'Chintapalli Main',
      mandal: 'Chintapalli',
      district: 'Alluri Sitharama Raju',
      phc: 'Chintapalli PHC',
      medicalHistory: 'No known drug allergies recorded.',
      referrals: 'Clinical testing requested by Dr. Sandeep Kumar.',
    },
    {
      id: 'ADP-2026-0048',
      name: 'Govinda Raju',
      age: 38,
      gender: 'Male',
      mobile: '+91 98480 55124',
      village: 'Araku Town',
      mandal: 'Araku Valley',
      district: 'Alluri Sitharama Raju',
      phc: 'Araku PHC',
      medicalHistory: 'Prior biopsy sample submitted for clinical test review.',
      referrals: 'Clinical testing requested by Dr. Ananya Varma.',
    },
  ],
  orders: [
    {
      id: 'LAB-DEMO-141',
      patientId: 'ADP-2026-0046',
      patientName: 'Appa Rao',
      testType: 'Oral lesion biopsy & histopathology',
      specimen: '4mm Punch Biopsy (Buccal Mucosa)',
      destinationLab: 'Aarogya Diagnostic Centre, Paderu',
      phcName: 'G. Madugula PHC',
      orderedBy: 'Dr. Sandeep Kumar',
      urgency: 'Urgent',
      status: 'Awaiting Sample Collection',
      sampleRequired: true,
      sampleCollected: false,
      sampleId: '',
      sampleCollectedAt: '',
      sampleCondition: '',
      resultSummary: '',
      reportDocId: '',
      reportFileName: '',
      createdAt: '2026-06-08T09:30:00.000Z',
    },
    {
      id: 'LAB-DEMO-142',
      patientId: 'ADP-2026-0047',
      patientName: 'Savitri K.',
      testType: 'Brush cytology',
      specimen: 'Oral brush sample',
      destinationLab: 'Aarogya Diagnostic Centre, Paderu',
      phcName: 'Chintapalli PHC',
      orderedBy: 'Dr. Sandeep Kumar',
      urgency: 'High',
      status: 'Processing',
      sampleRequired: true,
      sampleCollected: true,
      sampleId: 'SMP-2026-028',
      sampleCollectedAt: '2026-06-07T12:15',
      sampleCondition: 'Received in good condition',
      resultSummary: '',
      reportDocId: '',
      reportFileName: '',
      createdAt: '2026-06-07T10:15:00.000Z',
    },
    {
      id: 'LAB-DEMO-143',
      patientId: 'ADP-2026-0048',
      patientName: 'Govinda Raju',
      testType: 'Histopathology slide review (H&E)',
      specimen: 'Histopathology slide',
      destinationLab: 'Aarogya Diagnostic Centre, Paderu',
      phcName: 'Araku PHC',
      orderedBy: 'Dr. Ananya Varma',
      urgency: 'Routine',
      status: 'Report Ready',
      sampleRequired: true,
      sampleCollected: true,
      sampleId: 'SMP-2026-029',
      sampleCollectedAt: '2026-06-06T14:10',
      sampleCondition: 'Slides intact; identifiers verified',
      resultSummary: 'Mild epithelial hyperplasia noted. Correlate clinically at follow-up.',
      reportDocId: 'DOC-DEMO-040',
      reportFileName: 'govinda-raju-histopathology-report.pdf',
      createdAt: '2026-06-06T09:00:00.000Z',
    },
  ],
  reports: [
    {
      id: 'DOC-DEMO-040',
      labOrderId: 'LAB-DEMO-143',
      patientId: 'ADP-2026-0048',
      patientName: 'Govinda Raju',
      docType: 'Laboratory Test Report',
      title: 'Histopathology slide review (H&E) Report',
      testType: 'Histopathology slide review (H&E)',
      facility: 'Aarogya Diagnostic Centre, Paderu',
      phc: 'Araku PHC',
      doctor: 'Lakshmi N. Rao',
      uploadedBy: 'Lakshmi N. Rao',
      fileName: 'govinda-raju-histopathology-report.pdf',
      mimeType: 'application/pdf',
      notes: 'Test: Histopathology slide review (H&E)\nReport date: 2026-06-09\nDiagnostic findings: Mild epithelial hyperplasia noted. Correlate clinically at follow-up.',
      createdAt: '2026-06-09T14:00:00.000Z',
    },
  ],
  settings: {
    centreName: 'Aarogya Diagnostic Centre, Paderu',
    centreId: 'ADC-ASR-01',
    address: 'Area Hospital Road, Paderu',
    district: 'Alluri Sitharama Raju',
    mandal: 'Paderu',
    contact: '+91 89123 44000',
    email: 'diagnostics.paderu@aarogyadrishti.in',
    staff: 'Lakshmi N. Rao - Diagnostic Centre Staff',
    notifications: 'In-app & patient portal notifications',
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
    if (!parsed || !Array.isArray(parsed.orders) || !Array.isArray(parsed.patients)) {
      return cloneDemoData();
    }
    return { ...cloneDemoData(), ...parsed };
  } catch (error) {
    console.error('Unable to load diagnostic centre demo data; initializing fresh dataset:', error);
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
