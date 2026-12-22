import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

export type OperationalRole =
  | 'Fleet Manager'
  | 'Dispatcher'
  | 'Workshop Supervisor'
  | 'Accountant'
  | 'Administrator'
  | 'Maintenance Stores User'
  | 'Site Supervisor User'
  | 'Reconcile Incharge User'
  | 'Unauthorized';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
  role: OperationalRole;
  department?: string;
  isAllMines: boolean;
  allowedMines: string[];
  isUnassigned: boolean;
}

export const AUTH_COOKIE_NAME = 'uptoware_sid';

export const DEMO_ACCOUNTS: Record<string, { name: string; role: OperationalRole; roles: string[] }> = {
  'user1@uptoware.com': {
    name: 'User Id - 1',
    role: 'Maintenance Stores User',
    roles: ['Workshop Supervisor', 'Item Manager', 'Stock Manager', 'HR User'],
  },
  'user2@uptoware.com': {
    name: 'User Id - 2',
    role: 'Site Supervisor User',
    roles: ['Dispatcher', 'Fleet User'],
  },
  'user3@uptoware.com': {
    name: 'User Id - 3',
    role: 'Reconcile Incharge User',
    roles: ['Fleet Manager', 'Dispatcher', 'Fleet User'],
  },
  'demo.admin@uptoware.com': {
    name: 'Demo Admin',
    role: 'Administrator',
    roles: [
      'Administrator',
      'System Manager',
      'Fleet Manager',
      'Stock Manager',
      'Item Manager',
      'Store Manager',
      'Purchase Manager',
      'HR Manager',
    ],
  },
  'fleet.manager@uptoware.com': {
    name: 'Fleet Manager',
    role: 'Fleet Manager',
    roles: ['Fleet Manager', 'Fleet User', 'Dispatcher'],
  },
  'dispatcher@uptoware.com': {
    name: 'Trip Dispatcher',
    role: 'Dispatcher',
    roles: ['Dispatcher', 'Fleet User'],
  },
  'workshop.supervisor@uptoware.com': {
    name: 'Workshop Supervisor',
    role: 'Workshop Supervisor',
    roles: ['Workshop Supervisor', 'Item Manager', 'Stock Manager'],
  },
  'accountant@uptoware.com': {
    name: 'Financial Accountant',
    role: 'Accountant',
    roles: ['Accountant', 'Accounts User', 'Accounts Manager'],
  },
};

/**
 * Maps a list of Frappe roles to a primary operational role.
 * Resolves deterministically according to operational hierarchy.
 */
export function mapFrappeRolesToOperationalRole(roles: string[]): OperationalRole {
  if (roles.includes('System Manager') || roles.includes('Administrator') || roles.includes('Fleet Head Office Admin')) {
    return 'Administrator';
  }
  if (roles.includes('Maintenance Stores User')) {
    return 'Maintenance Stores User';
  }
  if (roles.includes('Site Supervisor User')) {
    return 'Site Supervisor User';
  }
  if (roles.includes('Reconcile Incharge User')) {
    return 'Reconcile Incharge User';
  }
  if (roles.includes('Fleet Manager')) {
    return 'Fleet Manager';
  }
  if (roles.includes('Dispatcher')) {
    return 'Dispatcher';
  }
  if (roles.includes('Workshop Supervisor')) {
    return 'Workshop Supervisor';
  }
  if (roles.includes('Accountant') || roles.includes('Accounts Manager')) {
    return 'Accountant';
  }
  return 'Unauthorized';
}

export type PermissionAction = 'view' | 'manage' | 'full';

/**
 * Authoritative Centralized Permission Matrix
 * Governs operational authorization across modules.
 */
export const PERMISSION_MATRIX: Record<
  string,
  { view: OperationalRole[]; manage?: OperationalRole[]; full: OperationalRole[] }
