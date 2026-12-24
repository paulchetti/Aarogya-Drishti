import { afterEach, expect, it, vi } from 'vitest';
import { scanCard, sharedFields } from '../services/aadhaarProvider';

afterEach(() => vi.unstubAllGlobals());

it('rejects display-only data and imports only approved fields', () => {
  const fields = { name: 'Sample Name', age: 28, gender: 'Female', photo: 'x', aadhaar: 'x', phone: 'x' };
  const data = { signatureVerified: true, fields };
  expect(sharedFields(data, 'register', [])).toBeNull();
  data.sharingAuthorized = true;
  expect(sharedFields(data, 'register', [])).toEqual({ name: fields.name });
  expect(sharedFields(data, 'enroll', [])).toEqual({ name: fields.name, age: '28', gender: 'Female' });
  data.signatureVerified = false;
  expect(sharedFields(data, 'enroll', [])).toBeNull();
});

it('releases the camera before handing a single numeric code to the local verifier', async () => {
  const stop = vi.fn();
  const video = { play: vi.fn() };
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } });
  vi.stubGlobal('BarcodeDetector', class {
    async detect() { return [{ rawValue: '012345' }]; }
  });
  const verifier = vi.fn(code => {
    expect(stop).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(code).toBe('012345');
  });
  await scanCard(video, new AbortController().signal, verifier);
  expect(verifier).toHaveBeenCalledOnce();
});
