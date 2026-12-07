import { Router, type Response } from 'express';
import { db, writeAuditLog, createNotification } from './db.ts';
import {
  AuthedRequest,
  PERMISSION_MATRIX,
  hashPassword,
  requireAuth,
  requirePermission,
  signToken,
  verifyPassword,
} from './rbac.ts';
import { getErpIntegrationStatus, lookupErpFaculty, lookupErpStudent } from './erpBridge.ts';
import { runTransportAiAssistant } from './ai.ts';
import { UserRole } from '../shared/types.ts';

export const apiRouter = Router();

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
}

// ==========================================
// 1. AUTHENTICATION & RBAC
// ==========================================
apiRouter.get('/auth/demo-accounts', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, username, full_name, email, role, department, linked_entity_id, avatar_url
       FROM users WHERE is_demo = 1 AND status = 'Active' ORDER BY id ASC`
    )
    .all();
  res.json({ demoModeEnabled: rows.length > 0, accounts: rows });
});

apiRouter.post('/auth/login', (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const row = db
    .prepare(`SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND status = 'Active'`)
    .get(username.trim()) as any;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials or inactive account.' });
    return;
  }

  const authUser = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    role: row.role as UserRole,
    avatarUrl: row.avatar_url,
    linkedEntityId: row.linked_entity_id,
    department: row.department,
    isDemo: Boolean(row.is_demo),
  };

  const token = signToken(authUser);
  writeAuditLog(authUser.id, authUser.fullName, authUser.role, 'LOGIN', 'session', authUser.id, 'User signed in');

  res.json({
    token,
    user: authUser,
    permissions: PERMISSION_MATRIX[authUser.role],
  });
});

apiRouter.post('/auth/bootstrap-admin', (req, res) => {
  const { username, fullName, email, password } = req.body ?? {};
  const existingCustomAdmin = db
    .prepare(`SELECT id FROM users WHERE role = 'SUPER_ADMIN' AND is_demo = 0`)
    .get();
  if (existingCustomAdmin) {
    res.status(409).json({ error: 'A custom Super Admin account has already been claimed.' });
    return;
  }
  if (!username || !fullName || !email || !password || String(password).length < 8) {
    res.status(400).json({ error: 'All fields are required and password must be at least 8 characters.' });
    return;
  }

  const id = makeId('USR');
  const passHash = hashPassword(String(password));
  db.prepare(
    `INSERT INTO users (id, username, password_hash, full_name, email, role, department, status, is_demo)
     VALUES (?, ?, ?, ?, ?, 'SUPER_ADMIN', 'University Executive Office', 'Active', 0)`
  ).run(id, String(username).trim(), passHash, String(fullName).trim(), String(email).trim());

  const authUser = {
    id,
    username: String(username).trim(),
    fullName: String(fullName).trim(),
    email: String(email).trim(),
    role: UserRole.SUPER_ADMIN,
    isDemo: false,
  };
  const token = signToken(authUser);
  res.status(201).json({ token, user: authUser, permissions: PERMISSION_MATRIX[UserRole.SUPER_ADMIN] });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    user: req.user,
    permissions: PERMISSION_MATRIX[req.user!.role],
  });
});

// ==========================================
// 2. ERP INTEGRATION BRIDGE
// ==========================================
apiRouter.get('/erp/status', requireAuth, (_req, res) => {
  res.json(getErpIntegrationStatus());
});

apiRouter.get('/erp/students/:studentId', requireAuth, requirePermission('student_allocations', 'view'), async (req, res) => {
  const result = await lookupErpStudent(String(req.params.studentId));
  if (!result) {
    res.status(404).json({ error: 'Student ID not found in University SIS.' });
    return;
  }
  res.json(result);
});

apiRouter.get('/erp/faculty/:facultyId', requireAuth, requirePermission('faculty_allocations', 'view'), async (req, res) => {
  const result = await lookupErpFaculty(String(req.params.facultyId));
  if (!result) {
    res.status(404).json({ error: 'Faculty ID not found in University FMS.' });
    return;
  }
  res.json(result);
});

// ==========================================
// 3. DASHBOARD OVERVIEW
// ==========================================
apiRouter.get('/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const dateFilter = typeof req.query.date === 'string' && req.query.date ? req.query.date : '2026-12-07';

  // Role-specific personal view for Student / Faculty
  if (user.role === UserRole.STUDENT || user.role === UserRole.FACULTY) {
    const pid = user.linkedEntityId || user.id;
    const alloc =
      user.role === UserRole.STUDENT
        ? db.prepare(`
            SELECT sa.*, r.route_number, r.route_name, v.registration_number, v.vehicle_name,
              s1.stop_name as pickup_stop_name, s1.pickup_time, s2.stop_name as drop_stop_name, s2.dropoff_time
            FROM student_allocations sa
            JOIN routes r ON r.route_id = sa.route_id
            JOIN vehicles v ON v.vehicle_id = sa.vehicle_id
            LEFT JOIN route_stops s1 ON s1.stop_id = sa.pickup_stop_id
            LEFT JOIN route_stops s2 ON s2.stop_id = sa.drop_stop_id
            WHERE sa.student_id = ?
          `).all(pid)
        : db.prepare(`
            SELECT fa.*, r.route_number, r.route_name, v.registration_number, v.vehicle_name,
              s1.stop_name as pickup_stop_name, s1.pickup_time
            FROM faculty_allocations fa
            JOIN routes r ON r.route_id = fa.route_id
            JOIN vehicles v ON v.vehicle_id = fa.vehicle_id
            LEFT JOIN route_stops s1 ON s1.stop_id = fa.pickup_stop_id
            WHERE fa.faculty_id = ?
          `).all(pid);

    const fees = db.prepare(`SELECT * FROM transport_fee_records WHERE person_id = ?`).all(pid);
    const apps = db.prepare(`SELECT * FROM transport_applications WHERE erp_person_id = ? ORDER BY application_date DESC`).all(pid);
    const attendance = db.prepare(`SELECT * FROM transport_attendance WHERE person_id = ? ORDER BY date DESC LIMIT 10`).all(pid);
    const complaints = db.prepare(`SELECT * FROM complaints WHERE submitted_by_id = ? ORDER BY submission_date DESC`).all(pid);

    res.json({
      personalPortal: true,
      role: user.role,
      allocations: alloc,
      fees,
      applications: apps,
      attendance,
      complaints,
      notifications: db.prepare(`SELECT * FROM notifications WHERE target_role IN ('ALL', ?) ORDER BY created_at DESC LIMIT 8`).all(user.role),
    });
    return;
  }

  const totalVehicles = (db.prepare(`SELECT COUNT(*) as c FROM vehicles WHERE archived = 0`).get() as any).c;
  const activeVehicles = (db.prepare(`SELECT COUNT(*) as c FROM vehicles WHERE archived = 0 AND status IN ('Active', 'Available', 'Assigned', 'On Route')`).get() as any).c;
  const inactiveVehicles = (db.prepare(`SELECT COUNT(*) as c FROM vehicles WHERE archived = 0 AND status IN ('Inactive', 'Out of Service', 'Retired')`).get() as any).c;
  const onDutyVehicles = (db.prepare(`SELECT COUNT(*) as c FROM vehicles WHERE archived = 0 AND status IN ('On Route', 'Assigned')`).get() as any).c;
  const maintenanceVehicles = (db.prepare(`SELECT COUNT(*) as c FROM vehicles WHERE archived = 0 AND status = 'Under Maintenance'`).get() as any).c;

  const totalDrivers = (db.prepare(`SELECT COUNT(*) as c FROM drivers`).get() as any).c;
  const availableDrivers = (db.prepare(`SELECT COUNT(*) as c FROM drivers WHERE availability_status IN ('Available', 'On Duty')`).get() as any).c;
  const activeRoutes = (db.prepare(`SELECT COUNT(*) as c FROM routes WHERE status = 'Active'`).get() as any).c;

  const totalStudents = (db.prepare(`SELECT COUNT(*) as c FROM student_allocations WHERE status = 'Active'`).get() as any).c;
  const totalFaculty = (db.prepare(`SELECT COUNT(*) as c FROM faculty_allocations WHERE status = 'Active'`).get() as any).c;
  const totalSeats = (db.prepare(`SELECT COALESCE(SUM(seating_capacity), 0) as c FROM vehicles WHERE archived = 0 AND status NOT IN ('Out of Service', 'Retired')`).get() as any).c;
  const allocatedSeats = totalStudents + totalFaculty;
  const availableSeats = Math.max(0, totalSeats - allocatedSeats);

  const pendingApps = (db.prepare(`SELECT COUNT(*) as c FROM transport_applications WHERE status IN ('Submitted', 'Under Review', 'Waitlisted')`).get() as any).c;
  const pendingFeeStats = db.prepare(`SELECT COUNT(*) as cnt, COALESCE(SUM(net_amount - paid_amount), 0) as amt FROM transport_fee_records WHERE status IN ('Unpaid', 'Partial', 'Overdue')`).get() as any;
  const expiringDocs = (db.prepare(`SELECT COUNT(*) as c FROM vehicle_documents WHERE date(expiry_date) <= date('now', '+30 days')`).get() as any).c;
  const pendingMaint = (db.prepare(`SELECT COUNT(*) as c FROM maintenance_requests WHERE approval_status IN ('Pending', 'Approved', 'In Progress')`).get() as any).c;
  const todayTrips = (db.prepare(`SELECT COUNT(*) as c FROM trips WHERE trip_date = ?`).get(dateFilter) as any).c;

  // Charts from real DB rows
  const vehicleUtilization = db.prepare(`
    SELECT v.vehicle_id, v.registration_number as name, v.seating_capacity as capacity,
      ((SELECT COUNT(*) FROM student_allocations sa WHERE sa.vehicle_id = v.vehicle_id AND sa.status = 'Active') +
       (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.vehicle_id = v.vehicle_id AND fa.status = 'Active')) as allocated
    FROM vehicles v WHERE v.archived = 0
  `).all();

  const routeAllocation = db.prepare(`
    SELECT r.route_number as route, r.route_name as name,
      (SELECT COUNT(*) FROM student_allocations sa WHERE sa.route_id = r.route_id AND sa.status = 'Active') as students,
      (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.route_id = r.route_id AND fa.status = 'Active') as faculty,
      COALESCE((SELECT v.seating_capacity FROM vehicle_assignments va JOIN vehicles v ON v.vehicle_id = va.vehicle_id WHERE va.route_id = r.route_id AND va.status = 'Active' LIMIT 1), 0) as capacity
    FROM routes r WHERE r.status = 'Active'
  `).all();

  const vehicleAvailability = db.prepare(`
    SELECT status as name, COUNT(*) as value FROM vehicles WHERE archived = 0 GROUP BY status
  `).all();

  const fuelConsumption = db.prepare(`
    SELECT v.registration_number as vehicle, COALESCE(ROUND(SUM(f.quantity_litres), 1), 0) as litres, COALESCE(ROUND(SUM(f.total_cost), 0), 0) as cost
    FROM vehicles v LEFT JOIN fuel_records f ON f.vehicle_id = v.vehicle_id
    WHERE v.archived = 0 GROUP BY v.vehicle_id
  `).all();

  const monthlyExpenditure = db.prepare(`
    SELECT month, ROUND(SUM(fuel), 0) as fuel, ROUND(SUM(maintenance), 0) as maintenance FROM (
      SELECT strftime('%Y-%m', fuel_date) as month, total_cost as fuel, 0 as maintenance FROM fuel_records
      UNION ALL
      SELECT strftime('%Y-%m', start_date) as month, 0 as fuel, CASE WHEN actual_cost > 0 THEN actual_cost ELSE estimated_cost END as maintenance FROM maintenance_requests
    ) GROUP BY month ORDER BY month ASC
  `).all();

  const feeCollection = db.prepare(`
    SELECT status, COUNT(*) as count, ROUND(SUM(net_amount), 0) as billed, ROUND(SUM(paid_amount), 0) as collected
    FROM transport_fee_records GROUP BY status
  `).all();

  const maintenanceExpenditure = db.prepare(`
    SELECT service_category as category, ROUND(SUM(CASE WHEN actual_cost > 0 THEN actual_cost ELSE estimated_cost END), 0) as cost
    FROM maintenance_requests GROUP BY service_category
  `).all();

  const attendanceBreakdown = db.prepare(`
    SELECT boarding_status as status, COUNT(*) as count FROM transport_attendance GROUP BY boarding_status
  `).all();

  // Alerts computed directly from DB
  const alerts: Array<{ id: string; type: string; severity: 'Critical' | 'Warning' | 'Info'; title: string; detail: string; module: string }> = [];

  const docAlerts = db.prepare(`
    SELECT vd.doc_id, vd.doc_type, vd.expiry_date, v.registration_number
    FROM vehicle_documents vd JOIN vehicles v ON v.vehicle_id = vd.vehicle_id
    WHERE date(vd.expiry_date) <= date('now', '+30 days')
  `).all() as any[];
  for (const d of docAlerts) {
    const expired = new Date(d.expiry_date) < new Date();
    alerts.push({
      id: `ALR-DOC-${d.doc_id}`,
      type: 'Document Expiry',
      severity: expired ? 'Critical' : 'Warning',
      title: `${d.doc_type} ${expired ? 'Expired' : 'Expiring'} — ${d.registration_number}`,
      detail: `Expiry date: ${d.expiry_date}`,
      module: 'vehicles',
    });
  }

  const licAlerts = db.prepare(`SELECT driver_id, full_name, licence_expiry FROM drivers WHERE date(licence_expiry) <= date('now', '+30 days')`).all() as any[];
  for (const l of licAlerts) {
    alerts.push({
      id: `ALR-LIC-${l.driver_id}`,
      type: 'Driver Licence',
      severity: 'Warning',
      title: `Driver Licence Expiring — ${l.full_name}`,
      detail: `Licence expires ${l.licence_expiry}`,
      module: 'drivers',
    });
  }

  const maintDue = db.prepare(`
    SELECT mr.vehicle_id, v.registration_number, mr.next_service_date
    FROM maintenance_records mr JOIN vehicles v ON v.vehicle_id = mr.vehicle_id
    WHERE date(mr.next_service_date) <= date('now', '+14 days')
  `).all() as any[];
  for (const m of maintDue) {
    alerts.push({
      id: `ALR-MNT-${m.vehicle_id}`,
      type: 'Maintenance Due',
      severity: 'Warning',
      title: `Service Due — ${m.registration_number}`,
      detail: `Next scheduled service: ${m.next_service_date}`,
      module: 'maintenance',
    });
  }

  const breakdowns = db.prepare(`SELECT incident_id, vehicle_id, location FROM incidents WHERE category = 'Breakdown' AND investigation_status != 'Closed'`).all() as any[];
  for (const b of breakdowns) {
    alerts.push({
      id: `ALR-INC-${b.incident_id}`,
      type: 'Vehicle Breakdown',
      severity: 'Critical',
      title: `Breakdown Incident ${b.incident_id} (${b.vehicle_id})`,
      detail: b.location,
      module: 'incidents',
    });
  }

  const recentActivity = {
    vehicles: db.prepare(`SELECT vehicle_id, registration_number, vehicle_name, status, created_at FROM vehicles ORDER BY created_at DESC LIMIT 4`).all(),
    drivers: db.prepare(`SELECT driver_id, full_name, availability_status, joining_date FROM drivers ORDER BY created_at DESC LIMIT 4`).all(),
    allocations: db.prepare(`SELECT allocation_id, student_name, route_id, seat_number, created_at FROM student_allocations ORDER BY created_at DESC LIMIT 4`).all(),
    payments: db.prepare(`SELECT payment_id, person_id, amount, payment_date, receipt_number FROM transport_payments ORDER BY payment_date DESC LIMIT 4`).all(),
    maintenance: db.prepare(`SELECT request_id, vehicle_id, service_category, priority, approval_status FROM maintenance_requests ORDER BY start_date DESC LIMIT 4`).all(),
    incidents: db.prepare(`SELECT incident_id, category, severity, investigation_status, incident_datetime FROM incidents ORDER BY incident_datetime DESC LIMIT 4`).all(),
  };

  res.json({
    personalPortal: false,
    kpis: {
      totalVehicles,
      activeVehicles,
      inactiveVehicles,
      onDutyVehicles,
      maintenanceVehicles,
      totalDrivers,
      availableDrivers,
      activeRoutes,
      totalStudents,
      totalFaculty,
      totalSeats,
      allocatedSeats,
      availableSeats,
      pendingApplications: pendingApps,
      pendingFeeCount: pendingFeeStats.cnt,
      pendingFeeAmount: pendingFeeStats.amt,
      expiringDocuments: expiringDocs,
      pendingMaintenance: pendingMaint,
      todayScheduledTrips: todayTrips,
    },
    charts: {
      vehicleUtilization,
      routeAllocation,
      vehicleAvailability,
      monthlyExpenditure,
      fuelConsumption,
      feeCollection,
      maintenanceExpenditure,
      attendanceBreakdown,
    },
    alerts,
    recentActivity,
    notifications: db.prepare(`SELECT * FROM notifications ORDER BY created_at DESC LIMIT 12`).all(),
  });
});

// ==========================================
// 4. GLOBAL SEARCH & NOTIFICATIONS
// ==========================================
apiRouter.get('/search', requireAuth, (req: AuthedRequest, res) => {
  const q = `%${String(req.query.q || '').trim()}%`;
  if (q === '%%') {
    res.json({ results: [] });
    return;
  }

  const user = req.user!;
  const results: Array<{ type: string; id: string; title: string; subtitle: string; module: string }> = [];

  if (user.role !== UserRole.STUDENT && user.role !== UserRole.FACULTY) {
    const vehicles = db.prepare(`SELECT vehicle_id, registration_number, vehicle_name, status FROM vehicles WHERE registration_number LIKE ? OR vehicle_name LIKE ? LIMIT 5`).all(q, q) as any[];
    vehicles.forEach((v) => results.push({ type: 'Vehicle', id: v.vehicle_id, title: `${v.registration_number} · ${v.vehicle_name}`, subtitle: v.status, module: 'vehicles' }));

    const drivers = db.prepare(`SELECT driver_id, full_name, mobile FROM drivers WHERE full_name LIKE ? OR driver_id LIKE ? LIMIT 5`).all(q, q) as any[];
    drivers.forEach((d) => results.push({ type: 'Driver', id: d.driver_id, title: d.full_name, subtitle: `${d.driver_id} · ${d.mobile}`, module: 'drivers' }));
  }

  const routes = db.prepare(`SELECT route_id, route_number, route_name, starting_point FROM routes WHERE route_name LIKE ? OR route_number LIKE ? LIMIT 5`).all(q, q) as any[];
  routes.forEach((r) => results.push({ type: 'Route', id: r.route_id, title: `${r.route_number} · ${r.route_name}`, subtitle: r.starting_point, module: 'routes' }));

  if (user.role !== UserRole.STUDENT && user.role !== UserRole.FACULTY && user.role !== UserRole.DRIVER && user.role !== UserRole.CONDUCTOR) {
    const students = db.prepare(`SELECT allocation_id, student_id, student_name, route_id FROM student_allocations WHERE student_name LIKE ? OR student_id LIKE ? LIMIT 5`).all(q, q) as any[];
    students.forEach((s) => results.push({ type: 'Student', id: s.student_id, title: s.student_name, subtitle: `${s.student_id} · ${s.route_id}`, module: 'student_allocations' }));
  }

  res.json({ results });
});

apiRouter.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
  const role = req.user!.role;
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE target_role IN ('ALL', ?) OR ? IN ('SUPER_ADMIN', 'TRANSPORT_MANAGER', 'UNIVERSITY_ADMIN') ORDER BY created_at DESC LIMIT 30`)
    .all(role, role);
  res.json(rows);
});