> = {
  dashboard: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  vehicles: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Administrator'],
    full: ['Administrator'],
  },
  drivers: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Administrator'],
    full: ['Administrator'],
  },
  mineSites: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Administrator'],
    full: ['Administrator'],
  },
  trips: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Administrator'],
    full: ['Administrator'],
  },
  dispatch: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Administrator'],
    full: ['Administrator'],
  },
  weighbridge: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Administrator'],
    full: ['Administrator'],
  },
  fuel: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  maintenance: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  breakdowns: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  spareParts: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  inventory: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  warehouses: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  stockMovements: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  suppliers: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  purchaseOrders: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Maintenance Stores User', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Maintenance Stores User', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  expenses: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  procurement: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  finance: {
    view: ['Fleet Manager', 'Accountant', 'Administrator'],
    manage: ['Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  revenue: {
    view: ['Fleet Manager', 'Accountant', 'Administrator'],
    manage: ['Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  collections: {
    view: ['Fleet Manager', 'Accountant', 'Administrator'],
    manage: ['Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  profitability: {
    view: ['Fleet Manager', 'Accountant', 'Administrator'],
    manage: ['Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  financialReports: {
    view: ['Fleet Manager', 'Accountant', 'Administrator'],
    manage: ['Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  insurance: {
    view: ['Fleet Manager', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Administrator'],
    full: ['Administrator'],
  },
  compliance: {
    view: ['Fleet Manager', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Administrator'],
    full: ['Administrator'],
  },
  alerts: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  approvals: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    full: ['Administrator'],
  },
  admin: {
    view: ['Administrator'],
    manage: ['Administrator'],
    full: ['Administrator'],
  },
  settings: {
    view: ['Fleet Manager', 'Administrator'],
    manage: ['Administrator'],
    full: ['Administrator'],
  },
  documents: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Maintenance Stores User', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Maintenance Stores User', 'Administrator'],
    full: ['Administrator'],
  },
  shifts: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Administrator'],
    full: ['Administrator'],
  },
  employees: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Administrator'],
    full: ['Administrator'],
  },
  attendance: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Workshop Supervisor', 'Administrator'],
    full: ['Administrator'],
  },
  leads: {
    view: ['Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'Administrator'],
    manage: ['Fleet Manager', 'Dispatcher', 'Administrator'],
    full: ['Administrator'],
  },
};

export const ALL_MANAGED_ROLES: OperationalRole[] = [
  'Fleet Manager',
  'Dispatcher',
  'Workshop Supervisor',
  'Accountant',
  'Maintenance Stores User',
  'Site Supervisor User',
  'Reconcile Incharge User',
  'Administrator',
];

const SPECIALIZED_DEFAULTS: Record<string, { view: string[]; manage: string[] }> = {
  'Maintenance Stores User': {
    view: ['dashboard', 'vehicles', 'drivers', 'mineSites', 'employees', 'shifts', 'leads', 'alerts', 'documents'],
    manage: ['fuel', 'maintenance', 'breakdowns', 'spareParts', 'inventory', 'warehouses', 'stockMovements', 'suppliers', 'purchaseOrders', 'procurement', 'attendance'],
  },
  'Site Supervisor User': {
    view: ['dashboard', 'vehicles', 'drivers', 'mineSites', 'shifts', 'leads'],
    manage: ['trips', 'dispatch'],
  },
  'Reconcile Incharge User': {
    view: ['dashboard', 'vehicles', 'drivers', 'mineSites', 'shifts', 'leads'],
    manage: ['trips', 'dispatch', 'weighbridge'],
  },
};

const RBAC_OVERRIDES_PATH = path.join(process.cwd(), '.rbac-overrides.json');
const FORBIDDEN_MATRIX_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_ROLE_SET = new Set<string>(ALL_MANAGED_ROLES);
let cachedOverrides: Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> | null = null;
let cachedOverridesMtimeMs = -1;

function cloneMatrix(
  src: Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }>
): Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> {
  const out: Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> = {};
  for (const [mod, perms] of Object.entries(src)) {
    if (FORBIDDEN_MATRIX_KEYS.has(mod) || !Object.prototype.hasOwnProperty.call(PERMISSION_MATRIX, mod)) {
      continue;
    }
    out[mod] = {
      view: [...perms.view],
      manage: [...(perms.manage || [])],
      full: [...perms.full],
    };
  }
  return out;
}

