import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMocks = vi.hoisted(() => ({
  prepare: vi.fn(),
}));

vi.mock('../../server/db.js', () => ({
  db: { prepare: dbMocks.prepare },
  UPLOADS_DIR: '',
  mapEmployeeRow: vi.fn(),
  mapCitizenRow: vi.fn(),
  getAllPatientObjects: vi.fn(() => []),
}));

import { requireAuth, requireRole } from '../../server/authMiddleware.js';

function createDemoRequest() {
  const rawToken = 'test-demo-session';
  const secret = process.env.AUTH_SECRET || 'aarogya-drishti-itda-paderu-dev-secret-2026';
  const signature = crypto.createHmac('sha256', secret).update(rawToken).digest('hex').slice(0, 24);
  return {
    headers: { authorization: `Bearer ${rawToken}.${signature}` },
    socket: { remoteAddress: '127.0.0.1' },
  };
}

function createResponse() {
  return {
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('server-side demo session isolation', () => {
  beforeEach(() => {
    dbMocks.prepare.mockReturnValue({
      get: () => ({
        token: 'test-demo-session',
        user_type: 'demo',
        user_id: 'demo-user',
        designation: 'phc_officer',
        view_mode: 'phc_dashboard',
        demo_user_json: JSON.stringify({ id: 'demo-user', designation: 'phc_officer' }),
        expires_at: Date.now() + 60_000,
      }),
    });
  });

  it('rejects demo sessions from authenticated data endpoints', () => {
    const req = createDemoRequest();
    const res = createResponse();
    const next = vi.fn();

    requireAuth(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(res.body.message).toMatch(/Demo sessions cannot access production data/);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects demo sessions even when their demo designation matches a role gate', () => {
    const req = createDemoRequest();
    const res = createResponse();
    const next = vi.fn();

    requireRole('phc_officer')(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });
});