apiRouter.patch('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE notification_id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// 5. VEHICLE MANAGEMENT
// ==========================================
apiRouter.get('/vehicles', requireAuth, requirePermission('vehicles', 'view'), (req, res) => {
  const includeArchived = req.query.archived === '1';
  const rows = db.prepare(`
    SELECT v.*,
      va.route_id as assigned_route_id,
      r.route_name as assigned_route_name,
      va.driver_id as assigned_driver_id,
      d.full_name as assigned_driver_name,
      (SELECT COUNT(*) FROM student_allocations sa WHERE sa.vehicle_id = v.vehicle_id AND sa.status = 'Active') as student_seats,
      (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.vehicle_id = v.vehicle_id AND fa.status = 'Active') as faculty_seats
    FROM vehicles v
    LEFT JOIN vehicle_assignments va ON va.vehicle_id = v.vehicle_id AND va.status = 'Active'
    LEFT JOIN routes r ON r.route_id = va.route_id
    LEFT JOIN drivers d ON d.driver_id = va.driver_id
    WHERE v.archived = ?
    ORDER BY v.vehicle_id ASC
  `).all(includeArchived ? 1 : 0) as any[];

  const docs = db.prepare(`SELECT * FROM vehicle_documents`).all() as any[];

  const enriched = rows.map((v) => {
    const vDocs = docs.filter((doc) => doc.vehicle_id === v.vehicle_id);
    let docStatus = 'Valid';
    if (vDocs.length === 0) docStatus = 'Missing';
    else if (vDocs.some((d) => new Date(d.expiry_date) < new Date() || d.verification_status === 'Expired')) docStatus = 'Expired';
    else if (vDocs.some((d) => (new Date(d.expiry_date).getTime() - Date.now()) / 86400000 <= 30)) docStatus = 'Expiring Soon';

    const allocated = (v.student_seats || 0) + (v.faculty_seats || 0);
    const reserved = v.vehicle_type.includes('Faculty') ? 2 : 0;
    const available = Math.max(0, v.seating_capacity - allocated);
    const occupancy = v.seating_capacity > 0 ? Math.round((allocated / v.seating_capacity) * 100) : 0;

    return {
      ...v,
      allocated_seats: allocated,
      reserved_seats: reserved,
      available_seats: available,
      occupancy_pct: occupancy,
      doc_expiry_status: docStatus,
      documents: vDocs,
    };
  });

  res.json(enriched);
});

apiRouter.get('/vehicles/:id/history', requireAuth, requirePermission('vehicles', 'view'), (req, res) => {
  const vid = req.params.id;
  res.json({
    assignments: db.prepare(`SELECT va.*, r.route_name, d.full_name as driver_name FROM vehicle_assignments va LEFT JOIN routes r ON r.route_id = va.route_id LEFT JOIN drivers d ON d.driver_id = va.driver_id WHERE va.vehicle_id = ? ORDER BY va.start_date DESC`).all(vid),
    maintenance: db.prepare(`SELECT * FROM maintenance_requests WHERE vehicle_id = ? ORDER BY start_date DESC`).all(vid),
    fuel: db.prepare(`SELECT * FROM fuel_records WHERE vehicle_id = ? ORDER BY fuel_date DESC`).all(vid),
    incidents: db.prepare(`SELECT * FROM incidents WHERE vehicle_id = ? ORDER BY incident_datetime DESC`).all(vid),
    audit: db.prepare(`SELECT * FROM audit_logs WHERE entity_id = ? ORDER BY created_at DESC LIMIT 20`).all(vid),
  });
});

apiRouter.post('/vehicles', requireAuth, requirePermission('vehicles', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.registration_number || !b.vehicle_name || !b.manufacturer || !b.model || !b.seating_capacity) {
    res.status(400).json({ error: 'Registration number, vehicle name, manufacturer, model, and seating capacity are required.' });
    return;
  }
  const dup = db.prepare(`SELECT vehicle_id FROM vehicles WHERE UPPER(registration_number) = UPPER(?)`).get(String(b.registration_number).trim());
  if (dup) {
    res.status(409).json({ error: 'A vehicle with this registration number already exists.' });
    return;
  }
  const vehicleId = b.vehicle_id?.trim() || makeId('VEH');
  db.prepare(`
    INSERT INTO vehicles (
      vehicle_id, registration_number, vehicle_name, manufacturer, model, vehicle_type, ownership_type,
      manufacturing_year, purchase_date, purchase_cost, seating_capacity, standing_capacity, fuel_type,
      engine_number, chassis_number, current_odometer, photo_url, remarks, status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    vehicleId,
    String(b.registration_number).trim().toUpperCase(),
    String(b.vehicle_name).trim(),
    String(b.manufacturer).trim(),
    String(b.model).trim(),
    String(b.vehicle_type || 'Standard Bus (40-Seater)'),
    String(b.ownership_type || 'University Owned'),
    Number(b.manufacturing_year || new Date().getFullYear()),
    String(b.purchase_date || new Date().toISOString().slice(0, 10)),
    Number(b.purchase_cost || 0),
    Number(b.seating_capacity),
    Number(b.standing_capacity || 0),
    String(b.fuel_type || 'Diesel'),
    String(b.engine_number || 'PENDING'),
    String(b.chassis_number || 'PENDING'),
    Number(b.current_odometer || 0),
    String(b.photo_url || '/src/assets/images/university_shuttle_bus_1796648223456.jpg'),
    String(b.remarks || ''),
    String(b.status || 'Available')
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'CREATE', 'vehicle', vehicleId, `Registered vehicle ${b.registration_number}`);
  res.status(201).json({ vehicle_id: vehicleId });
});

apiRouter.put('/vehicles/:id', requireAuth, requirePermission('vehicles', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const vid = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM vehicles WHERE vehicle_id = ?`).get(vid) as any;
  if (!existing) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  db.prepare(`
    UPDATE vehicles SET
      vehicle_name = ?, manufacturer = ?, model = ?, vehicle_type = ?, ownership_type = ?,
      manufacturing_year = ?, seating_capacity = ?, standing_capacity = ?, fuel_type = ?,
      current_odometer = ?, status = ?, remarks = ?, updated_at = datetime('now')
    WHERE vehicle_id = ?
  `).run(
    b.vehicle_name ?? existing.vehicle_name,
    b.manufacturer ?? existing.manufacturer,
    b.model ?? existing.model,
    b.vehicle_type ?? existing.vehicle_type,
    b.ownership_type ?? existing.ownership_type,
    Number(b.manufacturing_year ?? existing.manufacturing_year),
    Number(b.seating_capacity ?? existing.seating_capacity),
    Number(b.standing_capacity ?? existing.standing_capacity),
    b.fuel_type ?? existing.fuel_type,
    Number(b.current_odometer ?? existing.current_odometer),
    b.status ?? existing.status,
    b.remarks ?? existing.remarks,
    vid
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPDATE', 'vehicle', vid, `Updated vehicle status=${b.status ?? existing.status}`);
  res.json({ ok: true });
});

apiRouter.patch('/vehicles/:id/archive', requireAuth, requirePermission('vehicles', 'edit'), (req: AuthedRequest, res) => {
  const vid = String(req.params.id);
  const activeAlloc = (db.prepare(`SELECT COUNT(*) as c FROM student_allocations WHERE vehicle_id = ? AND status = 'Active'`).get(vid) as any).c;
  if (activeAlloc > 0) {
    res.status(409).json({ error: `Cannot archive vehicle with ${activeAlloc} active student allocations. Transfer passengers first.` });
    return;
  }
  db.prepare(`UPDATE vehicles SET archived = 1, status = 'Retired', updated_at = datetime('now') WHERE vehicle_id = ?`).run(vid);
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'ARCHIVE', 'vehicle', vid, 'Archived vehicle');
  res.json({ ok: true });
});

