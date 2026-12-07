import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { AuthUser, ModuleKey, ModulePermission, RolePermissionMatrix, UserRole } from '../shared/types.ts';

const SECRET_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const fullAccess: ModulePermission = { view: true, create: true, edit: true, delete: true, approve: true, export: true };
const manageAccess: ModulePermission = { view: true, create: true, edit: true, delete: false, approve: true, export: true };
const staffAccess: ModulePermission = { view: true, create: true, edit: true, delete: false, approve: false, export: false };
const viewExport: ModulePermission = { view: true, create: false, edit: false, delete: false, approve: false, export: true };
const viewOnly: ModulePermission = { view: true, create: false, edit: false, delete: false, approve: false, export: false };
const noAccess: ModulePermission = { view: false, create: false, edit: false, delete: false, approve: false, export: false };

export const PERMISSION_MATRIX: RolePermissionMatrix = {
  [UserRole.SUPER_ADMIN]: {
    dashboard: fullAccess,
    vehicles: fullAccess,
    routes: fullAccess,
    drivers: fullAccess,
    student_allocations: fullAccess,
    faculty_allocations: fullAccess,
    attendance: fullAccess,
    gps: fullAccess,
    fuel: fullAccess,
    maintenance: fullAccess,
    fees: fullAccess,
    trips: fullAccess,
    incidents: fullAccess,
    complaints: fullAccess,
    reports: fullAccess,
    settings: fullAccess,
    ai_assistant: fullAccess,
  },
  [UserRole.UNIVERSITY_ADMIN]: {
    dashboard: viewExport,
    vehicles: { ...manageAccess, delete: false },
    routes: { ...manageAccess, delete: false },
    drivers: { ...manageAccess, delete: false },
    student_allocations: manageAccess,
    faculty_allocations: manageAccess,
    attendance: viewExport,
    gps: viewOnly,
    fuel: manageAccess,
    maintenance: manageAccess,
    fees: manageAccess,
    trips: viewExport,
    incidents: manageAccess,
    complaints: manageAccess,
    reports: viewExport,
    settings: viewOnly,
    ai_assistant: viewOnly,
  },
  [UserRole.TRANSPORT_MANAGER]: {
    dashboard: fullAccess,
    vehicles: fullAccess,
    routes: fullAccess,
    drivers: fullAccess,
    student_allocations: fullAccess,
    faculty_allocations: fullAccess,
    attendance: fullAccess,
    gps: fullAccess,
    fuel: fullAccess,
    maintenance: fullAccess,
    fees: manageAccess,
    trips: fullAccess,
    incidents: fullAccess,
    complaints: fullAccess,
    reports: viewExport,
    settings: manageAccess,
    ai_assistant: fullAccess,
  },
  [UserRole.TRANSPORT_STAFF]: {
    dashboard: viewOnly,
    vehicles: staffAccess,
    routes: staffAccess,
    drivers: viewOnly,
    student_allocations: staffAccess,
    faculty_allocations: staffAccess,
    attendance: staffAccess,
    gps: viewOnly,
    fuel: staffAccess,
    maintenance: staffAccess,
    fees: viewOnly,
    trips: staffAccess,
    incidents: staffAccess,
    complaints: staffAccess,
    reports: viewExport,
    settings: noAccess,
    ai_assistant: viewOnly,
  },
  [UserRole.DRIVER]: {
    dashboard: viewOnly,
    vehicles: viewOnly,
    routes: viewOnly,
    drivers: viewOnly,
    student_allocations: noAccess,
    faculty_allocations: noAccess,
    attendance: staffAccess,
    gps: viewOnly,
    fuel: { view: true, create: true, edit: false, delete: false },
    maintenance: { view: true, create: true, edit: false, delete: false },
    fees: noAccess,
    trips: { view: true, create: false, edit: true, delete: false },
    incidents: { view: true, create: true, edit: false, delete: false },
    complaints: { view: true, create: true, delete: false, edit: false },
    reports: noAccess,
    settings: noAccess,
    ai_assistant: viewOnly,
  },
  [UserRole.CONDUCTOR]: {
    dashboard: viewOnly,
    vehicles: viewOnly,
    routes: viewOnly,
    drivers: viewOnly,
    student_allocations: noAccess,
    faculty_allocations: noAccess,
    attendance: staffAccess,
    gps: viewOnly,
    fuel: noAccess,
    maintenance: { view: true, create: true, edit: false, delete: false },
    fees: noAccess,
    trips: { view: true, create: false, edit: true, delete: false },
    incidents: { view: true, create: true, edit: false, delete: false },
    complaints: { view: true, create: true, edit: false, delete: false },
    reports: noAccess,
    settings: noAccess,
    ai_assistant: viewOnly,
  },
  [UserRole.FACULTY]: {
    dashboard: viewOnly,
    vehicles: noAccess,
    routes: viewOnly,
    drivers: noAccess,
    student_allocations: noAccess,
    faculty_allocations: { view: true, create: true, edit: false, delete: false },
    attendance: viewOnly,
    gps: viewOnly,
    fuel: noAccess,
    maintenance: noAccess,
    fees: viewOnly,
    trips: viewOnly,
    incidents: { view: true, create: true, edit: false, delete: false },
    complaints: { view: true, create: true, edit: false, delete: false },
    reports: noAccess,
    settings: noAccess,
    ai_assistant: viewOnly,
  },
  [UserRole.STUDENT]: {
    dashboard: viewOnly,
    vehicles: noAccess,
    routes: viewOnly,
    drivers: noAccess,
    student_allocations: { view: true, create: true, edit: false, delete: false },
    faculty_allocations: noAccess,
    attendance: viewOnly,
    gps: viewOnly,
    fuel: noAccess,
    maintenance: noAccess,
    fees: viewOnly,
    trips: viewOnly,
    incidents: { view: true, create: true, edit: false, delete: false },
    complaints: { view: true, create: true, edit: false, delete: false },
    reports: noAccess,
    settings: noAccess,
    ai_assistant: viewOnly,
  },
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signToken(user: AuthUser): string {
  const payload = {
    sub: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    linkedEntityId: user.linkedEntityId ?? null,
    department: user.department ?? null,
    isDemo: Boolean(user.isDemo),
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): AuthUser | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', SECRET_KEY).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return {
      id: payload.sub,
      username: payload.username,
      fullName: payload.fullName,
      email: payload.email,
      role: payload.role as UserRole,
      linkedEntityId: payload.linkedEntityId ?? null,
      department: payload.department ?? null,
      isDemo: Boolean(payload.isDemo),
    };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

export function hasPermission(role: UserRole, moduleKey: ModuleKey, action: keyof ModulePermission): boolean {
  const perms = PERMISSION_MATRIX[role]?.[moduleKey];
  if (!perms) return false;
  return Boolean(perms[action]);
}

export function requirePermission(moduleKey: ModuleKey, action: keyof ModulePermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.user.role, moduleKey, action)) {
      res.status(403).json({
        error: `Access denied: ${req.user.role} does not have '${action}' permission for ${moduleKey}.`,
      });
      return;
    }
    next();
  };
}
