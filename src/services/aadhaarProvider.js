// Bind only a reviewed, bundled SDK. Never accept a provider from window or URL parameters.
// authenticate({signal}) runs hosted authentication and returns a single-use assertion.
// scan({signal}) owns local camera capture and UIDAI signature validation. Plain card
// QR is display-only. sharingAuthorized requires a separate approved sharing flow
// (e.g. Aadhaar App VC) and consent record. Never return raw QR, identifiers or photos.
export const aadhaarProvider = null;

// For approved browser integrations that accept the card's numeric QR locally.
// A provider with its own camera UI can implement scan({signal}) directly.
export async function scanCard(video, signal, verifyAndRequestSharing) {
  if (!globalThis.isSecureContext || !globalThis.BarcodeDetector ||
      typeof verifyAndRequestSharing !== 'function') throw new Error('Scanner unavailable');
  const detector = new BarcodeDetector({ formats: ['qr_code'] });
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false,
  });
  function stop() {
    stream.getTracks().forEach(track => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
  }
  signal.addEventListener('abort', stop, { once: true });
  let payload;
  try {
    signal.throwIfAborted();
    video.srcObject = stream;
    await video.play();
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      signal.throwIfAborted();
      const codes = await detector.detect(video);
      if (codes.length === 1 && /^\d{1,7089}$/.test(codes[0].rawValue)) {
        payload = codes[0].rawValue;
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
  signal.throwIfAborted();
  if (!payload) throw new Error('Scan timed out');
  return verifyAndRequestSharing(payload, { signal });
}

export function sharedFields(result, mode, mandals, catchment) {
  if (result?.signatureVerified !== true || result.sharingAuthorized !== true) return null;
  const { name, mandal, gender, age, hamlet } = result.fields || {};
  const validText = value => typeof value === 'string' && value.length <= 120 &&
    /\p{L}/u.test(value) && /^[\p{L}\p{M} .'’-]+$/u.test(value);
  if (!validText(name)) return null;
  const fields = { name: name.trim() };
  if (mandals.some(m => m.mandal === mandal)) {
    if (catchment && catchment.mandal !== mandal) return null;
    if (!catchment) fields.mandal = mandal;
  }
  if (mode === 'enroll') {
    if (['Male', 'Female', 'Other'].includes(gender)) fields.gender = gender;
    if (Number.isInteger(age) && age >= 0 && age <= 125) fields.age = String(age);
    if (validText(hamlet) && (fields.mandal || catchment?.mandal === mandal && mandal)) fields.hamlet = hamlet.trim();
  }
  return fields;
}