apiRouter.delete('/vehicles/:id', requireAuth, requirePermission('vehicles', 'delete'), (req: AuthedRequest, res) => {
  const vid = String(req.params.id);
  const stuCount = (db.prepare(`SELECT COUNT(*) as c FROM student_allocations WHERE vehicle_id = ? AND status = 'Active'`).get(vid) as any).c;
  const tripCount = (db.prepare(`SELECT COUNT(*) as c FROM trips WHERE vehicle_id = ? AND status IN ('Scheduled', 'Started', 'In Progress')`).get(vid) as any).c;
  if (stuCount > 0 || tripCount > 0) {
    res.status(409).json({ error: 'Cannot delete vehicle with active allocations or scheduled/in-progress trips. Archive instead.' });
    return;
  }
  db.prepare(`DELETE FROM vehicles WHERE vehicle_id = ?`).run(vid);
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'DELETE', 'vehicle', vid, 'Deleted vehicle record');
  res.json({ ok: true });
});

apiRouter.post('/vehicles/:id/documents', requireAuth, requirePermission('vehicles', 'edit'), (req: AuthedRequest, res) => {
  const vid = String(req.params.id);
  const b = req.body ?? {};
  if (!b.doc_type || !b.doc_number || !b.issue_date || !b.expiry_date || !b.file_name) {
    res.status(400).json({ error: 'Document type, number, issue date, expiry date, and file name are required.' });
    return;
  }
  const docId = makeId('DOC');
  db.prepare(`
    INSERT INTO vehicle_documents (doc_id, vehicle_id, doc_type, doc_number, issue_date, expiry_date, file_name, file_data_url, verification_status, reminder_days)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    docId,
    vid,
    b.doc_type,
    b.doc_number,
    b.issue_date,
    b.expiry_date,
    b.file_name,
    b.file_data_url || null,
    b.verification_status || 'Pending',
    Number(b.reminder_days || 30)
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPLOAD_DOC', 'vehicle_document', docId, `${b.doc_type} added for ${vid}`);
  res.status(201).json({ doc_id: docId });
});

// ==========================================
// 6. ROUTE MANAGEMENT, STOPS, SCHEDULES & ASSIGNMENTS
// ==========================================
apiRouter.get('/routes', requireAuth, requirePermission('routes', 'view'), (_req, res) => {
  const routes = db.prepare(`
    SELECT r.*,
      va.vehicle_id as assigned_vehicle_id,
      v.registration_number as assigned_vehicle_reg,
      v.seating_capacity as seating_capacity,
      va.driver_id as assigned_driver_id,
      d.full_name as assigned_driver_name,
      (SELECT COUNT(*) FROM route_stops rs WHERE rs.route_id = r.route_id) as stop_count,
      (SELECT COUNT(*) FROM student_allocations sa WHERE sa.route_id = r.route_id AND sa.status = 'Active') as student_count,
      (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.route_id = r.route_id AND fa.status = 'Active') as faculty_count
    FROM routes r
    LEFT JOIN vehicle_assignments va ON va.route_id = r.route_id AND va.status = 'Active'
    LEFT JOIN vehicles v ON v.vehicle_id = va.vehicle_id
    LEFT JOIN drivers d ON d.driver_id = va.driver_id
    ORDER BY r.route_number ASC
  `).all() as any[];

  const stops = db.prepare(`SELECT * FROM route_stops ORDER BY stop_sequence ASC`).all() as any[];
  const schedules = db.prepare(`SELECT * FROM route_schedules ORDER BY departure_time ASC`).all() as any[];

  res.json(
    routes.map((r) => ({
      ...r,
      stops: stops.filter((s) => s.route_id === r.route_id),
      schedules: schedules.filter((sc) => sc.route_id === r.route_id),
    }))
  );
});

apiRouter.post('/routes', requireAuth, requirePermission('routes', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.route_name || !b.route_number || !b.starting_point || !b.destination) {
    res.status(400).json({ error: 'Route name, route number, starting point, and destination are required.' });
    return;
  }
  const dup = db.prepare(`SELECT route_id FROM routes WHERE UPPER(route_number) = UPPER(?)`).get(String(b.route_number).trim());
  if (dup) {
    res.status(409).json({ error: 'Route number already exists.' });
    return;
  }
  const routeId = makeId('RTE');
  db.prepare(`
    INSERT INTO routes (route_id, route_name, route_number, starting_point, destination, total_distance_km, estimated_duration_min, operating_days, campus, status, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    routeId,
    b.route_name,
    String(b.route_number).toUpperCase(),
    b.starting_point,
    b.destination,
    Number(b.total_distance_km || 10),
    Number(b.estimated_duration_min || 30),
    b.operating_days || 'Mon-Fri',
    b.campus || 'Main Academic Campus',
    b.status || 'Active',
    b.description || ''
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'CREATE', 'route', routeId, `Created route ${b.route_number}`);
  res.status(201).json({ route_id: routeId });
});

apiRouter.put('/routes/:id', requireAuth, requirePermission('routes', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const rid = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM routes WHERE route_id = ?`).get(rid) as any;
  if (!existing) {
    res.status(404).json({ error: 'Route not found.' });
    return;
  }
  db.prepare(`
    UPDATE routes SET route_name = ?, starting_point = ?, destination = ?, total_distance_km = ?, estimated_duration_min = ?, operating_days = ?, campus = ?, status = ?, description = ?
    WHERE route_id = ?
  `).run(
    b.route_name ?? existing.route_name,
    b.starting_point ?? existing.starting_point,
    b.destination ?? existing.destination,
    Number(b.total_distance_km ?? existing.total_distance_km),
    Number(b.estimated_duration_min ?? existing.estimated_duration_min),
    b.operating_days ?? existing.operating_days,
    b.campus ?? existing.campus,
    b.status ?? existing.status,
    b.description ?? existing.description,
    rid
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPDATE', 'route', rid, `Updated route status=${b.status ?? existing.status}`);
  res.json({ ok: true });
});

apiRouter.post('/routes/:id/stops', requireAuth, requirePermission('routes', 'edit'), (req: AuthedRequest, res) => {
  const rid = String(req.params.id);
  const b = req.body ?? {};
  if (!b.stop_name || !b.address || !b.pickup_time || !b.dropoff_time) {
    res.status(400).json({ error: 'Stop name, address, pickup time, and drop-off time are required.' });
    return;
  }
  const maxSeq = (db.prepare(`SELECT COALESCE(MAX(stop_sequence), 0) as m FROM route_stops WHERE route_id = ?`).get(rid) as any).m;
  const stopId = makeId('STP');
  db.prepare(`
    INSERT INTO route_stops (stop_id, route_id, stop_name, address, landmark, latitude, longitude, stop_sequence, pickup_time, dropoff_time, distance_from_prev_km, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
  `).run(
    stopId,
    rid,
    b.stop_name,
    b.address,
    b.landmark || '',
    b.latitude ? Number(b.latitude) : null,
    b.longitude ? Number(b.longitude) : null,
    Number(b.stop_sequence || maxSeq + 1),
    b.pickup_time,
    b.dropoff_time,
    Number(b.distance_from_prev_km || 0)
  );
  res.status(201).json({ stop_id: stopId });
});

apiRouter.patch('/routes/:id/stops/reorder', requireAuth, requirePermission('routes', 'edit'), (req, res) => {
  const { stopIds } = req.body ?? {};
  if (!Array.isArray(stopIds)) {
    res.status(400).json({ error: 'stopIds array required.' });
    return;
  }
  const stmt = db.prepare(`UPDATE route_stops SET stop_sequence = ? WHERE stop_id = ? AND route_id = ?`);
  const tx = db.transaction(() => {
    stopIds.forEach((sid: string, idx: number) => stmt.run(idx + 1, sid, req.params.id));
  });
  tx();
  res.json({ ok: true });
});

apiRouter.delete('/routes/:routeId/stops/:stopId', requireAuth, requirePermission('routes', 'edit'), (req, res) => {
  db.prepare(`DELETE FROM route_stops WHERE stop_id = ? AND route_id = ?`).run(req.params.stopId, req.params.routeId);
  res.json({ ok: true });
});

apiRouter.post('/routes/:id/schedules', requireAuth, requirePermission('routes', 'edit'), (req, res) => {
  const b = req.body ?? {};
  if (!b.trip_type || !b.departure_time || !b.arrival_time) {
    res.status(400).json({ error: 'Trip type, departure time, and arrival time are required.' });
    return;
  }
  const sid = makeId('SCH');
  db.prepare(`
    INSERT INTO route_schedules (schedule_id, route_id, trip_type, departure_time, arrival_time, effective_from, effective_to, status, suspended_reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sid,
    req.params.id,
    b.trip_type,
    b.departure_time,
    b.arrival_time,
    b.effective_from || '2026-08-01',
    b.effective_to || '2027-05-31',
    b.status || 'Active',
    b.suspended_reason || ''
  );
  res.status(201).json({ schedule_id: sid });
});

apiRouter.post('/routes/:id/assign', requireAuth, requirePermission('routes', 'edit'), (req: AuthedRequest, res) => {
  const routeId = String(req.params.id);
  const { vehicle_id, driver_id, conductor_id, start_date } = req.body ?? {};
  if (!vehicle_id || !driver_id) {
    res.status(400).json({ error: 'Vehicle and driver are required for route assignment.' });
    return;
  }

  // Prevent vehicle double-booking on another active route
  const vehicleConflict = db.prepare(`SELECT route_id FROM vehicle_assignments WHERE vehicle_id = ? AND route_id != ? AND status = 'Active'`).get(vehicle_id, routeId) as any;
  if (vehicleConflict) {
    res.status(409).json({ error: `Vehicle ${vehicle_id} is already actively assigned to route ${vehicleConflict.route_id}.` });
    return;
  }

  // Prevent driver scheduling conflict on another active route
  const driverConflict = db.prepare(`SELECT route_id FROM vehicle_assignments WHERE driver_id = ? AND route_id != ? AND status = 'Active'`).get(driver_id, routeId) as any;
  if (driverConflict) {
    res.status(409).json({ error: `Driver ${driver_id} is already assigned to route ${driverConflict.route_id}.` });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(`UPDATE vehicle_assignments SET status = 'Completed', end_date = date('now') WHERE route_id = ? AND status = 'Active'`).run(routeId);
    const aid = makeId('ASN');
    db.prepare(`
      INSERT INTO vehicle_assignments (assignment_id, vehicle_id, route_id, driver_id, conductor_id, start_date, status)
      VALUES (?, ?, ?, ?, ?, ?, 'Active')
    `).run(aid, vehicle_id, routeId, driver_id, conductor_id || null, start_date || new Date().toISOString().slice(0, 10));
    db.prepare(`UPDATE vehicles SET status = 'Assigned' WHERE vehicle_id = ? AND status = 'Available'`).run(vehicle_id);
    db.prepare(`UPDATE drivers SET assigned_vehicle_id = ?, assigned_route_id = ?, availability_status = 'On Duty' WHERE driver_id = ?`).run(vehicle_id, routeId, driver_id);
  });
  tx();
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'ASSIGN', 'route', routeId, `Assigned ${vehicle_id} & ${driver_id}`);
  res.json({ ok: true });
});

