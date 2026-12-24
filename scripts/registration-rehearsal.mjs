// Isolated rehearsal only. No production address, credentials or CLI entry point.
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const image = 'data:image/png;base64,' + png;
const label = 'Synthetic QA storage check 1405392';
// Fixed across retries. The two workflows use separate receipts.
class Stop extends Error {}
function check(condition, message) { if (!condition) throw new Stop(message); }

export async function verifyStorage(mode, credentials, report, port) {
  check(process.env.NODE_ENV === 'test', 'Requires isolated test environment.');
  check(Number.isInteger(port) && port > 0 && port <= 65535, 'Local test port required.');
  const base = 'http://127.0.0.1:' + port + '/api';
  check(['REGISTER','FOLLOWUP'].includes(mode), 'No test selected.');
  const submissionId = mode === 'REGISTER' ? '09bbdbec-af98-4816-8537-824ea4d4111f' : '0bc31051-9c3e-483c-a04d-10ea4b74e123';
  const request = async (path, token, body) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(90000),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization:'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    check(response.ok, 'HTTP ' + response.status + ' during ' + path.split('/')[1] + '.');
    return response;
  };
  async function api(...args) { return (await request(...args)).json(); }
  async function session(work) {
    const login = await api('/auth/login', null, { ...credentials, designation:'system_admin' });
    check(login.token, 'Fixture sign-in failed.');
    try {
      check(login.user?.role === 'system_admin', 'Administrator sign-in required.');
      const { persistence:p } = await api('/admin/system-state', login.token);
      check(p?.enabled && !p.pending && !p.lastError && p.lastSyncedAt, 'Database sync unconfirmed.');
      return await work(login.token);
    } finally {
      await api('/auth/logout', login.token, {});
    }
  }
  function validate(p) {
    check(/^ADP-[a-z0-9-]+$/i.test(p?.id || '') && p.status === 'synthetic_test' &&
      /synthetic/i.test(p.name) && p.assignedPhc?.id === 'PHC-TAJANGI',
      'Expected a clearly marked Tajangi synthetic record.');
    if (mode === 'REGISTER') check(p.name === label && p.offlineSubmission?.id === 'registration:' + submissionId,
      'Registration receipt mismatch.');
  }
  const id = await session(async token => {
    const {patients} = await api('/patients?q=' + encodeURIComponent(mode === 'REGISTER' ? label : 'ADP-12345'), token);
    if (mode === 'REGISTER') {
      check(patients.length <= 1, 'Multiple test registrations. Review before proceeding.');
      if (patients.length) {
        validate(patients[0]);
        report('Existing receipt found. Readback only.');
        return patients[0].id;
      }
      const {patient} = await api('/patients', token, {
        submissionId, name:label, age:32, gender:'Male', mandal:'Chintapalle', village:'Tajangi',
        phcId:'PHC-TAJANGI', status:'synthetic_test', email:'storage-1405392@example.invalid',
        consents:{dataProcessingConsent:true,imagingConsent:true}, oralPhotos:[{site:label,url:image}],
      });
      validate(patient);
      report('Synthetic registration acknowledged.');
      return patient.id;
    }
    check(patients.length === 1, 'Need exactly one synthetic record for a follow-up.');
    const p = patients[0];
    validate(p);
    check(p.id === 'ADP-12345' && p.name === 'Synthetic Test', 'Expected the local follow-up fixture.');
    if (!p.oralPhotos?.some(photo => photo.submissionId === submissionId)) {
      check(!p.oralPhotos?.length, 'Existing photos require review before any write.');
      await api('/patients/' + p.id + '/screening', token, {submissionId,site:label,image,imagingConsent:true});
      report('Synthetic follow-up acknowledged.');
    }
    return p.id;
  });
  await session(async token => {
    const {patient} = await api('/patients/' + id, token);
    validate(patient);
    check(patient.id === id, 'Unexpected record on readback.');
    const photos = patient.oralPhotos?.filter(photo => photo.site === label);
    check(photos?.length === 1, 'Expected one test photo.');
    const url = photos[0].url;
    if (url === image) throw new Stop('Image recovered inline. Private file storage unverified.');
    check(/^\/api\/media\/MED-\d+-[a-f0-9]{8}$/.test(url), 'Unexpected media path.');
    const file = await request(url.slice(4), token);
    check(file.headers.get('content-type')?.split(';')[0] === 'image/png' &&
      file.headers.get('cache-control')?.includes('no-store') &&
      Buffer.from(await file.arrayBuffer()).toString('base64') === png, 'Photo readback failed.');
    const anon = await fetch(base + url.slice(4), {redirect:'error',signal:AbortSignal.timeout(20000)});
    await anon.body?.cancel();
    check(anon.status === 401, 'Unexpected anonymous access response.');
  });
  report('PASS. Fresh login, matching test record and exact image bytes. Anonymous read denied. Signed out.');
}