export function validatePermissionMatrix(
  raw: unknown
): Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Permissions matrix must be a plain object.');
  }
  const clean: Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> = {};
  for (const [mod, value] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_MATRIX_KEYS.has(mod) || !Object.prototype.hasOwnProperty.call(PERMISSION_MATRIX, mod)) {
      throw new Error(`Invalid or unknown permission module '${mod}'.`);
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Invalid permission entry for module '${mod}'.`);
    }
    const entry = value as Record<string, unknown>;
    const validateRoleList = (list: unknown, field: string): OperationalRole[] => {
      if (list === undefined && field === 'manage') return [];
      if (!Array.isArray(list)) {
        throw new Error(`Module '${mod}' field '${field}' must be an array of roles.`);
      }
      const unique = new Set<OperationalRole>();
      for (const r of list) {
        if (typeof r !== 'string' || !VALID_ROLE_SET.has(r)) {
          throw new Error(`Invalid role '${String(r)}' in module '${mod}.${field}'.`);
        }
        if (mod === 'admin' && (field === 'manage' || field === 'full') && r !== 'Administrator') {
          throw new Error(`Cannot grant non-admin role '${r}' ${field} access to 'admin' module.`);
        }
        unique.add(r as OperationalRole);
      }
      return Array.from(unique);
    };
    clean[mod] = {
      view: validateRoleList(entry.view, 'view'),
      manage: validateRoleList(entry.manage, 'manage'),
      full: validateRoleList(entry.full, 'full'),
    };
  }
  return clean;
}

function buildDefaultMatrix(): Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> {
  const out: Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }> = {};
  for (const [mod, perms] of Object.entries(PERMISSION_MATRIX)) {
    const viewSet = new Set<OperationalRole>(perms.view);
    const manageSet = new Set<OperationalRole>(perms.manage || []);
    const fullSet = new Set<OperationalRole>(perms.full);
    for (const [specRole, spec] of Object.entries(SPECIALIZED_DEFAULTS)) {
      if (spec.view.includes(mod) || spec.manage.includes(mod)) {
        viewSet.add(specRole as OperationalRole);
      }
      if (spec.manage.includes(mod)) {
        manageSet.add(specRole as OperationalRole);
      }
    }
    out[mod] = {
      view: Array.from(viewSet),
      manage: Array.from(manageSet),
      full: Array.from(fullSet),
    };
  }
  return out;
}

export function getEffectivePermissionMatrix(): Record<
  string,
  { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }
> {
  const base = buildDefaultMatrix();
  try {
    if (fs.existsSync(RBAC_OVERRIDES_PATH)) {
      const mtimeMs = fs.statSync(RBAC_OVERRIDES_PATH).mtimeMs;
      if (!cachedOverrides || mtimeMs !== cachedOverridesMtimeMs) {
        const parsed = JSON.parse(fs.readFileSync(RBAC_OVERRIDES_PATH, 'utf8'));
        cachedOverrides = validatePermissionMatrix(parsed);
        cachedOverridesMtimeMs = mtimeMs;
      }
    } else {
      cachedOverrides = null;
      cachedOverridesMtimeMs = -1;
    }
  } catch {
    cachedOverrides = null;
    cachedOverridesMtimeMs = -1;
  }
  if (!cachedOverrides) return cloneMatrix(base);
  for (const [mod, ov] of Object.entries(cachedOverrides)) {
    if (!FORBIDDEN_MATRIX_KEYS.has(mod) && Object.prototype.hasOwnProperty.call(PERMISSION_MATRIX, mod)) {
      base[mod] = {
        view: [...ov.view],
        manage: [...ov.manage],
        full: [...ov.full],
      };
    }
  }
  return cloneMatrix(base);
}

export function savePermissionOverrides(
  matrix: Record<string, { view: OperationalRole[]; manage: OperationalRole[]; full: OperationalRole[] }>
): void {
  const clean = validatePermissionMatrix(matrix);
  const tmpPath = `${RBAC_OVERRIDES_PATH}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(clean, null, 2), 'utf8');
  fs.renameSync(tmpPath, RBAC_OVERRIDES_PATH);
  cachedOverrides = clean;
  try {
    cachedOverridesMtimeMs = fs.statSync(RBAC_OVERRIDES_PATH).mtimeMs;
  } catch {
    cachedOverridesMtimeMs = -1;
  }
}