// ==========================================
// 7. DRIVER & STAFF MANAGEMENT
// ==========================================
apiRouter.get('/drivers', requireAuth, requirePermission('drivers', 'view'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const isPersonal = user.role === UserRole.DRIVER;

  const drivers = (
    isPersonal && user.linkedEntityId
      ? db.prepare(`
          SELECT d.*, v.registration_number as assigned_vehicle_reg, r.route_name as assigned_route_name,
            (SELECT COUNT(*) FROM trips t WHERE t.driver_id = d.driver_id AND t.status = 'Completed') as trips_completed,
            (SELECT COUNT(*) FROM incidents i WHERE i.driver_id = d.driver_id) as incident_count
          FROM drivers d
          LEFT JOIN vehicles v ON v.vehicle_id = d.assigned_vehicle_id
          LEFT JOIN routes r ON r.route_id = d.assigned_route_id
          WHERE d.driver_id = ?
        `).all(user.linkedEntityId)
      : db.prepare(`
          SELECT d.*, v.registration_number as assigned_vehicle_reg, r.route_name as assigned_route_name,
            (SELECT COUNT(*) FROM trips t WHERE t.driver_id = d.driver_id AND t.status = 'Completed') as trips_completed,
            (SELECT COUNT(*) FROM incidents i WHERE i.driver_id = d.driver_id) as incident_count
          FROM drivers d
          LEFT JOIN vehicles v ON v.vehicle_id = d.assigned_vehicle_id
          LEFT JOIN routes r ON r.route_id = d.assigned_route_id
          ORDER BY d.driver_id ASC
        `).all()
  ) as any[];

  const staff = isPersonal ? [] : db.prepare(`SELECT * FROM transport_staff ORDER BY staff_id ASC`).all();
  const attendance = db.prepare(`SELECT * FROM driver_attendance ORDER BY date DESC LIMIT 40`).all();

  res.json({ drivers, staff, attendance });
});

apiRouter.post('/drivers', requireAuth, requirePermission('drivers', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.full_name || !b.mobile || !b.licence_number || !b.licence_expiry) {
    res.status(400).json({ error: 'Full name, mobile, licence number, and licence expiry are required.' });
    return;
  }
  const dup = db.prepare(`SELECT driver_id FROM drivers WHERE UPPER(licence_number) = UPPER(?)`).get(String(b.licence_number).trim());
  if (dup) {
    res.status(409).json({ error: 'Driver with this licence number already exists.' });
    return;
  }
  const driverId = makeId('DRV');
  db.prepare(`
    INSERT INTO drivers (
      driver_id, full_name, photo_url, mobile, email, address, emergency_contact, joining_date,
      employment_type, licence_number, licence_category, licence_expiry, licence_doc_name,
      licence_verified, medical_clearance_date, training_record, availability_status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    driverId,
    b.full_name,
    b.photo_url || '/src/assets/images/avatar_driver_portrait_1796648224607.jpg',
    b.mobile,
    b.email || '',
    b.address || '',
    b.emergency_contact || '',
    b.joining_date || new Date().toISOString().slice(0, 10),
    b.employment_type || 'Permanent',
    String(b.licence_number).toUpperCase(),
    b.licence_category || 'Heavy Passenger Vehicle (HPV)',
    b.licence_expiry,
    b.licence_doc_name || 'Licence_Uploaded.pdf',
    b.licence_verified || 'Verified',
    b.medical_clearance_date || new Date().toISOString().slice(0, 10),
    b.training_record || '',
    b.availability_status || 'Available'
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'CREATE', 'driver', driverId, `Added driver ${b.full_name}`);
  res.status(201).json({ driver_id: driverId });
});

apiRouter.post('/staff', requireAuth, requirePermission('drivers', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.full_name || !b.role_type || !b.mobile) {
    res.status(400).json({ error: 'Full name, staff role, and mobile are required.' });
    return;
  }
  const sid = makeId('STF');
  db.prepare(`
    INSERT INTO transport_staff (staff_id, full_name, role_type, mobile, email, joining_date, shift, assigned_route_id, assigned_vehicle_id, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0)
  `).run(sid, b.full_name, b.role_type, b.mobile, b.email || '', b.joining_date || new Date().toISOString().slice(0, 10), b.shift || 'Morning', b.assigned_route_id || null, b.assigned_vehicle_id || null);
  res.status(201).json({ staff_id: sid });
});

apiRouter.post('/driver-attendance', requireAuth, requirePermission('drivers', 'edit'), (req, res) => {
  const b = req.body ?? {};
  if (!b.person_name || !b.date || !b.status) {
    res.status(400).json({ error: 'Person name, date, and attendance status are required.' });
    return;
  }
  const id = makeId('DAT');
  db.prepare(`
    INSERT INTO driver_attendance (attendance_id, driver_id, staff_id, person_name, date, shift, status, substitute_driver_id, overtime_hours, remarks)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, b.driver_id || null, b.staff_id || null, b.person_name, b.date, b.shift || 'Morning', b.status, b.substitute_driver_id || null, Number(b.overtime_hours || 0), b.remarks || '');
  res.status(201).json({ attendance_id: id });
});

// ==========================================
// 8 & 9. STUDENT & FACULTY APPLICATIONS & ALLOCATIONS
// ==========================================
apiRouter.get('/applications', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const typeFilter = req.query.type ? String(req.query.type) : null;

  if (user.role === UserRole.STUDENT || user.role === UserRole.FACULTY) {
    const pid = user.linkedEntityId || user.id;
    const rows = db.prepare(`
      SELECT a.*, r.route_number, r.route_name
      FROM transport_applications a
      LEFT JOIN routes r ON r.route_id = a.preferred_route_id
      WHERE a.erp_person_id = ?
      ORDER BY a.application_date DESC
    `).all(pid);
    res.json(rows);
    return;
  }

  const rows = typeFilter
    ? db.prepare(`SELECT a.*, r.route_number, r.route_name FROM transport_applications a LEFT JOIN routes r ON r.route_id = a.preferred_route_id WHERE a.applicant_type = ? ORDER BY a.application_date DESC`).all(typeFilter)
    : db.prepare(`SELECT a.*, r.route_number, r.route_name FROM transport_applications a LEFT JOIN routes r ON r.route_id = a.preferred_route_id ORDER BY a.application_date DESC`).all();
  res.json(rows);
});

apiRouter.post('/applications', requireAuth, (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const user = req.user!;
  const applicantType = b.applicant_type || (user.role === UserRole.FACULTY ? 'Faculty' : 'Student');
  const erpId = String(b.erp_person_id || user.linkedEntityId || '').trim();

  if (!erpId || !b.applicant_name || !b.preferred_route_id) {
    res.status(400).json({ error: 'ERP ID, applicant name, and preferred route are required.' });
    return;
  }

  // Duplicate application prevention
  const existing = db.prepare(`SELECT application_id FROM transport_applications WHERE erp_person_id = ? AND status IN ('Submitted', 'Under Review', 'Waitlisted')`).get(erpId);
  if (existing) {
    res.status(409).json({ error: 'Duplicate application detected: an active or pending transport application already exists for this ID.' });
    return;
  }

  const appId = makeId('APP');
  db.prepare(`
    INSERT INTO transport_applications (
      application_id, applicant_type, erp_person_id, applicant_name, department, contact,
      application_date, preferred_route_id, preferred_pickup_stop_id, preferred_drop_stop_id,
      requested_start_date, requested_end_date, fee_amount, supporting_doc_name, status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, date('now'), ?, ?, ?, ?, ?, ?, ?, 'Submitted', 0)
  `).run(
    appId,
    applicantType,
    erpId,
    b.applicant_name,
    b.department || 'General',
    b.contact || '',
    b.preferred_route_id,
    b.preferred_pickup_stop_id || '',
    b.preferred_drop_stop_id || '',
    b.requested_start_date || new Date().toISOString().slice(0, 10),
    b.requested_end_date || '2027-05-31',
    Number(b.fee_amount || 14500),
    b.supporting_doc_name || ''
  );

  createNotification('Applications', 'New Transport Application', `${b.applicant_name} (${erpId}) applied for route ${b.preferred_route_id}.`, 'Info', 'TRANSPORT_MANAGER', 'application', appId);
  res.status(201).json({ application_id: appId });
});

