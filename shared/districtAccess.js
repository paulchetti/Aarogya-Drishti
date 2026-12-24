export const isDistrictRole = designation => ['collector', 'district_admin'].includes(designation);

const routes = new Set([
  'GET /collector/overview', 'GET /collector/performance', 'GET /collector/records',
  'GET /district-actions', 'POST /district-actions',
  'GET /auth/session', 'POST /auth/logout', 'POST /auth/change-password',
]);
export const districtRouteAllowed = (method, path) => routes.has(method + ' ' + path);