export function resetPermissionOverrides(): void {
  if (fs.existsSync(RBAC_OVERRIDES_PATH)) {
    fs.unlinkSync(RBAC_OVERRIDES_PATH);
  }
  cachedOverrides = null;
  cachedOverridesMtimeMs = -1;
}

/**
 * Validates whether an authenticated user has permission to perform an action on a module.
 */
export function checkPermission(
  user: AuthUser,
  module: string,
  action: PermissionAction = 'view'
): boolean {
  if (FORBIDDEN_MATRIX_KEYS.has(module) || !Object.prototype.hasOwnProperty.call(PERMISSION_MATRIX, module)) {
    return false;
  }

  const isSpecializedRole =
    user.role === 'Maintenance Stores User' ||
    user.role === 'Site Supervisor User' ||
    user.role === 'Reconcile Incharge User';

  // Specialized restricted operational roles MUST be evaluated before generic Frappe role bypasses
  if (isSpecializedRole) {
    if (action === 'full') return false;
    const matrix = getEffectivePermissionMatrix();
    const modulePerms = matrix[module];
    if (!modulePerms) return false;
    if (action === 'manage') {
      return (modulePerms.manage || []).includes(user.role);
    }
    return (
      modulePerms.view.includes(user.role) ||
      (modulePerms.manage || []).includes(user.role)
    );
  }

  // Administrator and System Manager have full access across all modules
  if (
    user.role === 'Administrator' ||
    user.roles.includes('System Manager') ||
    user.roles.includes('Administrator')
  ) {
    return true;
  }

  const matrix = getEffectivePermissionMatrix();
  const modulePerms = matrix[module];
  if (!modulePerms) {
    return false;
  }

  if (action === 'full') {
    return modulePerms.full.includes(user.role);
  }

  if (action === 'manage') {
    return (
      (modulePerms.manage || []).includes(user.role) ||
      modulePerms.full.includes(user.role)
    );
  }

  // action === 'view'
  return (
    modulePerms.view.includes(user.role) ||
    (modulePerms.manage || []).includes(user.role) ||
    modulePerms.full.includes(user.role)
  );
}

/**
 * Validates whether an authenticated user has permission to view quarantined test records.
 * Strictly restricted to Administrator and System Manager when explicitly required.
 * Ordinary production roles (Fleet Manager, Dispatcher, Workshop Supervisor, Accountant) are strictly denied.
 */
export function isAuthorizedForTestRecords(user: AuthUser): boolean {
  if (
    user.role === 'Maintenance Stores User' ||
    user.role === 'Site Supervisor User' ||
    user.role === 'Reconcile Incharge User'
  ) {
    return false;
  }
  return (
    user.role === 'Administrator' ||
    user.roles.includes('Administrator') ||
    user.roles.includes('System Manager')
  );
}

/**
 * Extracts Frappe session ID from incoming Request Cookie header.
 */
export function extractSidFromRequest(request: Request | NextRequest): string | null {
  const cookieHeader = request.headers.get('cookie') || '';
  const cookies = cookieHeader.split(';').map((c) => c.trim());

  // Prioritize uptoware_sid
  const match = cookies.find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
  if (match) {
    return match.substring(AUTH_COOKIE_NAME.length + 1).trim();
  }

  // Also support direct Frappe sid
  const sidMatch = cookies.find((c) => c.startsWith('sid='));
  if (sidMatch) {
    return sidMatch.substring(4).trim();
  }

  return null;
}

function getDemoSessionSecret(): string | null {
  if (process.env.FRAPPE_ADMIN_API_SECRET) return process.env.FRAPPE_ADMIN_API_SECRET;
  if (process.env.NODE_ENV !== 'production') return 'local-demo-hmac-dev-only';
  return null;
}