apiRouter.post('/applications/:id/decision', requireAuth, requirePermission('student_allocations', 'approve'), (req: AuthedRequest, res) => {
  const appId = String(req.params.id);
  const { decision, vehicle_id, seat_number, pickup_stop_id, drop_stop_id, review_notes } = req.body ?? {};
  const app = db.prepare(`SELECT * FROM transport_applications WHERE application_id = ?`).get(appId) as any;
  if (!app) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }

  if (decision === 'Approved') {
    if (!vehicle_id || !seat_number) {
      res.status(400).json({ error: 'Vehicle and seat number are required to approve allocation.' });
      return;
    }

    // Check capacity
    const veh = db.prepare(`SELECT seating_capacity, registration_number FROM vehicles WHERE vehicle_id = ?`).get(vehicle_id) as any;
    if (!veh) {
      res.status(404).json({ error: 'Assigned vehicle not found.' });
      return;
    }
    const usedSeats =
      (db.prepare(`SELECT COUNT(*) as c FROM student_allocations WHERE vehicle_id = ? AND status = 'Active'`).get(vehicle_id) as any).c +
      (db.prepare(`SELECT COUNT(*) as c FROM faculty_allocations WHERE vehicle_id = ? AND status = 'Active'`).get(vehicle_id) as any).c;

    if (usedSeats >= veh.seating_capacity) {
      res.status(409).json({ error: `Vehicle ${veh.registration_number} has reached maximum seating capacity (${veh.seating_capacity}/${veh.seating_capacity}). Please waitlist or choose another vehicle.` });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare(`UPDATE transport_applications SET status = 'Approved', reviewed_by = ?, review_notes = ? WHERE application_id = ?`).run(req.user!.fullName, review_notes || '', appId);
      if (app.applicant_type === 'Student') {
        const stuRef = (db.prepare(`SELECT * FROM erp_students_ref WHERE student_id = ?`).get(app.erp_person_id) as any) || {};
        db.prepare(`
          INSERT INTO student_allocations (
            allocation_id, student_id, student_name, course, department, semester, batch, contact,
            guardian_contact, student_status, route_id, vehicle_id, pickup_stop_id, drop_stop_id,
            seat_number, allocation_type, start_date, end_date, status, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, 'Regular', ?, ?, 'Active', 0)
        `).run(
          makeId('SAL'),
          app.erp_person_id,
          app.applicant_name,
          stuRef.course || 'Degree Program',
          app.department,
          stuRef.semester || 'Current',
          stuRef.batch || '2026',
          app.contact,
          stuRef.guardian_contact || 'On File',
          app.preferred_route_id,
          vehicle_id,
          pickup_stop_id || app.preferred_pickup_stop_id || 'STP-101',
          drop_stop_id || app.preferred_drop_stop_id || 'STP-104',
          seat_number,
          app.requested_start_date,
          app.requested_end_date
        );
      } else {
        const facRef = (db.prepare(`SELECT * FROM erp_faculty_ref WHERE faculty_id = ?`).get(app.erp_person_id) as any) || {};
        db.prepare(`
          INSERT INTO faculty_allocations (
            allocation_id, faculty_id, faculty_name, department, designation, contact,
            route_id, pickup_stop_id, vehicle_id, seat_number, start_date, end_date, status, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0)
        `).run(
          makeId('FAL'),
          app.erp_person_id,
          app.applicant_name,
          app.department,
          facRef.designation || 'Faculty',
          app.contact,
          app.preferred_route_id,
          pickup_stop_id || app.preferred_pickup_stop_id || 'STP-501',
          vehicle_id,
          seat_number,
          app.requested_start_date,
          app.requested_end_date
        );
      }

      // Create corresponding fee record (Unpaid until verified payment!)
      db.prepare(`
        INSERT INTO transport_fee_records (
          fee_id, person_type, person_id, person_name, route_id, academic_year, semester,
          fee_basis, base_amount, concession_amount, net_amount, paid_amount, due_date, status, is_demo
        ) VALUES (?, ?, ?, ?, ?, '2026-2027', 'Odd Semester (Fall 2026)', 'Route-wise', ?, 0, ?, 0, date('now', '+15 days'), 'Unpaid', 0)
      `).run(makeId('FEE'), app.applicant_type, app.erp_person_id, app.applicant_name, app.preferred_route_id, app.fee_amount || 14500, app.fee_amount || 14500);
    });
    tx();
  } else {
    db.prepare(`UPDATE transport_applications SET status = ?, reviewed_by = ?, review_notes = ? WHERE application_id = ?`).run(decision, req.user!.fullName, review_notes || '', appId);
  }

  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'DECISION', 'transport_application', appId, `Marked ${decision}`);
  res.json({ ok: true });
});

apiRouter.get('/student-allocations', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === UserRole.STUDENT) {
    const rows = db.prepare(`
      SELECT sa.*, r.route_number, r.route_name, v.registration_number,
        s1.stop_name as pickup_stop_name, s2.stop_name as drop_stop_name
      FROM student_allocations sa
      JOIN routes r ON r.route_id = sa.route_id
      JOIN vehicles v ON v.vehicle_id = sa.vehicle_id
      LEFT JOIN route_stops s1 ON s1.stop_id = sa.pickup_stop_id
      LEFT JOIN route_stops s2 ON s2.stop_id = sa.drop_stop_id
      WHERE sa.student_id = ?
    `).all(user.linkedEntityId || user.id);
    res.json(rows);
    return;
  }
  if (!PERMISSION_MATRIX[user.role].student_allocations.view) {
    res.status(403).json({ error: 'Access denied to student allocations.' });
    return;
  }
  const rows = db.prepare(`
    SELECT sa.*, r.route_number, r.route_name, v.registration_number,
      s1.stop_name as pickup_stop_name, s2.stop_name as drop_stop_name
    FROM student_allocations sa
    JOIN routes r ON r.route_id = sa.route_id
    JOIN vehicles v ON v.vehicle_id = sa.vehicle_id
    LEFT JOIN route_stops s1 ON s1.stop_id = sa.pickup_stop_id
    LEFT JOIN route_stops s2 ON s2.stop_id = sa.drop_stop_id
    ORDER BY sa.created_at DESC
  `).all();
  res.json(rows);
});

apiRouter.post('/student-allocations', requireAuth, requirePermission('student_allocations', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.student_id || !b.student_name || !b.route_id || !b.vehicle_id || !b.seat_number) {
    res.status(400).json({ error: 'Student ID, name, route, vehicle, and seat number are required.' });
    return;
  }
  const dup = db.prepare(`SELECT allocation_id FROM student_allocations WHERE student_id = ? AND status = 'Active'`).get(b.student_id);
  if (dup) {
    res.status(409).json({ error: 'Student already has an active transport allocation.' });
    return;
  }
  const veh = db.prepare(`SELECT seating_capacity, registration_number FROM vehicles WHERE vehicle_id = ?`).get(b.vehicle_id) as any;
  if (!veh) {
    res.status(404).json({ error: 'Selected vehicle not found.' });
    return;
  }
  const usedSeats =
    (db.prepare(`SELECT COUNT(*) as c FROM student_allocations WHERE vehicle_id = ? AND status = 'Active'`).get(b.vehicle_id) as any).c +
    (db.prepare(`SELECT COUNT(*) as c FROM faculty_allocations WHERE vehicle_id = ? AND status = 'Active'`).get(b.vehicle_id) as any).c;

  if (usedSeats >= veh.seating_capacity && b.allocation_type !== 'Waitlist') {
    res.status(409).json({ error: `Vehicle ${veh.registration_number} is at full capacity (${veh.seating_capacity} seats). Use Waitlist or select another vehicle.` });
    return;
  }

  const aid = makeId('SAL');
  db.prepare(`
    INSERT INTO student_allocations (
      allocation_id, student_id, student_name, course, department, semester, batch, contact,
      guardian_contact, student_status, route_id, vehicle_id, pickup_stop_id, drop_stop_id,
      seat_number, allocation_type, start_date, end_date, status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0)
  `).run(
    aid,
    b.student_id,
    b.student_name,
    b.course || 'B.Tech',
    b.department || 'General',
    b.semester || '1st Sem',
    b.batch || '2026',
    b.contact || '',
    b.guardian_contact || '',
    b.route_id,
    b.vehicle_id,
    b.pickup_stop_id || '',
    b.drop_stop_id || '',
    b.seat_number,
    b.allocation_type || 'Regular',
    b.start_date || new Date().toISOString().slice(0, 10),
    b.end_date || '2027-05-31'
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'CREATE', 'student_allocation', aid, `Allocated ${b.student_name} to ${b.vehicle_id}`);
  res.status(201).json({ allocation_id: aid });
});

apiRouter.patch('/student-allocations/:id', requireAuth, requirePermission('student_allocations', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const aid = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM student_allocations WHERE allocation_id = ?`).get(aid) as any;
  if (!existing) {
    res.status(404).json({ error: 'Allocation not found.' });
    return;
  }
  db.prepare(`UPDATE student_allocations SET route_id = ?, vehicle_id = ?, pickup_stop_id = ?, drop_stop_id = ?, seat_number = ?, status = ? WHERE allocation_id = ?`).run(
    b.route_id ?? existing.route_id,
    b.vehicle_id ?? existing.vehicle_id,
    b.pickup_stop_id ?? existing.pickup_stop_id,
    b.drop_stop_id ?? existing.drop_stop_id,
    b.seat_number ?? existing.seat_number,
    b.status ?? existing.status,
    aid
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPDATE', 'student_allocation', aid, `Updated status=${b.status ?? existing.status}`);
  res.json({ ok: true });
});

apiRouter.get('/faculty-allocations', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === UserRole.FACULTY) {
    const rows = db.prepare(`
      SELECT fa.*, r.route_number, r.route_name, v.registration_number, s1.stop_name as pickup_stop_name
      FROM faculty_allocations fa
      JOIN routes r ON r.route_id = fa.route_id
      JOIN vehicles v ON v.vehicle_id = fa.vehicle_id
      LEFT JOIN route_stops s1 ON s1.stop_id = fa.pickup_stop_id
      WHERE fa.faculty_id = ?
    `).all(user.linkedEntityId || user.id);
    res.json(rows);
    return;
  }
  if (!PERMISSION_MATRIX[user.role].faculty_allocations.view) {
    res.status(403).json({ error: 'Access denied to faculty allocations.' });
    return;
  }
  const rows = db.prepare(`
    SELECT fa.*, r.route_number, r.route_name, v.registration_number, s1.stop_name as pickup_stop_name
    FROM faculty_allocations fa
    JOIN routes r ON r.route_id = fa.route_id
    JOIN vehicles v ON v.vehicle_id = fa.vehicle_id
    LEFT JOIN route_stops s1 ON s1.stop_id = fa.pickup_stop_id
    ORDER BY fa.created_at DESC
  `).all();
  res.json(rows);
});

apiRouter.post('/faculty-allocations', requireAuth, requirePermission('faculty_allocations', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.faculty_id || !b.faculty_name || !b.route_id || !b.vehicle_id) {
    res.status(400).json({ error: 'Faculty ID, name, route, and vehicle are required.' });
    return;
  }
  const aid = makeId('FAL');
  db.prepare(`
    INSERT INTO faculty_allocations (
      allocation_id, faculty_id, faculty_name, department, designation, contact,
      route_id, pickup_stop_id, vehicle_id, seat_number, start_date, end_date, status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 0)
  `).run(
    aid,
    b.faculty_id,
    b.faculty_name,
    b.department || 'Faculty',
    b.designation || 'Faculty',
    b.contact || '',
    b.route_id,
    b.pickup_stop_id || '',
    b.vehicle_id,
    b.seat_number || 'Reserved',
    b.start_date || new Date().toISOString().slice(0, 10),
    b.end_date || '2027-05-31'
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'CREATE', 'faculty_allocation', aid, `Allocated ${b.faculty_name}`);
  res.status(201).json({ allocation_id: aid });
});

apiRouter.patch('/faculty-allocations/:id', requireAuth, requirePermission('faculty_allocations', 'edit'), (req, res) => {
  const b = req.body ?? {};
  const existing = db.prepare(`SELECT * FROM faculty_allocations WHERE allocation_id = ?`).get(req.params.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Faculty allocation not found.' });
    return;
  }
  db.prepare(`UPDATE faculty_allocations SET route_id = ?, vehicle_id = ?, pickup_stop_id = ?, status = ? WHERE allocation_id = ?`).run(
    b.route_id ?? existing.route_id,
    b.vehicle_id ?? existing.vehicle_id,
    b.pickup_stop_id ?? existing.pickup_stop_id,
    b.status ?? existing.status,
    req.params.id
  );
  res.json({ ok: true });
});

// ==========================================
// 10. TRANSPORT ATTENDANCE (Boarding & Drop-off strictly separate!)
// ==========================================
apiRouter.get('/attendance', requireAuth, requirePermission('attendance', 'view'), (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === UserRole.STUDENT || user.role === UserRole.FACULTY) {
    res.json(db.prepare(`SELECT * FROM transport_attendance WHERE person_id = ? ORDER BY date DESC`).all(user.linkedEntityId || user.id));
    return;
  }
  const rows = db.prepare(`
    SELECT ta.*, r.route_number, r.route_name, v.registration_number
    FROM transport_attendance ta
    LEFT JOIN routes r ON r.route_id = ta.route_id
    LEFT JOIN vehicles v ON v.vehicle_id = ta.vehicle_id
    ORDER BY ta.date DESC, ta.record_id DESC
  `).all();
  res.json(rows);
});

apiRouter.post('/attendance', requireAuth, requirePermission('attendance', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.date || !b.route_id || !b.vehicle_id || !b.person_id || !b.person_name) {
    res.status(400).json({ error: 'Date, route, vehicle, person ID, and name are required.' });
    return;
  }
  const rid = makeId('ATT');
  // Never automatically mark dropoff_status as Dropped Off when boarding!
  const boardingStatus = b.boarding_status || 'Boarded';
  const boardingTime = boardingStatus === 'Boarded' || boardingStatus === 'Late' ? b.boarding_time || new Date().toTimeString().slice(0, 5) : '';
  const dropoffStatus = b.dropoff_status || (boardingStatus === 'Absent' ? 'Absent' : 'Not Dropped');

  db.prepare(`
    INSERT INTO transport_attendance (
      record_id, date, trip_id, route_id, vehicle_id, person_type, person_id, person_name,
      boarding_status, boarding_time, dropoff_status, dropoff_time, method, correction_status,
      correction_note, recorded_by, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 'None', '', ?, 0)
  `).run(
    rid,
    b.date,
    b.trip_id || null,
    b.route_id,
    b.vehicle_id,
    b.person_type || 'Student',
    b.person_id,
    b.person_name,
    boardingStatus,
    boardingTime,
    dropoffStatus,
    b.method || 'Manual',
    req.user!.fullName
  );
  res.status(201).json({ record_id: rid });
});

apiRouter.patch('/attendance/:id', requireAuth, requirePermission('attendance', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const existing = db.prepare(`SELECT * FROM transport_attendance WHERE record_id = ?`).get(req.params.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Attendance record not found.' });
    return;
  }
  db.prepare(`
    UPDATE transport_attendance SET
      boarding_status = ?, boarding_time = ?, dropoff_status = ?, dropoff_time = ?,
      correction_status = ?, correction_note = ?
    WHERE record_id = ?
  `).run(
    b.boarding_status ?? existing.boarding_status,
    b.boarding_time ?? existing.boarding_time,
    b.dropoff_status ?? existing.dropoff_status,
    b.dropoff_time ?? existing.dropoff_time,
    b.correction_status ?? existing.correction_status,
    b.correction_note ?? existing.correction_note,
    req.params.id
  );
  res.json({ ok: true });
});

// ==========================================
// 11. LIVE GPS TRACKING (Strict non-fabrication policy)
// ==========================================
apiRouter.get('/gps', requireAuth, requirePermission('gps', 'view'), (_req, res) => {
  const status = getErpIntegrationStatus();
  const records = db.prepare(`
    SELECT g.*, v.registration_number, v.vehicle_name, v.status as vehicle_status,
      r.route_number, r.route_name, d.full_name as driver_name
    FROM gps_records g
    JOIN vehicles v ON v.vehicle_id = g.vehicle_id
    LEFT JOIN vehicle_assignments va ON va.vehicle_id = v.vehicle_id AND va.status = 'Active'
    LEFT JOIN routes r ON r.route_id = va.route_id
    LEFT JOIN drivers d ON d.driver_id = va.driver_id
    ORDER BY g.recorded_at DESC
  `).all();

  const routeGeometry = db.prepare(`
    SELECT r.route_id, r.route_number, r.route_name, rs.stop_id, rs.stop_name, rs.stop_sequence, rs.latitude, rs.longitude, rs.pickup_time
    FROM routes r
    JOIN route_stops rs ON rs.route_id = r.route_id
    ORDER BY r.route_number ASC, rs.stop_sequence ASC
  `).all();

  res.json({
    providerConnected: status.gpsProviderConfigured || records.length > 0,
    providerName: status.gpsProviderName,
    telemetryRecords: records,
    routeStopReference: routeGeometry,
  });
});

apiRouter.post('/gps/ingest', requireAuth, requirePermission('gps', 'edit'), (req, res) => {
  const b = req.body ?? {};
  if (!b.vehicle_id || typeof b.latitude !== 'number' || typeof b.longitude !== 'number') {
    res.status(400).json({ error: 'Valid vehicle_id, numeric latitude, and numeric longitude from a GPS device are required.' });
    return;
  }
  const id = makeId('GPS');
  db.prepare(`
    INSERT INTO gps_records (
      gps_id, vehicle_id, trip_id, provider_name, latitude, longitude, speed_kmh, heading,
      next_stop_name, distance_to_next_km, eta_minutes, deviation_alert, speed_alert, unexpected_stop_alert
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.vehicle_id,
    b.trip_id || null,
    b.provider_name || 'Hardware GPS Feed',
    b.latitude,
    b.longitude,
    Number(b.speed_kmh || 0),
    Number(b.heading || 0),
    b.next_stop_name || '',
    b.distance_to_next_km ?? null,
    b.eta_minutes ?? null,
    b.deviation_alert ? 1 : 0,
    Number(b.speed_kmh || 0) > 65 ? 1 : 0,
    b.unexpected_stop_alert ? 1 : 0
  );
  res.status(201).json({ gps_id: id });
});

