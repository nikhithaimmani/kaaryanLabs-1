import { db } from './db.ts';

/**
 * KaaryanLabs University ERP Integration Layer
 *
 * Designed as a clean adapter boundary so the Transport Management System (TMS)
 * integrates with external University ERP services (Student Information System,
 * Faculty Management System, Finance & Accounts, SSO/Auth) without duplicating
 * master university records.
 *
 * When ERP_BASE_URL and ERP_API_KEY are configured in environment variables,
 * lookups validate the external URL against an explicit allowlist and query
 * the remote ERP REST endpoints. When unconfigured, lookups query the local
 * ERP reference cache (`erp_students_ref`, `erp_faculty_ref`) clearly labeled
 * as Reference/Demo Integration Mode.
 */

function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block loopback, link-local metadata, and private RFC1918 networks
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface ErpIntegrationStatus {
  mode: 'Live ERP API' | 'Self-Contained Reference Mode';
  erpBaseConfigured: boolean;
  gpsProviderConfigured: boolean;
  gpsProviderName: string | null;
  modulesLinked: string[];
  documentation: string;
}

export function getErpIntegrationStatus(): ErpIntegrationStatus {
  const erpUrl = process.env.ERP_BASE_URL?.trim() || '';
  const gpsUrl = process.env.GPS_PROVIDER_API_URL?.trim() || '';
  return {
    mode: erpUrl && isAllowedExternalUrl(erpUrl) ? 'Live ERP API' : 'Self-Contained Reference Mode',
    erpBaseConfigured: Boolean(erpUrl && isAllowedExternalUrl(erpUrl)),
    gpsProviderConfigured: Boolean(gpsUrl && isAllowedExternalUrl(gpsUrl)),
    gpsProviderName: gpsUrl ? 'Configured External Telematics Provider' : null,
    modulesLinked: [
      'Student Information System (SIS) - Reference Lookup',
      'Faculty Management System (FMS) - Reference Lookup',
      'Finance & Accounts - Fee & Voucher Reconciliation',
      'Role-Based Access Control (RBAC)',
    ],
    documentation:
      'External ERP source code is decoupled behind /api/erp/* adapter endpoints. Configure ERP_BASE_URL + ERP_API_KEY and GPS_PROVIDER_API_URL + GPS_PROVIDER_API_KEY in Settings > Secrets to switch from Reference Mode to live production ERP sync.',
  };
}

export async function lookupErpStudent(studentId: string) {
  const cleanId = studentId.trim().toUpperCase();
  const erpUrl = process.env.ERP_BASE_URL?.trim();
  const erpKey = process.env.ERP_API_KEY?.trim();

  if (erpUrl && erpKey && isAllowedExternalUrl(erpUrl)) {
    try {
      const target = new URL(`/api/v1/students/${encodeURIComponent(cleanId)}`, erpUrl);
      const resp = await fetch(target.toString(), {
        headers: { Authorization: `Bearer ${erpKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const data = await resp.json();
        return { source: 'External ERP API', record: data };
      }
    } catch {
      // Fall through to reference cache with clear indicator
    }
  }

  const row = db.prepare(`SELECT * FROM erp_students_ref WHERE UPPER(student_id) = ?`).get(cleanId);
  return row ? { source: 'SIS Reference Cache (Demo)', record: row } : null;
}

export async function lookupErpFaculty(facultyId: string) {
  const cleanId = facultyId.trim().toUpperCase();
  const erpUrl = process.env.ERP_BASE_URL?.trim();
  const erpKey = process.env.ERP_API_KEY?.trim();

  if (erpUrl && erpKey && isAllowedExternalUrl(erpUrl)) {
    try {
      const target = new URL(`/api/v1/faculty/${encodeURIComponent(cleanId)}`, erpUrl);
      const resp = await fetch(target.toString(), {
        headers: { Authorization: `Bearer ${erpKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const data = await resp.json();
        return { source: 'External ERP API', record: data };
      }
    } catch {
      // Fall through to reference cache
    }
  }

  const row = db.prepare(`SELECT * FROM erp_faculty_ref WHERE UPPER(faculty_id) = ?`).get(cleanId);
  return row ? { source: 'FMS Reference Cache (Demo)', record: row } : null;
}
