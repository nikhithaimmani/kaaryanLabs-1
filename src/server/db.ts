import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'transport_erp.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      avatar_url TEXT,
      linked_entity_id TEXT,
      department TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      vehicle_id TEXT PRIMARY KEY,
      registration_number TEXT UNIQUE NOT NULL,
      vehicle_name TEXT NOT NULL,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      vehicle_type TEXT NOT NULL,
      ownership_type TEXT NOT NULL,
      manufacturing_year INTEGER NOT NULL,
      purchase_date TEXT NOT NULL,
      purchase_cost REAL NOT NULL DEFAULT 0,
      seating_capacity INTEGER NOT NULL,
      standing_capacity INTEGER NOT NULL DEFAULT 0,
      fuel_type TEXT NOT NULL,
      engine_number TEXT NOT NULL,
      chassis_number TEXT NOT NULL,
      current_odometer REAL NOT NULL DEFAULT 0,
      photo_url TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Available',
      archived INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_documents (
      doc_id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      doc_number TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_data_url TEXT,
      verification_status TEXT NOT NULL DEFAULT 'Pending',
      reminder_days INTEGER NOT NULL DEFAULT 30,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS routes (
      route_id TEXT PRIMARY KEY,
      route_name TEXT NOT NULL,
      route_number TEXT UNIQUE NOT NULL,
      starting_point TEXT NOT NULL,
      destination TEXT NOT NULL,
      total_distance_km REAL NOT NULL,
      estimated_duration_min INTEGER NOT NULL,
      operating_days TEXT NOT NULL,
      campus TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      description TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS route_stops (
      stop_id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES routes(route_id) ON DELETE CASCADE,
      stop_name TEXT NOT NULL,
      address TEXT NOT NULL,
      landmark TEXT DEFAULT '',
      latitude REAL,
      longitude REAL,
      stop_sequence INTEGER NOT NULL,
      pickup_time TEXT NOT NULL,
      dropoff_time TEXT NOT NULL,
      distance_from_prev_km REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS route_schedules (
      schedule_id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES routes(route_id) ON DELETE CASCADE,
      trip_type TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      effective_to TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      suspended_reason TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS drivers (
      driver_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      mobile TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      emergency_contact TEXT NOT NULL,
      joining_date TEXT NOT NULL,
      employment_type TEXT NOT NULL,
      licence_number TEXT UNIQUE NOT NULL,
      licence_category TEXT NOT NULL,
      licence_expiry TEXT NOT NULL,
      licence_doc_name TEXT DEFAULT '',
      licence_verified TEXT NOT NULL DEFAULT 'Verified',
      medical_clearance_date TEXT NOT NULL,
      training_record TEXT DEFAULT '',
      assigned_vehicle_id TEXT,
      assigned_route_id TEXT,
      availability_status TEXT NOT NULL DEFAULT 'Available',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_staff (
      staff_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      role_type TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL,
      joining_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      assigned_route_id TEXT,
      assigned_vehicle_id TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS vehicle_assignments (
      assignment_id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id) ON DELETE CASCADE,
      route_id TEXT NOT NULL REFERENCES routes(route_id) ON DELETE CASCADE,
      driver_id TEXT REFERENCES drivers(driver_id),
      conductor_id TEXT REFERENCES transport_staff(staff_id),
      start_date TEXT NOT NULL,
      end_date TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS driver_attendance (
      attendance_id TEXT PRIMARY KEY,
      driver_id TEXT,
      staff_id TEXT,
      person_name TEXT NOT NULL,
      date TEXT NOT NULL,
      shift TEXT NOT NULL,
      status TEXT NOT NULL,
      substitute_driver_id TEXT,
      overtime_hours REAL NOT NULL DEFAULT 0,
      remarks TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS erp_students_ref (
      student_id TEXT PRIMARY KEY,
      student_name TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      course TEXT NOT NULL,
      department TEXT NOT NULL,
      semester TEXT NOT NULL,
      batch TEXT NOT NULL,
      contact TEXT NOT NULL,
      guardian_contact TEXT NOT NULL,
      student_status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS erp_faculty_ref (
      faculty_id TEXT PRIMARY KEY,
      faculty_name TEXT NOT NULL,
      department TEXT NOT NULL,
      designation TEXT NOT NULL,
      contact TEXT NOT NULL,
      email TEXT NOT NULL,
      faculty_status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS transport_applications (
      application_id TEXT PRIMARY KEY,
      applicant_type TEXT NOT NULL,
      erp_person_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      department TEXT NOT NULL,
      contact TEXT NOT NULL,
      application_date TEXT NOT NULL,
      preferred_route_id TEXT REFERENCES routes(route_id),
      preferred_pickup_stop_id TEXT,
      preferred_drop_stop_id TEXT,
      requested_start_date TEXT NOT NULL,
      requested_end_date TEXT NOT NULL,
      fee_amount REAL NOT NULL DEFAULT 0,
      supporting_doc_name TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Submitted',
      reviewed_by TEXT,
      review_notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS student_allocations (
      allocation_id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      course TEXT NOT NULL,
      department TEXT NOT NULL,
      semester TEXT NOT NULL,
      batch TEXT NOT NULL,
      contact TEXT NOT NULL,
      guardian_contact TEXT NOT NULL,
      student_status TEXT NOT NULL DEFAULT 'Active',
      route_id TEXT NOT NULL REFERENCES routes(route_id),
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      pickup_stop_id TEXT NOT NULL,
      drop_stop_id TEXT NOT NULL,
      seat_number TEXT NOT NULL,
      allocation_type TEXT NOT NULL DEFAULT 'Regular',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS faculty_allocations (
      allocation_id TEXT PRIMARY KEY,
      faculty_id TEXT NOT NULL,
      faculty_name TEXT NOT NULL,
      department TEXT NOT NULL,
      designation TEXT NOT NULL,
      contact TEXT NOT NULL,
      route_id TEXT NOT NULL REFERENCES routes(route_id),
      pickup_stop_id TEXT NOT NULL,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      seat_number TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS trips (
      trip_id TEXT PRIMARY KEY,
      trip_date TEXT NOT NULL,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      route_id TEXT NOT NULL REFERENCES routes(route_id),
      driver_id TEXT NOT NULL REFERENCES drivers(driver_id),
      conductor_id TEXT,
      schedule_id TEXT,
      scheduled_departure TEXT NOT NULL,
      actual_departure TEXT DEFAULT '',
      scheduled_arrival TEXT NOT NULL,
      actual_arrival TEXT DEFAULT '',
      passenger_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Scheduled',
      delay_reason TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS trip_passengers (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
      person_id TEXT NOT NULL,
      person_type TEXT NOT NULL,
      stop_id TEXT,
      boarded INTEGER NOT NULL DEFAULT 0,
      dropped_off INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transport_attendance (
      record_id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      trip_id TEXT,
      route_id TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      person_type TEXT NOT NULL,
      person_id TEXT NOT NULL,
      person_name TEXT NOT NULL,
      boarding_status TEXT NOT NULL DEFAULT 'Not Recorded',
      boarding_time TEXT DEFAULT '',
      dropoff_status TEXT NOT NULL DEFAULT 'Not Dropped',
      dropoff_time TEXT DEFAULT '',
      method TEXT NOT NULL DEFAULT 'Manual',
      correction_status TEXT NOT NULL DEFAULT 'None',
      correction_note TEXT DEFAULT '',
      recorded_by TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS fuel_records (
      fuel_id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      fuel_station TEXT NOT NULL,
      fuel_type TEXT NOT NULL,
      quantity_litres REAL NOT NULL,
      price_per_litre REAL NOT NULL,
      total_cost REAL NOT NULL,
      fuel_date TEXT NOT NULL,
      odometer_reading REAL NOT NULL,
      previous_odometer REAL NOT NULL DEFAULT 0,
      mileage_kmpl REAL NOT NULL DEFAULT 0,
      receipt_name TEXT DEFAULT '',
      receipt_data_url TEXT,
      entered_by TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'Pending',
      anomaly_flag TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS maintenance_requests (
      request_id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      request_type TEXT NOT NULL,
      service_category TEXT NOT NULL,
      reported_fault TEXT NOT NULL,
      description TEXT DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Medium',
      reported_by TEXT NOT NULL,
      workshop_name TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      expected_completion TEXT NOT NULL,
      actual_completion TEXT DEFAULT '',
      estimated_cost REAL NOT NULL DEFAULT 0,
      actual_cost REAL NOT NULL DEFAULT 0,
      bill_name TEXT DEFAULT '',
      bill_data_url TEXT,
      remarks TEXT DEFAULT '',
      approval_status TEXT NOT NULL DEFAULT 'Pending',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS maintenance_records (
      record_id TEXT PRIMARY KEY,
      request_id TEXT,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      service_type TEXT NOT NULL,
      service_date TEXT NOT NULL,
      odometer_at_service REAL NOT NULL,
      next_service_date TEXT NOT NULL,
      next_service_odometer REAL NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      vendor TEXT NOT NULL,
      notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transport_fee_records (
      fee_id TEXT PRIMARY KEY,
      person_type TEXT NOT NULL,
      person_id TEXT NOT NULL,
      person_name TEXT NOT NULL,
      route_id TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      semester TEXT NOT NULL,
      fee_basis TEXT NOT NULL,
      base_amount REAL NOT NULL,
      concession_amount REAL NOT NULL DEFAULT 0,
      exemption_reason TEXT DEFAULT '',
      net_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Unpaid',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transport_payments (
      payment_id TEXT PRIMARY KEY,
      fee_id TEXT NOT NULL REFERENCES transport_fee_records(fee_id) ON DELETE CASCADE,
      person_id TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      transaction_ref TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      verified_by TEXT DEFAULT '',
      receipt_number TEXT UNIQUE NOT NULL,
      notes TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transport_refunds (
      refund_id TEXT PRIMARY KEY,
      fee_id TEXT NOT NULL REFERENCES transport_fee_records(fee_id),
      payment_id TEXT NOT NULL,
      person_id TEXT NOT NULL,
      amount REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Requested',
      processed_date TEXT DEFAULT '',
      processed_by TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS incidents (
      incident_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      incident_datetime TEXT NOT NULL,
      vehicle_id TEXT,
      driver_id TEXT,
      route_id TEXT,
      location TEXT NOT NULL,
      reported_by TEXT NOT NULL,
      severity TEXT NOT NULL,
      description TEXT NOT NULL,
      supporting_file_name TEXT DEFAULT '',
      action_taken TEXT DEFAULT '',
      investigation_status TEXT NOT NULL DEFAULT 'Reported',
      escalated_to TEXT DEFAULT '',
      resolution_notes TEXT DEFAULT '',
      closure_date TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS complaints (
      complaint_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      submitted_by_id TEXT NOT NULL,
      submitted_by_name TEXT NOT NULL,
      submitted_by_role TEXT NOT NULL,
      submission_date TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Medium',
      assigned_staff TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Submitted',
      description TEXT NOT NULL,
      response TEXT DEFAULT '',
      resolution TEXT DEFAULT '',
      feedback TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS notifications (
      notification_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Info',
      target_role TEXT DEFAULT 'ALL',
      target_user_id TEXT DEFAULT '',
      entity_type TEXT DEFAULT '',
      entity_id TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gps_records (
      gps_id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(vehicle_id),
      trip_id TEXT,
      provider_name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      speed_kmh REAL NOT NULL DEFAULT 0,
      heading REAL NOT NULL DEFAULT 0,
      next_stop_name TEXT DEFAULT '',
      distance_to_next_km REAL,
      eta_minutes INTEGER,
      deviation_alert INTEGER NOT NULL DEFAULT 0,
      speed_alert INTEGER NOT NULL DEFAULT 0,
      unexpected_stop_alert INTEGER NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS approval_records (
      approval_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      approver_role TEXT NOT NULL,
      decision TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      decided_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      log_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by TEXT NOT NULL DEFAULT 'System'
    );

    CREATE INDEX IF NOT EXISTS idx_veh_docs_vehicle ON vehicle_documents(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_stops_route ON route_stops(route_id, stop_sequence);
    CREATE INDEX IF NOT EXISTS idx_stud_alloc_route ON student_allocations(route_id, status);
    CREATE INDEX IF NOT EXISTS idx_stud_alloc_vehicle ON student_allocations(vehicle_id, status);
    CREATE INDEX IF NOT EXISTS idx_attendance_date ON transport_attendance(date, route_id, vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_trips_date ON trips(trip_date, route_id, vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_fuel_vehicle ON fuel_records(vehicle_id, fuel_date);
    CREATE INDEX IF NOT EXISTS idx_fee_person ON transport_fee_records(person_id, status);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);
}

export function writeAuditLog(
  userId: string,
  userName: string,
  userRole: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string
) {
  const id = `AUD-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  db.prepare(
    `INSERT INTO audit_logs (log_id, user_id, user_name, user_role, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, userName, userRole, action, entityType, entityId, details);
}

export function createNotification(
  category: string,
  title: string,
  message: string,
  severity: 'Info' | 'Warning' | 'Critical',
  targetRole = 'ALL',
  entityType = '',
  entityId = ''
) {
  const id = `NTF-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  db.prepare(
    `INSERT INTO notifications (notification_id, category, title, message, severity, target_role, entity_type, entity_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, category, title, message, severity, targetRole, entityType, entityId);
}