// ==========================================
// 12. FUEL MANAGEMENT
// ==========================================
apiRouter.get('/fuel', requireAuth, requirePermission('fuel', 'view'), (_req, res) => {
  const rows = db.prepare(`
    SELECT f.*, v.registration_number, v.vehicle_name
    FROM fuel_records f
    JOIN vehicles v ON v.vehicle_id = f.vehicle_id
    ORDER BY f.fuel_date DESC, f.fuel_id DESC
  `).all();
  res.json(rows);
});

apiRouter.post('/fuel', requireAuth, requirePermission('fuel', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.vehicle_id || !b.fuel_station || !b.quantity_litres || !b.price_per_litre || !b.odometer_reading) {
    res.status(400).json({ error: 'Vehicle, station, quantity, price per litre, and odometer reading are required.' });
    return;
  }
  const veh = db.prepare(`SELECT current_odometer, vehicle_type FROM vehicles WHERE vehicle_id = ?`).get(b.vehicle_id) as any;
  if (!veh) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  const prevOdo = Number(b.previous_odometer ?? veh.current_odometer);
  const newOdo = Number(b.odometer_reading);
  const qty = Number(b.quantity_litres);
  const ppl = Number(b.price_per_litre);
  const totalCost = Math.round(qty * ppl * 100) / 100;
  const dist = Math.max(0, newOdo - prevOdo);
  const mileage = qty > 0 && dist > 0 ? Math.round((dist / qty) * 100) / 100 : 0;

  let anomaly = '';
  let status = 'Pending';
  if (mileage > 0 && mileage < 3.1) {
    anomaly = `Abnormal consumption: ${mileage} km/L vs 4.10 km/L fleet baseline`;
    status = 'Flagged';
    createNotification('Fuel Anomaly', 'Abnormal Fuel Consumption Flagged', `${b.vehicle_id} logged ${mileage} km/L on ${b.fuel_date || 'today'}.`, 'Critical', 'TRANSPORT_MANAGER', 'fuel', b.vehicle_id);
  }

  const fid = makeId('FUL');
  db.prepare(`
    INSERT INTO fuel_records (
      fuel_id, vehicle_id, fuel_station, fuel_type, quantity_litres, price_per_litre,
      total_cost, fuel_date, odometer_reading, previous_odometer, mileage_kmpl,
      receipt_name, receipt_data_url, entered_by, approval_status, anomaly_flag, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    fid,
    b.vehicle_id,
    b.fuel_station,
    b.fuel_type || 'Diesel',
    qty,
    ppl,
    totalCost,
    b.fuel_date || new Date().toISOString().slice(0, 10),
    newOdo,
    prevOdo,
    mileage,
    b.receipt_name || '',
    b.receipt_data_url || null,
    req.user!.fullName,
    status,
    anomaly
  );
  if (newOdo > veh.current_odometer) {
    db.prepare(`UPDATE vehicles SET current_odometer = ? WHERE vehicle_id = ?`).run(newOdo, b.vehicle_id);
  }
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'CREATE', 'fuel_record', fid, `Logged ${qty}L (${totalCost}) for ${b.vehicle_id}`);
  res.status(201).json({ fuel_id: fid, anomaly_flag: anomaly });
});

apiRouter.patch('/fuel/:id/approve', requireAuth, requirePermission('fuel', 'approve'), (req: AuthedRequest, res) => {
  const status = req.body?.approval_status || 'Approved';
  db.prepare(`UPDATE fuel_records SET approval_status = ? WHERE fuel_id = ?`).run(status, req.params.id);
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'APPROVE', 'fuel_record', String(req.params.id), `Set status=${status}`);
  res.json({ ok: true });
});

// ==========================================
// 13. MAINTENANCE MANAGEMENT
// ==========================================
apiRouter.get('/maintenance', requireAuth, requirePermission('maintenance', 'view'), (_req, res) => {
  const requests = db.prepare(`
    SELECT m.*, v.registration_number, v.vehicle_name
    FROM maintenance_requests m
    JOIN vehicles v ON v.vehicle_id = m.vehicle_id
    ORDER BY m.start_date DESC
  `).all();
  const records = db.prepare(`
    SELECT mr.*, v.registration_number
    FROM maintenance_records mr
    JOIN vehicles v ON v.vehicle_id = mr.vehicle_id
    ORDER BY mr.service_date DESC
  `).all();
  res.json({ requests, records });
});

apiRouter.post('/maintenance', requireAuth, requirePermission('maintenance', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.vehicle_id || !b.request_type || !b.service_category || !b.reported_fault) {
    res.status(400).json({ error: 'Vehicle, request type, category, and fault description are required.' });
    return;
  }
  const mid = makeId('MNT');
  db.prepare(`
    INSERT INTO maintenance_requests (
      request_id, vehicle_id, request_type, service_category, reported_fault, description,
      priority, reported_by, workshop_name, start_date, expected_completion, estimated_cost,
      bill_name, bill_data_url, remarks, approval_status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 0)
  `).run(
    mid,
    b.vehicle_id,
    b.request_type,
    b.service_category,
    b.reported_fault,
    b.description || '',
    b.priority || 'Medium',
    req.user!.fullName,
    b.workshop_name || 'Campus Fleet Workshop',
    b.start_date || new Date().toISOString().slice(0, 10),
    b.expected_completion || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    Number(b.estimated_cost || 0),
    b.bill_name || '',
    b.bill_data_url || null,
    b.remarks || ''
  );
  if (b.priority === 'Critical' || b.request_type === 'Repair') {
    db.prepare(`UPDATE vehicles SET status = 'Under Maintenance' WHERE vehicle_id = ?`).run(b.vehicle_id);
  }
  createNotification('Maintenance', 'New Maintenance Request', `${b.service_category} logged for ${b.vehicle_id} (${b.priority}).`, b.priority === 'Critical' ? 'Critical' : 'Warning', 'TRANSPORT_MANAGER', 'maintenance', mid);
  res.status(201).json({ request_id: mid });
});

apiRouter.patch('/maintenance/:id', requireAuth, requirePermission('maintenance', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const mid = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM maintenance_requests WHERE request_id = ?`).get(mid) as any;
  if (!existing) {
    res.status(404).json({ error: 'Maintenance request not found.' });
    return;
  }
  const newStatus = b.approval_status ?? existing.approval_status;
  db.prepare(`
    UPDATE maintenance_requests SET
      approval_status = ?, actual_completion = ?, actual_cost = ?, workshop_name = ?, remarks = ?
    WHERE request_id = ?
  `).run(
    newStatus,
    b.actual_completion ?? (newStatus === 'Completed' ? new Date().toISOString().slice(0, 10) : existing.actual_completion),
    Number(b.actual_cost ?? existing.actual_cost),
    b.workshop_name ?? existing.workshop_name,
    b.remarks ?? existing.remarks,
    mid
  );

  if (newStatus === 'Completed') {
    db.prepare(`UPDATE vehicles SET status = 'Available' WHERE vehicle_id = ? AND status = 'Under Maintenance'`).run(existing.vehicle_id);
    const veh = db.prepare(`SELECT current_odometer FROM vehicles WHERE vehicle_id = ?`).get(existing.vehicle_id) as any;
    db.prepare(`
      INSERT INTO maintenance_records (record_id, request_id, vehicle_id, service_type, service_date, odometer_at_service, next_service_date, next_service_odometer, cost, vendor, notes, is_demo)
      VALUES (?, ?, ?, ?, date('now'), ?, date('now', '+180 days'), ?, ?, ?, ?, 0)
    `).run(makeId('MRC'), mid, existing.vehicle_id, existing.service_category, veh?.current_odometer || 0, (veh?.current_odometer || 0) + 10000, Number(b.actual_cost || existing.estimated_cost), b.workshop_name || existing.workshop_name, b.remarks || 'Completed');
  }
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPDATE', 'maintenance', mid, `Status updated to ${newStatus}`);
  res.json({ ok: true });
});