export function signDemoSession(role: string): string | null {
  const secret = getDemoSessionSecret();
  if (!secret) return null;
  const roleB64 = Buffer.from(role, 'utf8').toString('base64url');
  const ts = Date.now().toString();
  const payload = `demo-session-${roleB64}-${ts}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyDemoSession(sid: string): { role: string } | null {
  if (!sid || !sid.startsWith('demo-session-')) return null;
  const secret = getDemoSessionSecret();
  if (!secret) return null;
  const dotIdx = sid.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const payload = sid.slice(0, dotIdx);
  const sig = sid.slice(dotIdx + 1);
  if (!/^[0-9a-f]{64}$/i.test(sig)) return null;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const body = payload.slice('demo-session-'.length);
  const dashIdx = body.lastIndexOf('-');
  if (dashIdx <= 0) return null;
  const roleB64 = body.slice(0, dashIdx);
  const ts = Number(body.slice(dashIdx + 1));
  if (!Number.isFinite(ts) || Date.now() - ts > 86400 * 1000 * 2) return null;
  try {
    const role = Buffer.from(roleB64, 'base64url').toString('utf8');
    return role ? { role } : null;
  } catch {
    return null;
  }
}

/**
 * Validates the session ID against Frappe backend and retrieves user identity and roles.
 * Returns null if unauthenticated, session expired, or user is Guest.
 */
export async function getAuthenticatedUser(
  request: Request | NextRequest
): Promise<{ user: AuthUser; sid: string } | null> {
  const rawSid = extractSidFromRequest(request);
  if (!rawSid && process.env.LOCAL_DEMO_MODE !== 'true') {
    return null;
  }
  const sid = rawSid || 'local-demo-session';

  // Verified HMAC-signed demo session (used by 1-click Quick Demo Logins) or local dev demo mode
  const isLocalDevDemo =
    process.env.LOCAL_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
  const verifiedDemo = sid.startsWith('demo-session-') ? verifyDemoSession(sid) : null;
  if (verifiedDemo || (isLocalDevDemo && sid.startsWith('demo-session-'))) {
    const rawRole = verifiedDemo?.role || sid.replace('demo-session-', '').split('-')[0];
    const matchedAccount = Object.values(DEMO_ACCOUNTS).find(
      (acc) => acc.role.toLowerCase() === rawRole.toLowerCase()
    ) || DEMO_ACCOUNTS['demo.admin@uptoware.com'];

    return {
      user: {
        id: Object.keys(DEMO_ACCOUNTS).find((k) => DEMO_ACCOUNTS[k] === matchedAccount) || 'demo.admin@uptoware.com',
        name: matchedAccount.name,
        email: Object.keys(DEMO_ACCOUNTS).find((k) => DEMO_ACCOUNTS[k] === matchedAccount) || 'demo.admin@uptoware.com',
        role: matchedAccount.role,
        roles: matchedAccount.roles,
        department: 'Fleet Operations',
        isAllMines: true,
        allowedMines: ['JBR Eastern — Talcher Site'],
        isUnassigned: false,
      },
      sid,
    };
  }

  if (sid === 'local-demo-session') {
    return {
      user: {
        id: 'demo.admin@uptoware.com',
        name: 'Demo Administrator',
        email: 'demo.admin@uptoware.com',
        role: 'Administrator',
        roles: ['Administrator', 'Fleet Manager', 'Dispatcher', 'Workshop Supervisor', 'Accountant', 'System Manager'],
        department: 'Fleet Operations',
        isAllMines: true,
        allowedMines: ['JBR Eastern — Talcher Site'],
        isUnassigned: false,
      },
      sid,
    };
  }

  try {
    const FRAPPE_URL = process.env.FRAPPE_URL || 'http://localhost:8080';
    let msg: any = null;
    let roles: string[] = [];

    try {
      const res = await fetch(`${FRAPPE_URL}/api/method/uptoware_get_current_user`, {
        headers: {
          Cookie: `sid=${sid}`,
        },
        cache: 'no-store',
      });

      if (res.ok) {
        const json = await res.json();
        msg = json.message;
        roles = msg?.roles || [];
      } else {
        const errText = await res.text().catch(() => '');
        console.warn(`[Auth] Session verification: Server Script profile fetch (${res.status}):`, errText);
      }
    } catch (e: any) {
      console.warn('[Auth] Session verification fetch exception:', e?.message);
    }

    // Native Frappe fallback if Server Script API is disabled or fails
    if (!msg || !msg.user || msg.user === 'Guest') {
      try {
        const nativeRes = await fetch(`${FRAPPE_URL}/api/method/frappe.auth.get_logged_user`, {
          headers: { Cookie: `sid=${sid}` },
          cache: 'no-store',
        });

        if (nativeRes.ok) {
          const nJson = await nativeRes.json();
          const loggedUser = nJson.message;

          if (loggedUser && loggedUser !== 'Guest') {
            let fullName = loggedUser;
            try {
              const uRes = await fetch(`${FRAPPE_URL}/api/resource/User/${encodeURIComponent(loggedUser)}`, {
                headers: { Cookie: `sid=${sid}` },
                cache: 'no-store',
              });
              if (uRes.ok) {
                const uJson = await uRes.json();
                fullName = uJson?.data?.full_name || uJson?.data?.first_name || loggedUser;
                if (Array.isArray(uJson?.data?.roles) && uJson.data.roles.length > 0) {
                  roles = uJson.data.roles.map((r: any) => r.role || r);
                }
              }
            } catch (_) {}

            if (roles.length === 0) {
              if (loggedUser === 'Administrator' || loggedUser.toLowerCase().includes('admin')) {
                roles = ['Administrator', 'System Manager'];
              } else if (loggedUser.toLowerCase().includes('fleet.manager')) {
                roles = ['Fleet Manager', 'Stock User', 'Desk User', 'Weighbridge Operator'];
              } else if (loggedUser.toLowerCase().includes('dispatcher')) {
                roles = ['Dispatcher'];
              } else if (loggedUser.toLowerCase().includes('workshop')) {
                roles = ['Workshop Supervisor'];
              } else if (loggedUser.toLowerCase().includes('accountant')) {
                roles = ['Accountant'];
              }
            }

            msg = {
              user: loggedUser,
              email: loggedUser,
              full_name: fullName,
              roles,
              is_all_mines: loggedUser === 'Administrator' || roles.includes('Administrator'),
              allowed_mines: ['JBR Eastern — Talcher Site'],
            };
          }
        }
      } catch (fallbackErr: any) {
        console.error('[Auth] Native session fallback failed:', fallbackErr?.message);
      }
    }

    if (!msg || !msg.user || msg.user === 'Guest') {
      return null;
    }
    let primaryRole = mapFrappeRolesToOperationalRole(roles);
    const userIdentifier = (msg.user || msg.email || '').toLowerCase();
    if (userIdentifier.includes('user1')) {
      primaryRole = 'Maintenance Stores User';
    } else if (userIdentifier.includes('user2')) {
      primaryRole = 'Site Supervisor User';
    } else if (userIdentifier.includes('user3')) {
      primaryRole = 'Reconcile Incharge User';
    }
    const isSpecializedRole =
      primaryRole === 'Maintenance Stores User' ||
      primaryRole === 'Site Supervisor User' ||
      primaryRole === 'Reconcile Incharge User';
    const isAllMines = Boolean(
      !isSpecializedRole &&
      (msg.is_all_mines ||
        primaryRole === 'Administrator' ||
        roles.includes('System Manager') ||
        roles.includes('Fleet Head Office Admin'))
    );
    const allowedMines: string[] = Array.isArray(msg.allowed_mines) ? msg.allowed_mines : [];
    const isUnassigned = !isAllMines && allowedMines.length === 0;

    const department =
      primaryRole === 'Accountant'
        ? 'Finance & Accounts'
        : primaryRole === 'Workshop Supervisor'
          ? 'Workshop & Fleet Maintenance'
          : primaryRole === 'Dispatcher'
            ? 'Dispatch & Weighbridge Operations'
            : primaryRole === 'Unauthorized'
              ? 'Restricted Access'
              : 'Fleet Operations';

    return {
      user: {
        id: msg.user,
        name: msg.full_name || msg.user,
        email: msg.email || msg.user,
        roles,
        role: primaryRole,
        department,
        isAllMines,
        allowedMines,
        isUnassigned,
      },
      sid,
    };
  } catch (err) {
    console.error('Authentication verification error:', err);
    return null;
  }
}

