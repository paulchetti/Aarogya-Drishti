// The existing retry queue holds a pointer only. The key is non-exportable but
// stored on this device, so a shared browser profile still requires device protection.
async function transaction(mode, action) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('aarogya-device-screenings', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pending');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pending', mode);
      const request = action(tx.objectStore('pending'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function params(iv, owner, path) {
  return {name:'AES-GCM', iv, additionalData:new TextEncoder().encode(JSON.stringify([owner,path]))};
}

export async function storePendingPhoto(owner, path, body) {
  const id = crypto.randomUUID();
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const encrypted = await crypto.subtle.encrypt(params(iv,owner,path),key,bytes);
  await transaction('readwrite',store => store.add({key,iv,encrypted},id));
  return id;
}

export async function readPendingPhoto(id, owner, path) {
  const item = await transaction('readonly',store => store.get(id));
  if (!item) throw Error('Offline photo missing');
  const bytes = await crypto.subtle.decrypt(params(item.iv,owner,path),item.key,item.encrypted);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function removePendingPhoto(id) {
  return transaction('readwrite',store => store.delete(id));
}

// Unlike queued uploads, summaries never store their decryption key on device.
async function summaryKey(bytes, usage) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const id = 'summary:' + Array.from(new Uint8Array(digest)).join('-');
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage]);
  return {id, key};
}

export async function saveSummary(patient) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const {id, key} = await summaryKey(bytes, 'encrypt');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const savedAt = Date.now();
  const expiresAt = savedAt + 24 * 60 * 60 * 1000;
  const data = {
    savedAt, expiresAt, name: patient.name, patientId: patient.id, ageSex: patient.ageSex,
    events: (patient.timeline || []).slice(0, 10).map(({date, action}) => ({date, action})),
  };
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key,
    new TextEncoder().encode(JSON.stringify(data)));
  await transaction('readwrite', store => store.add({iv, encrypted, expiresAt}, id));
  return Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
}

export async function openSummary(code) {
  const raw = code.trim();
  if (!/^[a-f0-9]{32}$/i.test(raw)) throw Error('Invalid code');
  const {id, key} = await summaryKey(Uint8Array.from(raw.match(/../g), n => parseInt(n,16)), 'decrypt');
  const item = await transaction('readonly', store => store.get(id));
  if (!item) throw Error('Missing summary');
  const bytes = await crypto.subtle.decrypt({name:'AES-GCM', iv:item.iv}, key, item.encrypted);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (Date.now() >= data.expiresAt) {
    await removePendingPhoto(id);
    throw Error('Expired summary');
  }
  return {...data, id};
}

export function purgeExpiredSummaries() {
  return transaction('readwrite', store => {
    const request = store.openCursor(IDBKeyRange.bound('summary:', 'summary:~'));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.value.expiresAt <= Date.now()) cursor.delete();
      cursor.continue();
    };
    return request;
  });
}