// ==========================================
// 14. TRANSPORT FEE MANAGEMENT
// ==========================================
apiRouter.get('/fees', requireAuth, requirePermission('fees', 'view'), (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === UserRole.STUDENT || user.role === UserRole.FACULTY) {
    const pid = user.linkedEntityId || user.id;
    res.json({
      fees: db.prepare(`SELECT f.*, r.route_number, r.route_name FROM transport_fee_records f LEFT JOIN routes r ON r.route_id = f.route_id WHERE f.person_id = ?`).all(pid),
      payments: db.prepare(`SELECT * FROM transport_payments WHERE person_id = ? ORDER BY payment_date DESC`).all(pid),
      refunds: db.prepare(`SELECT * FROM transport_refunds WHERE person_id = ?`).all(pid),
    });
    return;
  }

  res.json({
    fees: db.prepare(`SELECT f.*, r.route_number, r.route_name FROM transport_fee_records f LEFT JOIN routes r ON r.route_id = f.route_id ORDER BY f.due_date ASC`).all(),
    payments: db.prepare(`SELECT * FROM transport_payments ORDER BY payment_date DESC`).all(),
    refunds: db.prepare(`SELECT * FROM transport_refunds ORDER BY refund_id DESC`).all(),
  });
});

apiRouter.post('/fees', requireAuth, requirePermission('fees', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.person_id || !b.person_name || !b.route_id || !b.base_amount) {
    res.status(400).json({ error: 'Person ID, name, route, and base fee amount are required.' });
    return;
  }
  const base = Number(b.base_amount);
  const concession = Number(b.concession_amount || 0);
  const net = Math.max(0, base - concession);
  const feeId = makeId('FEE');
  const status = net === 0 ? 'Exempted' : 'Unpaid';

  db.prepare(`
    INSERT INTO transport_fee_records (
      fee_id, person_type, person_id, person_name, route_id, academic_year, semester,
      fee_basis, base_amount, concession_amount, exemption_reason, net_amount, paid_amount, due_date, status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0)
  `).run(
    feeId,
    b.person_type || 'Student',
    b.person_id,
    b.person_name,
    b.route_id,
    b.academic_year || '2026-2027',
    b.semester || 'Odd Semester (Fall 2026)',
    b.fee_basis || 'Route-wise',
    base,
    concession,
    b.exemption_reason || '',
    net,
    b.due_date || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    status
  );
  res.status(201).json({ fee_id: feeId });
});

apiRouter.post('/fees/:id/payments', requireAuth, requirePermission('fees', 'edit'), (req: AuthedRequest, res) => {
  const feeId = String(req.params.id);
  const b = req.body ?? {};
  const fee = db.prepare(`SELECT * FROM transport_fee_records WHERE fee_id = ?`).get(feeId) as any;
  if (!fee) {
    res.status(404).json({ error: 'Fee record not found.' });
    return;
  }
  const amount = Number(b.amount);
  if (!amount || amount <= 0 || !b.transaction_ref || !b.payment_method) {
    res.status(400).json({ error: 'Valid positive amount, payment method, and verified transaction reference are required.' });
    return;
  }
  if (!b.verified) {
    res.status(400).json({ error: 'Payment must be verified before updating fee ledger status.' });
    return;
  }

  const payId = makeId('PAY');
  const receiptNo = `RCPT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const newPaid = Math.min(fee.net_amount, fee.paid_amount + amount);
  const newStatus = newPaid >= fee.net_amount ? 'Paid' : 'Partial';

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transport_payments (
        payment_id, fee_id, person_id, amount, payment_date, payment_method, transaction_ref,
        verified, verified_by, receipt_number, notes, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0)
    `).run(payId, feeId, fee.person_id, amount, b.payment_date || new Date().toISOString().slice(0, 10), b.payment_method, b.transaction_ref, req.user!.fullName, receiptNo, b.notes || '');
    db.prepare(`UPDATE transport_fee_records SET paid_amount = ?, status = ? WHERE fee_id = ?`).run(newPaid, newStatus, feeId);
  });
  tx();

  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'VERIFY_PAYMENT', 'transport_fee', feeId, `Verified ${amount} via ${b.transaction_ref} (${receiptNo})`);
  res.status(201).json({ payment_id: payId, receipt_number: receiptNo, status: newStatus });
});

apiRouter.post('/fees/:id/refunds', requireAuth, requirePermission('fees', 'approve'), (req: AuthedRequest, res) => {
  const feeId = String(req.params.id);
  const b = req.body ?? {};
  const fee = db.prepare(`SELECT * FROM transport_fee_records WHERE fee_id = ?`).get(feeId) as any;
  if (!fee || fee.paid_amount <= 0) {
    res.status(400).json({ error: 'No paid balance available to refund.' });
    return;
  }
  const refId = makeId('RFD');
  const amt = Math.min(fee.paid_amount, Number(b.amount || fee.paid_amount));
  db.prepare(`
    INSERT INTO transport_refunds (refund_id, fee_id, payment_id, person_id, amount, reason, status, processed_date, processed_by, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 'Processed', date('now'), ?, 0)
  `).run(refId, feeId, b.payment_id || 'LEDGER', fee.person_id, amt, b.reason || 'Allocation cancelled', req.user!.fullName);
  db.prepare(`UPDATE transport_fee_records SET paid_amount = MAX(0, paid_amount - ?), status = 'Refunded' WHERE fee_id = ?`).run(amt, feeId);
  res.status(201).json({ refund_id: refId });
});

// ==========================================
// 15. TRIP MANAGEMENT
// ==========================================
apiRouter.get('/trips', requireAuth, requirePermission('trips', 'view'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const isDriver = user.role === UserRole.DRIVER || user.role === UserRole.CONDUCTOR;
  const rows =
    isDriver && user.linkedEntityId
      ? db.prepare(`
          SELECT t.*, v.registration_number, r.route_number, r.route_name, d.full_name as driver_name
          FROM trips t
          JOIN vehicles v ON v.vehicle_id = t.vehicle_id
          JOIN routes r ON r.route_id = t.route_id
          JOIN drivers d ON d.driver_id = t.driver_id
          WHERE t.driver_id = ? OR t.conductor_id = ?
          ORDER BY t.trip_date DESC, t.scheduled_departure ASC
        `).all(user.linkedEntityId, user.linkedEntityId)
      : db.prepare(`
          SELECT t.*, v.registration_number, r.route_number, r.route_name, d.full_name as driver_name
          FROM trips t
          JOIN vehicles v ON v.vehicle_id = t.vehicle_id
          JOIN routes r ON r.route_id = t.route_id
          JOIN drivers d ON d.driver_id = t.driver_id
          ORDER BY t.trip_date DESC, t.scheduled_departure ASC
        `).all();
  res.json(rows);
});

apiRouter.post('/trips', requireAuth, requirePermission('trips', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.trip_date || !b.vehicle_id || !b.route_id || !b.driver_id || !b.scheduled_departure || !b.scheduled_arrival) {
    res.status(400).json({ error: 'Trip date, vehicle, route, driver, departure, and arrival times are required.' });
    return;
  }
  const tid = makeId('TRP');
  db.prepare(`
    INSERT INTO trips (
      trip_id, trip_date, vehicle_id, route_id, driver_id, conductor_id,
      scheduled_departure, scheduled_arrival, passenger_count, status, remarks, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    tid,
    b.trip_date,
    b.vehicle_id,
    b.route_id,
    b.driver_id,
    b.conductor_id || null,
    b.scheduled_departure,
    b.scheduled_arrival,
    Number(b.passenger_count || 0),
    b.status || 'Scheduled',
    b.remarks || ''
  );
  res.status(201).json({ trip_id: tid });
});

apiRouter.patch('/trips/:id', requireAuth, requirePermission('trips', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const tid = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM trips WHERE trip_id = ?`).get(tid) as any;
  if (!existing) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  const newStatus = b.status ?? existing.status;
  db.prepare(`
    UPDATE trips SET status = ?, actual_departure = ?, actual_arrival = ?, passenger_count = ?, delay_reason = ?, remarks = ?
    WHERE trip_id = ?
  `).run(
    newStatus,
    b.actual_departure ?? (newStatus === 'Started' && !existing.actual_departure ? new Date().toTimeString().slice(0, 5) : existing.actual_departure),
    b.actual_arrival ?? (newStatus === 'Completed' && !existing.actual_arrival ? new Date().toTimeString().slice(0, 5) : existing.actual_arrival),
    Number(b.passenger_count ?? existing.passenger_count),
    b.delay_reason ?? existing.delay_reason,
    b.remarks ?? existing.remarks,
    tid
  );
  if (newStatus === 'In Progress' || newStatus === 'Started') {
    db.prepare(`UPDATE vehicles SET status = 'On Route' WHERE vehicle_id = ?`).run(existing.vehicle_id);
  } else if (newStatus === 'Completed') {
    db.prepare(`UPDATE vehicles SET status = 'Active' WHERE vehicle_id = ? AND status = 'On Route'`).run(existing.vehicle_id);
  } else if (newStatus === 'Breakdown') {
    db.prepare(`UPDATE vehicles SET status = 'Under Maintenance' WHERE vehicle_id = ?`).run(existing.vehicle_id);
    createNotification('Breakdown', 'Trip Breakdown Alert', `Trip ${tid} (${existing.vehicle_id}) reported a breakdown.`, 'Critical', 'TRANSPORT_MANAGER', 'trip', tid);
  }
  res.json({ ok: true });
});

// ==========================================
// 16. INCIDENTS & EMERGENCY MANAGEMENT
// ==========================================
apiRouter.get('/incidents', requireAuth, requirePermission('incidents', 'view'), (_req, res) => {
  const rows = db.prepare(`
    SELECT i.*, v.registration_number, r.route_number, d.full_name as driver_name
    FROM incidents i
    LEFT JOIN vehicles v ON v.vehicle_id = i.vehicle_id
    LEFT JOIN routes r ON r.route_id = i.route_id
    LEFT JOIN drivers d ON d.driver_id = i.driver_id
    ORDER BY i.incident_datetime DESC
  `).all();
  res.json(rows);
});

apiRouter.post('/incidents', requireAuth, requirePermission('incidents', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.category || !b.location || !b.severity || !b.description) {
    res.status(400).json({ error: 'Category, location, severity, and description are required.' });
    return;
  }
  const incId = makeId('INC');
  db.prepare(`
    INSERT INTO incidents (
      incident_id, category, incident_datetime, vehicle_id, driver_id, route_id, location,
      reported_by, severity, description, supporting_file_name, action_taken, investigation_status, escalated_to, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Reported', ?, 0)
  `).run(
    incId,
    b.category,
    b.incident_datetime || new Date().toISOString().slice(0, 16).replace('T', ' '),
    b.vehicle_id || null,
    b.driver_id || null,
    b.route_id || null,
    b.location,
    req.user!.fullName,
    b.severity,
    b.description,
    b.supporting_file_name || '',
    b.action_taken || '',
    b.severity === 'Critical' || b.severity === 'High' ? 'Transport Manager & University Safety' : ''
  );
  createNotification('Incident', `${b.severity} Incident: ${b.category}`, `${b.location} — reported by ${req.user!.fullName}`, b.severity === 'Critical' || b.severity === 'High' ? 'Critical' : 'Warning', 'TRANSPORT_MANAGER', 'incident', incId);
  res.status(201).json({ incident_id: incId });
});

apiRouter.patch('/incidents/:id', requireAuth, requirePermission('incidents', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const existing = db.prepare(`SELECT * FROM incidents WHERE incident_id = ?`).get(req.params.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Incident not found.' });
    return;
  }
  const status = b.investigation_status ?? existing.investigation_status;
  db.prepare(`
    UPDATE incidents SET action_taken = ?, investigation_status = ?, escalated_to = ?, resolution_notes = ?, closure_date = ?
    WHERE incident_id = ?
  `).run(
    b.action_taken ?? existing.action_taken,
    status,
    b.escalated_to ?? existing.escalated_to,
    b.resolution_notes ?? existing.resolution_notes,
    status === 'Closed' ? new Date().toISOString().slice(0, 10) : existing.closure_date,
    req.params.id
  );
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPDATE', 'incident', String(req.params.id), `Incident status=${status}`);
  res.json({ ok: true });
});

// ==========================================
// 17. COMPLAINTS & REQUESTS
// ==========================================
apiRouter.get('/complaints', requireAuth, requirePermission('complaints', 'view'), (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === UserRole.STUDENT || user.role === UserRole.FACULTY || user.role === UserRole.DRIVER || user.role === UserRole.CONDUCTOR) {
    const pid = user.linkedEntityId || user.id;
    res.json(db.prepare(`SELECT * FROM complaints WHERE submitted_by_id = ? ORDER BY submission_date DESC`).all(pid));
    return;
  }
  res.json(db.prepare(`SELECT * FROM complaints ORDER BY submission_date DESC`).all());
});

apiRouter.post('/complaints', requireAuth, requirePermission('complaints', 'create'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  if (!b.category || !b.description) {
    res.status(400).json({ error: 'Complaint category and description are required.' });
    return;
  }
  const cid = makeId('CMP');
  db.prepare(`
    INSERT INTO complaints (
      complaint_id, category, submitted_by_id, submitted_by_name, submitted_by_role,
      submission_date, priority, status, description, is_demo
    ) VALUES (?, ?, ?, ?, ?, date('now'), ?, 'Submitted', ?, 0)
  `).run(cid, b.category, req.user!.linkedEntityId || req.user!.id, req.user!.fullName, req.user!.role, b.priority || 'Medium', b.description);
  createNotification('Complaint', `New ${b.category}`, `Submitted by ${req.user!.fullName}`, 'Info', 'TRANSPORT_MANAGER', 'complaint', cid);
  res.status(201).json({ complaint_id: cid });
});

apiRouter.patch('/complaints/:id', requireAuth, requirePermission('complaints', 'edit'), (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const existing = db.prepare(`SELECT * FROM complaints WHERE complaint_id = ?`).get(req.params.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  db.prepare(`UPDATE complaints SET assigned_staff = ?, status = ?, response = ?, resolution = ?, feedback = ? WHERE complaint_id = ?`).run(
    b.assigned_staff ?? existing.assigned_staff,
    b.status ?? existing.status,
    b.response ?? existing.response,
    b.resolution ?? existing.resolution,
    b.feedback ?? existing.feedback,
    req.params.id
  );
  res.json({ ok: true });
});

// ==========================================
// 18. REPORTS & ANALYTICS
// ==========================================
apiRouter.get('/reports/:type', requireAuth, requirePermission('reports', 'view'), (req, res) => {
  const type = String(req.params.type);
  const queries: Record<string, string> = {
    vehicle_master: `SELECT vehicle_id, registration_number, vehicle_name, manufacturer, model, vehicle_type, fuel_type, seating_capacity, current_odometer, status FROM vehicles WHERE archived = 0`,
    vehicle_availability: `SELECT vehicle_id, registration_number, vehicle_name, status, seating_capacity FROM vehicles WHERE archived = 0`,
    route_master: `SELECT route_id, route_number, route_name, starting_point, destination, total_distance_km, estimated_duration_min, campus, status FROM routes`,
    driver_details: `SELECT driver_id, full_name, mobile, employment_type, licence_number, licence_expiry, availability_status FROM drivers`,
    student_allocation: `SELECT allocation_id, student_id, student_name, department, semester, route_id, vehicle_id, seat_number, allocation_type, status FROM student_allocations`,
    faculty_allocation: `SELECT allocation_id, faculty_id, faculty_name, department, designation, route_id, vehicle_id, seat_number, status FROM faculty_allocations`,
    route_occupancy: `SELECT r.route_number, r.route_name, COALESCE(v.seating_capacity,0) as capacity, (SELECT COUNT(*) FROM student_allocations sa WHERE sa.route_id=r.route_id AND sa.status='Active') as students, (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.route_id=r.route_id AND fa.status='Active') as faculty FROM routes r LEFT JOIN vehicle_assignments va ON va.route_id=r.route_id AND va.status='Active' LEFT JOIN vehicles v ON v.vehicle_id=va.vehicle_id`,
    seat_availability: `SELECT v.vehicle_id, v.registration_number, v.seating_capacity, ((SELECT COUNT(*) FROM student_allocations sa WHERE sa.vehicle_id=v.vehicle_id AND sa.status='Active') + (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.vehicle_id=v.vehicle_id AND fa.status='Active')) as occupied FROM vehicles v WHERE v.archived=0`,
    passenger_attendance: `SELECT record_id, date, route_id, vehicle_id, person_id, person_name, boarding_status, boarding_time, dropoff_status, dropoff_time, method FROM transport_attendance ORDER BY date DESC`,
    trip_history: `SELECT trip_id, trip_date, route_id, vehicle_id, driver_id, scheduled_departure, actual_departure, scheduled_arrival, actual_arrival, passenger_count, status FROM trips ORDER BY trip_date DESC`,
    fuel_consumption: `SELECT fuel_id, fuel_date, vehicle_id, fuel_type, quantity_litres, price_per_litre, total_cost, mileage_kmpl, approval_status, anomaly_flag FROM fuel_records ORDER BY fuel_date DESC`,
    mileage: `SELECT f.vehicle_id, v.registration_number, ROUND(AVG(NULLIF(f.mileage_kmpl,0)),2) as avg_mileage_kmpl, ROUND(SUM(f.quantity_litres),1) as total_litres, ROUND(SUM(f.total_cost),2) as total_spend FROM fuel_records f JOIN vehicles v ON v.vehicle_id=f.vehicle_id GROUP BY f.vehicle_id`,
    fuel_expenditure: `SELECT strftime('%Y-%m', fuel_date) as month, ROUND(SUM(quantity_litres),1) as litres, ROUND(SUM(total_cost),2) as total_cost FROM fuel_records GROUP BY month`,
    maintenance: `SELECT request_id, vehicle_id, request_type, service_category, priority, start_date, expected_completion, estimated_cost, actual_cost, approval_status FROM maintenance_requests ORDER BY start_date DESC`,
    vehicle_documents: `SELECT doc_id, vehicle_id, doc_type, doc_number, issue_date, expiry_date, verification_status FROM vehicle_documents ORDER BY expiry_date ASC`,
    document_expiry: `SELECT vd.doc_id, v.registration_number, vd.doc_type, vd.expiry_date, vd.verification_status FROM vehicle_documents vd JOIN vehicles v ON v.vehicle_id=vd.vehicle_id WHERE date(vd.expiry_date) <= date('now', '+60 days') ORDER BY vd.expiry_date ASC`,
    fee_collection: `SELECT payment_id, fee_id, person_id, amount, payment_date, payment_method, transaction_ref, receipt_number, verified FROM transport_payments ORDER BY payment_date DESC`,
    outstanding_fees: `SELECT fee_id, person_type, person_id, person_name, net_amount, paid_amount, (net_amount - paid_amount) as balance_due, due_date, status FROM transport_fee_records WHERE status IN ('Unpaid','Partial','Overdue')`,
    refunds: `SELECT refund_id, fee_id, person_id, amount, reason, status, processed_date, processed_by FROM transport_refunds`,
    incidents: `SELECT incident_id, category, incident_datetime, vehicle_id, route_id, severity, location, investigation_status FROM incidents ORDER BY incident_datetime DESC`,
    complaints: `SELECT complaint_id, category, submitted_by_name, submission_date, priority, status, assigned_staff FROM complaints ORDER BY submission_date DESC`,
    gps_activity: `SELECT gps_id, vehicle_id, provider_name, latitude, longitude, speed_kmh, recorded_at FROM gps_records ORDER BY recorded_at DESC`,
  };

  const sql = queries[type];
  if (!sql) {
    res.status(404).json({ error: `Unknown report type: ${type}` });
    return;
  }
  const rows = db.prepare(sql).all();
  res.json({ reportType: type, generatedAt: new Date().toISOString(), rows });
});

// ==========================================
// 19. SETTINGS, BULK IMPORT & AUDIT LOGS
// ==========================================
apiRouter.get('/settings', requireAuth, requirePermission('settings', 'view'), (_req, res) => {
  const rows = db.prepare(`SELECT * FROM transport_settings`).all() as any[];
  const settings: Record<string, any> = {};
  for (const r of rows) {
    try {
      settings[r.key] = JSON.parse(r.value);
    } catch {
      settings[r.key] = r.value;
    }
  }
  const auditLogs = db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60`).all();
  const archivedVehicles = db.prepare(`SELECT vehicle_id, registration_number, vehicle_name, status FROM vehicles WHERE archived = 1`).all();
  res.json({
    settings,
    permissionsMatrix: PERMISSION_MATRIX,
    auditLogs,
    archivedVehicles,
    integration: getErpIntegrationStatus(),
  });
});

apiRouter.put('/settings', requireAuth, requirePermission('settings', 'edit'), (req: AuthedRequest, res) => {
  const updates = req.body ?? {};
  const stmt = db.prepare(`INSERT INTO transport_settings (key, value, updated_at, updated_by) VALUES (?, ?, datetime('now'), ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now'), updated_by = excluded.updated_by`);
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(updates)) {
      stmt.run(k, typeof v === 'string' ? v : JSON.stringify(v), req.user!.fullName);
    }
  });
  tx();
  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'UPDATE', 'settings', 'transport_settings', `Updated keys: ${Object.keys(updates).join(', ')}`);
  res.json({ ok: true });
});

apiRouter.post('/bulk/import', requireAuth, requirePermission('settings', 'edit'), (req: AuthedRequest, res) => {
  const { entityType, rows } = req.body ?? {};
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Non-empty rows array is required.' });
    return;
  }
  let imported = 0;
  const errors: string[] = [];

  if (entityType === 'vehicles') {
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO vehicles (
        vehicle_id, registration_number, vehicle_name, manufacturer, model, vehicle_type,
        ownership_type, manufacturing_year, purchase_date, purchase_cost, seating_capacity,
        standing_capacity, fuel_type, engine_number, chassis_number, current_odometer, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, 'University Owned', 2024, date('now'), 0, ?, 0, ?, 'BULK', 'BULK', 0, 'Available', 0)
    `);
    for (const r of rows) {
      if (!r.registration_number || !r.vehicle_name) {
        errors.push(`Skipped row missing registration_number or vehicle_name`);
        continue;
      }
      const resRun = stmt.run(makeId('VEH'), String(r.registration_number).toUpperCase(), r.vehicle_name, r.manufacturer || 'Standard', r.model || 'Coach', r.vehicle_type || 'Standard Bus (40-Seater)', Number(r.seating_capacity || 40), r.fuel_type || 'Diesel');
      if (resRun.changes > 0) imported++;
    }
  } else if (entityType === 'students') {
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO student_allocations (
        allocation_id, student_id, student_name, course, department, semester, batch, contact,
        guardian_contact, student_status, route_id, vehicle_id, pickup_stop_id, drop_stop_id,
        seat_number, allocation_type, start_date, end_date, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, '2026', '', '', 'Active', ?, ?, '', '', ?, 'Regular', date('now'), '2027-05-31', 'Active', 0)
    `);
    for (const r of rows) {
      if (!r.student_id || !r.student_name || !r.route_id || !r.vehicle_id) {
        errors.push(`Skipped row missing student_id/student_name/route_id/vehicle_id`);
        continue;
      }
      const resRun = stmt.run(makeId('SAL'), r.student_id, r.student_name, r.course || 'B.Tech', r.department || 'General', r.semester || '1st Sem', r.route_id, r.vehicle_id, r.seat_number || 'BULK');
      if (resRun.changes > 0) imported++;
    }
  } else {
    res.status(400).json({ error: 'Supported bulk import types: vehicles, students.' });
    return;
  }

  writeAuditLog(req.user!.id, req.user!.fullName, req.user!.role, 'BULK_IMPORT', entityType, 'batch', `Imported ${imported} records`);
  res.json({ imported, errors });
});

// ==========================================
// 20. GEMINI AI OPERATIONS ASSISTANT
// ==========================================
apiRouter.post('/ai/assistant', requireAuth, requirePermission('ai_assistant', 'view'), async (req: AuthedRequest, res: Response) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (!query) {
    res.status(400).json({ error: 'Please enter a question for the Transport AI Assistant.' });
    return;
  }
  try {
    const result = await runTransportAiAssistant(req.user!, query);
    res.json(result);
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res.status(status).json({ error: err?.message || 'Failed to run Gemini AI analysis.' });
  }
});
