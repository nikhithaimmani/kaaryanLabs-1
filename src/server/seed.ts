import { db } from './db.ts';
import { hashPassword } from './rbac.ts';
import { UserRole } from '../shared/types.ts';

export function seedDemoDatabaseIfEmpty() {
  const existingUsers = db.prepare(`SELECT COUNT(*) as c FROM users`).get() as { c: number };
  if (existingUsers.c > 0) return;

  const insertUser = db.prepare(
    `INSERT INTO users (id, username, password_hash, full_name, email, role, avatar_url, linked_entity_id, department, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Demo credentials for all 8 ERP roles (default password for demo evaluation: erp-demo-2026)
  const demoPassHash = hashPassword('erp-demo-2026');
  const demoUsers: Array<[string, string, string, string, UserRole, string, string | null, string]> = [
    ['USR-SA-01', 'superadmin', 'Dr. Eleanor Vance', 'e.vance@university.edu', UserRole.SUPER_ADMIN, '/src/assets/images/avatar_admin_portrait_1796648224252.jpg', null, 'University Executive Office'],
    ['USR-UA-01', 'univadmin', 'Prof. Arvind Kulkarni', 'a.kulkarni@university.edu', UserRole.UNIVERSITY_ADMIN, '/src/assets/images/avatar_admin_portrait_1796648224252.jpg', null, 'Registrar & Administration'],
    ['USR-TM-01', 'transportmgr', 'Meera Deshmukh', 'm.deshmukh@university.edu', UserRole.TRANSPORT_MANAGER, '/src/assets/images/avatar_admin_portrait_1796648224252.jpg', null, 'Campus Fleet Operations'],
    ['USR-TS-01', 'staff.ops', 'Rohan Sharma', 'r.sharma@university.edu', UserRole.TRANSPORT_STAFF, '', 'STF-101', 'Transport Dispatch Desk'],
    ['USR-DR-01', 'driver.01', 'Marcus Bennett', 'm.bennett@university.edu', UserRole.DRIVER, '/src/assets/images/avatar_driver_portrait_1796648224607.jpg', 'DRV-001', 'Fleet Operations'],
    ['USR-CN-01', 'conductor.01', 'Suresh Nair', 's.nair@university.edu', UserRole.CONDUCTOR, '', 'STF-102', 'Fleet Operations'],
    ['USR-FAC-01', 'faculty.29549659', 'Dr. Kavita Menon', 'k.menon@university.edu', UserRole.FACULTY, '', '29549659', 'Computer Science & Engineering'],
    ['USR-STU-01', 'student.01', 'Aarav Patel', 'a.patel24@university.edu', UserRole.STUDENT, '', 'STU-2024-0101', 'B.Tech Computer Science'],
  ];

  const tx = db.transaction(() => {
    for (const u of demoUsers) {
      insertUser.run(u[0], u[1], demoPassHash, u[2], u[3], u[4], u[5], u[6], u[7], 1);
    }

    // Settings
    const settingsPairs: Array<[string, string]> = [
      ['academic_year', '2026-2027'],
      ['current_semester', 'Odd Semester (Fall 2026)'],
      ['campuses', JSON.stringify(['Main Academic Campus', 'North Engineering Annex', 'Medical & Biotech Campus'])],
      ['vehicle_categories', JSON.stringify(['Coach Bus (50-Seater)', 'Standard Bus (40-Seater)', 'Electric Minibus (24-Seater)', 'Faculty Shuttle (18-Seater)'])],
      ['fuel_categories', JSON.stringify(['Diesel', 'Electric', 'CNG', 'Petrol'])],
      ['route_categories', JSON.stringify(['Urban Express', 'Suburban Feeder', 'Inter-Campus Loop', 'Faculty Express'])],
      ['stop_categories', JSON.stringify(['Major Junction', 'Residential Hub', 'Metro Feeder', 'Campus Gate'])],
      ['fee_rules', JSON.stringify({ baseSemesterFee: 14500, perKmMultiplier: 250, facultySubsidyPct: 40, lateFeePerDay: 50 })],
      ['approval_workflow', JSON.stringify({ autoApproveWaitlist: false, requireManagerApprovalForFuelOver: 12000, requireAdminForRefunds: true })],
      ['notification_rules', JSON.stringify({ docExpiryWarningDays: 30, licenseExpiryWarningDays: 30, maintenanceReminderDays: 14, abnormalFuelVariancePct: 22 })],
      ['backup_schedule', JSON.stringify({ enabled: true, frequency: 'Daily 02:00 UTC', retentionDays: 90, lastBackup: '2026-12-07T02:00:00Z' })],
      ['demo_mode_notice', 'true'],
    ];
    const insertSetting = db.prepare(`INSERT INTO transport_settings (key, value, updated_by) VALUES (?, ?, 'System Seed')`);
    for (const [k, v] of settingsPairs) insertSetting.run(k, v);

    // Vehicles (6 realistic fleet vehicles)
    const insertVeh = db.prepare(
      `INSERT INTO vehicles (
        vehicle_id, registration_number, vehicle_name, manufacturer, model, vehicle_type,
        ownership_type, manufacturing_year, purchase_date, purchase_cost, seating_capacity,
        standing_capacity, fuel_type, engine_number, chassis_number, current_odometer, photo_url,
        remarks, status, archived, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`
    );

    const vehiclesData: Array<any[]> = [
      ['VEH-001', 'KA-01-UE-4101', 'Campus Coach Alpha', 'Tata Motors', 'Starbus Ultra 52', 'Coach Bus (50-Seater)', 'University Owned', 2023, '2023-06-15', 4250000, 50, 10, 'Diesel', 'ENG-TM-88231', 'CHS-TM-99201', 48320, '/src/assets/images/university_shuttle_bus_1796648223456.jpg', 'Primary Northern Corridor Coach', 'On Route'],
      ['VEH-002', 'KA-01-UE-4102', 'Campus Coach Beta', 'Ashok Leyland', 'Lynx Strong 42', 'Standard Bus (40-Seater)', 'University Owned', 2022, '2022-08-10', 3680000, 40, 8, 'Diesel', 'ENG-AL-71204', 'CHS-AL-30411', 64110, '/src/assets/images/university_shuttle_bus_1796648223456.jpg', 'Eastern Metro Link Coach', 'Active'],
      ['VEH-003', 'KA-01-UE-4103', 'EV Campus Loop 01', 'Switch Mobility', 'EiV 12 Shuttle', 'Electric Minibus (24-Seater)', 'University Owned', 2025, '2025-01-20', 5400000, 24, 6, 'Electric', 'ENG-EV-10942', 'CHS-EV-55102', 19450, '/src/assets/images/university_electric_van_1796648224305.jpg', 'Zero-emission inter-campus shuttle', 'On Route'],
      ['VEH-004', 'KA-01-UE-4104', 'Southern Express 04', 'Eicher', 'Skyline Pro 3011', 'Standard Bus (40-Seater)', 'University Owned', 2021, '2021-07-04', 3350000, 40, 6, 'CNG', 'ENG-EC-65102', 'CHS-EC-88120', 89240, '/src/assets/images/university_shuttle_bus_1796648223456.jpg', 'Scheduled brake & suspension check', 'Under Maintenance'],
      ['VEH-005', 'KA-01-UE-4105', 'Faculty Shuttle Executive', 'Force Motors', 'Traveller Monobus 20', 'Faculty Shuttle (18-Seater)', 'Leased', 2024, '2024-03-12', 2650000, 18, 0, 'Diesel', 'ENG-FM-33194', 'CHS-FM-44291', 27800, '/src/assets/images/university_electric_van_1796648224305.jpg', 'Dedicated faculty & research staff shuttle', 'Assigned'],
      ['VEH-006', 'KA-01-UE-4106', 'Reserve Stand-by Coach', 'Tata Motors', 'LP 912 Starbus', 'Standard Bus (40-Seater)', 'University Owned', 2020, '2020-09-01', 3100000, 40, 8, 'Diesel', 'ENG-TM-44108', 'CHS-TM-11982', 102400, '/src/assets/images/university_shuttle_bus_1796648223456.jpg', 'Reserve unit for breakdown cover & special trips', 'Available'],
    ];
    for (const v of vehiclesData) insertVeh.run(...v);

    // Vehicle documents (including expiring & expired alerts)
    const insertDoc = db.prepare(
      `INSERT INTO vehicle_documents (doc_id, vehicle_id, doc_type, doc_number, issue_date, expiry_date, file_name, verification_status, reminder_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 30)`
    );
    const docsData: Array<any[]> = [
      ['DOC-001', 'VEH-001', 'Registration Certificate', 'RC-KA01-4101', '2023-06-15', '2038-06-14', 'RC_4101.pdf', 'Verified'],
      ['DOC-002', 'VEH-001', 'Insurance', 'INS-NIA-88412', '2025-12-20', '2026-12-21', 'Insurance_4101.pdf', 'Verified'], // Expiring soon!
      ['DOC-003', 'VEH-001', 'Fitness Certificate', 'FIT-KA01-7712', '2025-11-10', '2026-12-28', 'Fitness_4101.pdf', 'Verified'], // Expiring soon!
      ['DOC-004', 'VEH-002', 'Insurance', 'INS-NIA-88499', '2026-04-01', '2027-03-31', 'Insurance_4102.pdf', 'Verified'],
      ['DOC-005', 'VEH-002', 'PUC', 'PUC-KA01-2026-991', '2026-05-01', '2026-11-30', 'PUC_4102.pdf', 'Expired'], // Expired!
      ['DOC-006', 'VEH-003', 'Permit', 'PRM-KA01-EV01', '2025-01-20', '2030-01-19', 'Permit_4103.pdf', 'Verified'],
      ['DOC-007', 'VEH-004', 'Road Tax', 'TAX-KA01-4104', '2026-01-01', '2026-12-31', 'RoadTax_4104.pdf', 'Verified'],
      ['DOC-008', 'VEH-005', 'Insurance', 'INS-HDFC-4105', '2026-03-12', '2027-03-11', 'Insurance_4105.pdf', 'Verified'],
    ];
    for (const d of docsData) insertDoc.run(...d);

    // Routes
    const insertRoute = db.prepare(
      `INSERT INTO routes (route_id, route_name, route_number, starting_point, destination, total_distance_km, estimated_duration_min, operating_days, campus, status, description, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const routesData: Array<any[]> = [
      ['RTE-01', 'North Corridor Express', 'R-101', 'Yelahanka Central Plaza', 'Main Academic Campus Gate 1', 24.5, 55, 'Mon-Sat', 'Main Academic Campus', 'Active', 'High-capacity morning & evening corridor serving northern residential zones.'],
      ['RTE-02', 'East Tech Park Feeder', 'R-102', 'Whitefield Transit Hub', 'Main Academic Campus Gate 2', 28.0, 65, 'Mon-Fri', 'Main Academic Campus', 'Active', 'Metro & suburban feeder serving eastern residential sectors.'],
      ['RTE-03', 'Inter-Campus EV Shuttle', 'R-103', 'Main Academic Campus', 'Medical & Biotech Campus', 8.4, 20, 'Mon-Sat', 'Medical & Biotech Campus', 'Active', 'High-frequency zero-emission shuttle connecting main and medical campuses.'],
      ['RTE-04', 'South Ring Corridor', 'R-104', 'Jayanagar 4th Block', 'North Engineering Annex', 21.2, 50, 'Mon-Fri', 'North Engineering Annex', 'Active', 'Southern residential corridor serving engineering students.'],
      ['RTE-05', 'Faculty Express Loop', 'R-105', 'Indiranagar Metro Station', 'Main Academic Campus Faculty Block', 16.5, 38, 'Mon-Fri', 'Main Academic Campus', 'Active', 'Dedicated faculty & senior research staff express shuttle.'],
    ];
    for (const r of routesData) insertRoute.run(...r);

    // Stops
    const insertStop = db.prepare(
      `INSERT INTO route_stops (stop_id, route_id, stop_name, address, landmark, latitude, longitude, stop_sequence, pickup_time, dropoff_time, distance_from_prev_km, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
    );
    const stopsData: Array<any[]> = [
      ['STP-101', 'RTE-01', 'Yelahanka Central Plaza', 'BB Road Junction', 'Opposite Clock Tower', 13.1007, 77.5963, 1, '07:10', '17:55', 0],
      ['STP-102', 'RTE-01', 'Hebbal Ring Road', 'Outer Ring Rd Flyover Bay', 'Esteem Mall North', 13.0358, 77.5970, 2, '07:28', '17:38', 9.2],
      ['STP-103', 'RTE-01', 'Mekhri Circle Bay', 'Bellary Rd Bus Bay', 'Air Force Gate', 13.0117, 77.5835, 3, '07:42', '17:22', 6.4],
      ['STP-104', 'RTE-01', 'Main Campus Gate 1', 'University Central Bay', 'Admin Tower', 12.9716, 77.5946, 4, '08:05', '17:00', 8.9],

      ['STP-201', 'RTE-02', 'Whitefield Transit Hub', 'ITPL Main Rd', 'Metro Concourse Gate B', 12.9698, 77.7500, 1, '07:00', '18:05', 0],
      ['STP-202', 'RTE-02', 'Marathahalli Bridge', 'ORR Junction', 'Innovative Multiplex', 12.9591, 77.6974, 2, '07:22', '17:45', 8.5],
      ['STP-203', 'RTE-02', 'Domlur Flyover Bay', 'Old Airport Rd', 'Egipura Junction', 12.9609, 77.6387, 3, '07:45', '17:20', 9.8],
      ['STP-204', 'RTE-02', 'Main Campus Gate 2', 'University East Transit Bay', 'Central Library', 12.9716, 77.5946, 4, '08:05', '17:00', 9.7],

      ['STP-301', 'RTE-03', 'Main Campus Transit Hub', 'Central Quad', 'Clock Plaza', 12.9716, 77.5946, 1, '08:15', '16:50', 0],
      ['STP-302', 'RTE-03', 'Biotech Research Park', 'Sector 2 Gate', 'Genomics Building', 12.9820, 77.6110, 2, '08:25', '16:40', 4.1],
      ['STP-303', 'RTE-03', 'Medical Campus Hospital Bay', 'Hospital Block A', 'Emergency Plaza', 12.9912, 77.6285, 3, '08:35', '16:30', 4.3],

      ['STP-401', 'RTE-04', 'Jayanagar 4th Block', '11th Main Rd', 'BTM Complex', 12.9299, 77.5838, 1, '07:15', '17:50', 0],
      ['STP-402', 'RTE-04', 'Lalbagh West Gate', 'RV Road', 'Metro Station North', 12.9482, 77.5801, 2, '07:32', '17:32', 5.8],
      ['STP-403', 'RTE-04', 'North Engineering Annex', 'Annex Bus Bay', 'Mechanical Block', 13.0250, 77.5700, 3, '08:05', '17:00', 15.4],

      ['STP-501', 'RTE-05', 'Indiranagar Metro Station', '100 Feet Rd', 'CMH Rd Junction', 12.9784, 77.6408, 1, '07:40', '17:38', 0],
      ['STP-502', 'RTE-05', 'Ulsoor Lake Promenade', 'Kensington Rd', 'Halasuru Gate', 12.9817, 77.6203, 2, '07:52', '17:24', 4.8],
      ['STP-503', 'RTE-05', 'Faculty Block Atrium', 'Academic Tower C', 'Faculty Lounge Entrance', 12.9716, 77.5946, 3, '08:18', '17:00', 11.7],
    ];
    for (const s of stopsData) insertStop.run(...s);

    // Schedules
    const insertSched = db.prepare(
      `INSERT INTO route_schedules (schedule_id, route_id, trip_type, departure_time, arrival_time, effective_from, effective_to, status)
       VALUES (?, ?, ?, ?, ?, '2026-08-01', '2027-05-31', 'Active')`
    );
    const schedData: Array<any[]> = [
      ['SCH-01', 'RTE-01', 'Morning', '07:10', '08:05'],
      ['SCH-02', 'RTE-01', 'Evening', '17:00', '17:55'],
      ['SCH-03', 'RTE-02', 'Morning', '07:00', '08:05'],
      ['SCH-04', 'RTE-02', 'Evening', '17:00', '18:05'],
      ['SCH-05', 'RTE-03', 'Morning', '08:15', '08:35'],
      ['SCH-06', 'RTE-03', 'Afternoon', '13:15', '13:35'],
      ['SCH-07', 'RTE-04', 'Morning', '07:15', '08:05'],
      ['SCH-08', 'RTE-05', 'Morning', '07:40', '08:18'],
      ['SCH-09', 'RTE-05', 'Evening', '17:00', '17:38'],
    ];
    for (const sc of schedData) insertSched.run(...sc);

    // Drivers
    const insertDriver = db.prepare(
      `INSERT INTO drivers (
        driver_id, full_name, photo_url, mobile, email, address, emergency_contact,
        joining_date, employment_type, licence_number, licence_category, licence_expiry,
        licence_doc_name, licence_verified, medical_clearance_date, training_record,
        assigned_vehicle_id, assigned_route_id, availability_status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const driversData: Array<any[]> = [
      ['DRV-001', 'Marcus Bennett', '/src/assets/images/avatar_driver_portrait_1796648224607.jpg', '+91-98450-11201', 'm.bennett@university.edu', '14 Transit Quarters, Yelahanka', '+91-98450-99100', '2019-04-12', 'Permanent', 'KA01-2019-004812', 'Heavy Passenger Vehicle (HPV)', '2028-05-20', 'DL_Marcus.pdf', 'Verified', '2026-06-10', 'Defensive Driving & EV Safety 2025', 'VEH-001', 'RTE-01', 'On Duty'],
      ['DRV-002', 'Raghavendra Rao', '/src/assets/images/avatar_driver_portrait_1796648224607.jpg', '+91-98450-11202', 'r.rao@university.edu', '22 Whitefield Colony', '+91-98450-99102', '2021-01-15', 'Permanent', 'KA03-2016-019284', 'Heavy Passenger Vehicle (HPV)', '2026-12-22', 'DL_Raghavendra.pdf', 'Verified', '2026-07-01', 'First Aid & Campus Protocol 2026', 'VEH-002', 'RTE-02', 'On Duty'],
      ['DRV-003', 'Vikramjit Singh', '', '+91-98450-11203', 'v.singh@university.edu', '88 Indiranagar 2nd Stage', '+91-98450-99103', '2024-02-01', 'Contract', 'KA05-2020-077123', 'Transport EV / LMV-TR', '2029-09-14', 'DL_Vikramjit.pdf', 'Verified', '2026-08-18', 'High-Voltage EV Bus Certification', 'VEH-003', 'RTE-03', 'On Duty'],
      ['DRV-004', 'Imran Khan', '', '+91-98450-11204', 'i.khan@university.edu', '45 Jayanagar East', '+91-98450-99104', '2020-11-09', 'Permanent', 'KA02-2018-044510', 'Heavy Passenger Vehicle (HPV)', '2027-08-30', 'DL_Imran.pdf', 'Verified', '2026-05-12', 'Mountain & Highway Safety', 'VEH-005', 'RTE-05', 'Available'],
      ['DRV-005', 'Prakash Hegde', '', '+91-98450-11205', 'p.hegde@university.edu', '9 Malleswaram West', '+91-98450-99105', '2022-06-20', 'Permanent', 'KA04-2017-033901', 'Heavy Passenger Vehicle (HPV)', '2027-03-19', 'DL_Prakash.pdf', 'Verified', '2026-04-25', 'Emergency Evacuation Drill 2026', null, null, 'Available'],
    ];
    for (const dr of driversData) insertDriver.run(...dr);

    // Transport staff
    const insertStaff = db.prepare(
      `INSERT INTO transport_staff (staff_id, full_name, role_type, mobile, email, joining_date, shift, assigned_route_id, assigned_vehicle_id, status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 1)`
    );
    insertStaff.run('STF-101', 'Rohan Sharma', 'Transport Supervisor', '+91-98450-22101', 'r.sharma@university.edu', '2021-03-01', 'Morning & Evening', null, null);
    insertStaff.run('STF-102', 'Suresh Nair', 'Conductor', '+91-98450-22102', 's.nair@university.edu', '2022-07-10', 'Morning (06:30-14:30)', 'RTE-01', 'VEH-001');
    insertStaff.run('STF-103', 'Mahesh Gowda', 'Conductor', '+91-98450-22103', 'm.gowda@university.edu', '2023-01-18', 'Morning (06:30-14:30)', 'RTE-02', 'VEH-002');
    insertStaff.run('STF-104', 'Lakshmi Devi', 'Bus Attendant', '+91-98450-22104', 'l.devi@university.edu', '2024-06-05', 'Full Day Split', 'RTE-03', 'VEH-003');

    // Vehicle assignments
    const insertAssign = db.prepare(
      `INSERT INTO vehicle_assignments (assignment_id, vehicle_id, route_id, driver_id, conductor_id, start_date, status, remarks)
       VALUES (?, ?, ?, ?, ?, '2026-08-01', 'Active', ?)`
    );
    insertAssign.run('ASN-01', 'VEH-001', 'RTE-01', 'DRV-001', 'STF-102', 'Primary North Corridor deployment');
    insertAssign.run('ASN-02', 'VEH-002', 'RTE-02', 'DRV-002', 'STF-103', 'East Tech Park Feeder deployment');
    insertAssign.run('ASN-03', 'VEH-003', 'RTE-03', 'DRV-003', 'STF-104', 'EV Campus Loop deployment');
    insertAssign.run('ASN-04', 'VEH-005', 'RTE-05', 'DRV-004', null, 'Faculty Express Loop deployment');

    // Driver attendance
    const insertDrvAtt = db.prepare(
      `INSERT INTO driver_attendance (attendance_id, driver_id, staff_id, person_name, date, shift, status, overtime_hours, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertDrvAtt.run('DAT-01', 'DRV-001', null, 'Marcus Bennett', '2026-12-07', 'Morning', 'Present', 0, 'Checked in 06:45');
    insertDrvAtt.run('DAT-02', 'DRV-002', null, 'Raghavendra Rao', '2026-12-07', 'Morning', 'Present', 1.5, 'Extended evening shuttle');
    insertDrvAtt.run('DAT-03', 'DRV-003', null, 'Vikramjit Singh', '2026-12-07', 'Morning', 'Present', 0, 'EV pre-trip charge verified');
    insertDrvAtt.run('DAT-04', 'DRV-004', null, 'Imran Khan', '2026-12-07', 'Morning', 'Present', 0, 'Faculty Express standby');
    insertDrvAtt.run('DAT-05', 'DRV-005', null, 'Prakash Hegde', '2026-12-07', 'Morning', 'Leave', 0, 'Approved medical leave');

    // ERP SIS Reference students
    const insertSis = db.prepare(
      `INSERT INTO erp_students_ref (student_id, student_name, course, department, semester, batch, contact, guardian_contact, student_status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', 1)`
    );
    insertSis.run('STU-2024-0101', 'Aarav Patel', 'B.Tech', 'Computer Science', '5th Sem', '2024-2028', '+91-99001-10101', '+91-99001-90101');
    insertSis.run('STU-2024-0102', 'Ananya Iyer', 'B.Tech', 'Electronics & Comm.', '5th Sem', '2024-2028', '+91-99001-10102', '+91-99001-90102');
    insertSis.run('STU-2025-0203', 'Siddharth Verma', 'MBA', 'School of Management', '3rd Sem', '2025-2027', '+91-99001-10203', '+91-99001-90203');
    insertSis.run('STU-2025-0204', 'Nandini Reddy', 'MBBS', 'Medical Sciences', '3rd Sem', '2025-2030', '+91-99001-10204', '+91-99001-90204');
    insertSis.run('STU-2026-0305', 'Kabir Malhotra', 'B.Sc', 'Biotechnology', '1st Sem', '2026-2029', '+91-99001-10305', '+91-99001-90305');
    insertSis.run('STU-2026-0306', 'Priya Krishnan', 'M.Tech', 'Data Science', '1st Sem', '2026-2028', '+91-99001-10306', '+91-99001-90306');

    // ERP FMS Reference faculty (including 29549659)
    const insertFms = db.prepare(
      `INSERT INTO erp_faculty_ref (faculty_id, faculty_name, department, designation, contact, email, faculty_status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 'Active', 1)`
    );
    insertFms.run('29549659', 'Dr. Kavita Menon', 'Computer Science & Engineering', 'Associate Professor', '+91-98801-29549', 'k.menon@university.edu');
    insertFms.run('FAC-1042', 'Prof. Rajeshwari Bhat', 'Electronics & Instrumentation', 'Professor & HOD', '+91-98801-10420', 'r.bhat@university.edu');
    insertFms.run('FAC-1088', 'Dr. Samuel George', 'Biotechnology', 'Assistant Professor', '+91-98801-10880', 's.george@university.edu');

    // Transport Applications
    const insertApp = db.prepare(
      `INSERT INTO transport_applications (
        application_id, applicant_type, erp_person_id, applicant_name, department, contact,
        application_date, preferred_route_id, preferred_pickup_stop_id, preferred_drop_stop_id,
        requested_start_date, requested_end_date, fee_amount, supporting_doc_name, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertApp.run('APP-2026-001', 'Student', 'STU-2026-0305', 'Kabir Malhotra', 'Biotechnology', '+91-99001-10305', '2026-12-04', 'RTE-03', 'STP-301', 'STP-303', '2026-12-10', '2027-05-31', 12000, 'ID_Card_Kabir.pdf', 'Submitted');
    insertApp.run('APP-2026-002', 'Student', 'STU-2026-0306', 'Priya Krishnan', 'Data Science', '+91-99001-10306', '2026-12-05', 'RTE-02', 'STP-202', 'STP-204', '2026-12-10', '2027-05-31', 15500, 'Admission_Letter_Priya.pdf', 'Under Review');
    insertApp.run('APP-2026-003', 'Faculty', 'FAC-1088', 'Dr. Samuel George', 'Biotechnology', '+91-98801-10880', '2026-12-06', 'RTE-05', 'STP-502', 'STP-503', '2026-12-15', '2027-05-31', 8700, 'Faculty_Joining_Note.pdf', 'Submitted');

    // Student Allocations
    const insertStuAlloc = db.prepare(
      `INSERT INTO student_allocations (
        allocation_id, student_id, student_name, course, department, semester, batch, contact,
        guardian_contact, student_status, route_id, vehicle_id, pickup_stop_id, drop_stop_id,
        seat_number, allocation_type, start_date, end_date, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?, '2026-08-01', '2027-05-31', 'Active', 1)`
    );
    insertStuAlloc.run('SAL-001', 'STU-2024-0101', 'Aarav Patel', 'B.Tech', 'Computer Science', '5th Sem', '2024-2028', '+91-99001-10101', '+91-99001-90101', 'RTE-01', 'VEH-001', 'STP-101', 'STP-104', 'A-04', 'Regular');
    insertStuAlloc.run('SAL-002', 'STU-2024-0102', 'Ananya Iyer', 'B.Tech', 'Electronics & Comm.', '5th Sem', '2024-2028', '+91-99001-10102', '+91-99001-90102', 'RTE-01', 'VEH-001', 'STP-102', 'STP-104', 'A-05', 'Regular');
    insertStuAlloc.run('SAL-003', 'STU-2025-0203', 'Siddharth Verma', 'MBA', 'School of Management', '3rd Sem', '2025-2027', '+91-99001-10203', '+91-99001-90203', 'RTE-02', 'VEH-002', 'STP-201', 'STP-204', 'B-11', 'Regular');
    insertStuAlloc.run('SAL-004', 'STU-2025-0204', 'Nandini Reddy', 'MBBS', 'Medical Sciences', '3rd Sem', '2025-2030', '+91-99001-10204', '+91-99001-90204', 'RTE-03', 'VEH-003', 'STP-301', 'STP-303', 'C-02', 'Regular');

    // Faculty Allocations (including faculty 29549659)
    const insertFacAlloc = db.prepare(
      `INSERT INTO faculty_allocations (
        allocation_id, faculty_id, faculty_name, department, designation, contact,
        route_id, pickup_stop_id, vehicle_id, seat_number, start_date, end_date, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-08-01', '2027-05-31', 'Active', 1)`
    );
    insertFacAlloc.run('FAL-001', '29549659', 'Dr. Kavita Menon', 'Computer Science & Engineering', 'Associate Professor', '+91-98801-29549', 'RTE-05', 'STP-501', 'VEH-005', 'F-01');
    insertFacAlloc.run('FAL-002', 'FAC-1042', 'Prof. Rajeshwari Bhat', 'Electronics & Instrumentation', 'Professor & HOD', '+91-98801-10420', 'RTE-05', 'STP-502', 'VEH-005', 'F-02');

    // Trips (Today + recent history)
    const insertTrip = db.prepare(
      `INSERT INTO trips (
        trip_id, trip_date, vehicle_id, route_id, driver_id, conductor_id, schedule_id,
        scheduled_departure, actual_departure, scheduled_arrival, actual_arrival, passenger_count,
        status, delay_reason, remarks, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertTrip.run('TRP-20261207-01', '2026-12-07', 'VEH-001', 'RTE-01', 'DRV-001', 'STF-102', 'SCH-01', '07:10', '07:12', '08:05', '08:04', 44, 'Completed', '', 'Morning pickup completed on schedule');
    insertTrip.run('TRP-20261207-02', '2026-12-07', 'VEH-002', 'RTE-02', 'DRV-002', 'STF-103', 'SCH-03', '07:00', '07:08', '08:05', '', 35, 'In Progress', 'Outer Ring Road signal congestion', 'Running 6 min behind schedule');
    insertTrip.run('TRP-20261207-03', '2026-12-07', 'VEH-003', 'RTE-03', 'DRV-003', 'STF-104', 'SCH-05', '08:15', '08:15', '08:35', '08:34', 21, 'Completed', '', 'Inter-campus EV loop nominal');
    insertTrip.run('TRP-20261207-04', '2026-12-07', 'VEH-005', 'RTE-05', 'DRV-004', null, 'SCH-08', '07:40', '07:40', '08:18', '08:16', 14, 'Completed', '', 'Faculty express arrived on time');
    insertTrip.run('TRP-20261207-05', '2026-12-07', 'VEH-001', 'RTE-01', 'DRV-001', 'STF-102', 'SCH-02', '17:00', '', '17:55', '', 0, 'Scheduled', '', 'Evening return trip');
    insertTrip.run('TRP-20261206-01', '2026-12-06', 'VEH-001', 'RTE-01', 'DRV-001', 'STF-102', 'SCH-01', '07:10', '07:10', '08:05', '08:03', 45, 'Completed', '', 'Nominal');

    // Transport Attendance (separate boarding and drop-off records!)
    const insertAtt = db.prepare(
      `INSERT INTO transport_attendance (
        record_id, date, trip_id, route_id, vehicle_id, person_type, person_id, person_name,
        boarding_status, boarding_time, dropoff_status, dropoff_time, method, correction_status,
        correction_note, recorded_by, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertAtt.run('ATT-001', '2026-12-07', 'TRP-20261207-01', 'RTE-01', 'VEH-001', 'Student', 'STU-2024-0101', 'Aarav Patel', 'Boarded', '07:12', 'Dropped Off', '08:04', 'QR', 'None', '', 'STF-102');
    insertAtt.run('ATT-002', '2026-12-07', 'TRP-20261207-01', 'RTE-01', 'VEH-001', 'Student', 'STU-2024-0102', 'Ananya Iyer', 'Boarded', '07:29', 'Not Dropped', '', 'Manual', 'None', '', 'STF-102');
    insertAtt.run('ATT-003', '2026-12-07', 'TRP-20261207-02', 'RTE-02', 'VEH-002', 'Student', 'STU-2025-0203', 'Siddharth Verma', 'Absent', '', 'Absent', '', 'Manual', 'Requested', 'Missed bus by 2 mins; took metro', 'STF-103');
    insertAtt.run('ATT-004', '2026-12-07', 'TRP-20261207-03', 'RTE-03', 'VEH-003', 'Student', 'STU-2025-0204', 'Nandini Reddy', 'Late', '08:19', 'Dropped Off', '08:34', 'RFID', 'None', '', 'STF-104');
    insertAtt.run('ATT-005', '2026-12-07', 'TRP-20261207-04', 'RTE-05', 'VEH-005', 'Faculty', '29549659', 'Dr. Kavita Menon', 'Boarded', '07:41', 'Dropped Off', '08:16', 'QR', 'None', '', 'DRV-004');

    // Fuel Records (including 1 abnormal mileage alert for review)
    const insertFuel = db.prepare(
      `INSERT INTO fuel_records (
        fuel_id, vehicle_id, fuel_station, fuel_type, quantity_litres, price_per_litre,
        total_cost, fuel_date, odometer_reading, previous_odometer, mileage_kmpl,
        receipt_name, entered_by, approval_status, anomaly_flag, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertFuel.run('FUL-001', 'VEH-001', 'IOCL Campus Highway Station', 'Diesel', 110, 91.5, 10065, '2026-11-18', 47600, 47120, 4.36, 'Fuel_4101_Nov18.pdf', 'Meera Deshmukh', 'Approved', '');
    insertFuel.run('FUL-002', 'VEH-001', 'IOCL Campus Highway Station', 'Diesel', 165, 91.5, 15097.5, '2026-12-02', 48320, 47600, 4.36, 'Fuel_4101_Dec02.pdf', 'Marcus Bennett', 'Approved', '');
    insertFuel.run('FUL-003', 'VEH-002', 'BPCL Whitefield Depot', 'Diesel', 190, 92.0, 17480, '2026-12-04', 64110, 63640, 2.47, 'Fuel_4102_Dec04.pdf', 'Raghavendra Rao', 'Flagged', 'Abnormal consumption: 2.47 km/L vs 4.10 km/L baseline (-39.8%)');
    insertFuel.run('FUL-004', 'VEH-005', 'HPCL Indiranagar Fuel Point', 'Diesel', 52, 91.8, 4773.6, '2026-12-05', 27800, 27180, 11.92, 'Fuel_4105_Dec05.pdf', 'Imran Khan', 'Pending', '');

    // Maintenance Requests & Records
    const insertMReq = db.prepare(
      `INSERT INTO maintenance_requests (
        request_id, vehicle_id, request_type, service_category, reported_fault, description,
        priority, reported_by, workshop_name, start_date, expected_completion, actual_completion,
        estimated_cost, actual_cost, bill_name, remarks, approval_status, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertMReq.run('MNT-001', 'VEH-004', 'Repair', 'Brake Inspection', 'Air brake pressure drop on rear axle', 'Driver reported slow pressure build-up during morning pre-trip inspection.', 'Critical', 'Rohan Sharma', 'Eicher Authorized Service Center', '2026-12-05', '2026-12-09', '', 28500, 0, '', 'Vehicle grounded until clearance', 'In Progress');
    insertMReq.run('MNT-002', 'VEH-002', 'Preventive', 'Oil Change', '65,000 km scheduled engine oil & filter replacement', 'Routine preventive service due within 10 days.', 'Medium', 'Meera Deshmukh', 'Campus Fleet Workshop', '2026-12-10', '2026-12-11', '', 11400, 0, '', 'Scheduled on weekend', 'Approved');
    insertMReq.run('MNT-003', 'VEH-001', 'Preventive', 'Tyre Replacement', 'Front left tyre tread depth below 3mm', 'Replaced pair of front steer tyres.', 'High', 'Marcus Bennett', 'Apollo Commercial Tyre Hub', '2026-11-20', '2026-11-21', '2026-11-21', 34000, 33200, 'Invoice_Tyre_4101.pdf', 'Alignment verified', 'Completed');

    const insertMRec = db.prepare(
      `INSERT INTO maintenance_records (record_id, request_id, vehicle_id, service_type, service_date, odometer_at_service, next_service_date, next_service_odometer, cost, vendor, notes, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertMRec.run('MRC-001', 'MNT-003', 'VEH-001', 'Tyre Replacement & Alignment', '2026-11-21', 47680, '2027-05-21', 62680, 33200, 'Apollo Commercial Tyre Hub', 'Front steer tyres replaced');
    insertMRec.run('MRC-002', null, 'VEH-003', 'Battery Inspection & HV Diagnostics', '2026-10-15', 16200, '2026-12-15', 22200, 6500, 'Switch Mobility Care', 'Cell balancing optimal at 98.4% SOH');

    // Transport Fee Records, Payments, Refunds
    const insertFee = db.prepare(
      `INSERT INTO transport_fee_records (
        fee_id, person_type, person_id, person_name, route_id, academic_year, semester,
        fee_basis, base_amount, concession_amount, exemption_reason, net_amount, paid_amount, due_date, status, is_demo
      ) VALUES (?, ?, ?, ?, ?, '2026-2027', 'Odd Semester (Fall 2026)', ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertFee.run('FEE-001', 'Student', 'STU-2024-0101', 'Aarav Patel', 'RTE-01', 'Route-wise', 15000, 0, '', 15000, 15000, '2026-09-15', 'Paid');
    insertFee.run('FEE-002', 'Student', 'STU-2024-0102', 'Ananya Iyer', 'RTE-01', 'Route-wise', 15000, 2000, 'Merit Scholarship Concession', 13000, 6500, '2026-11-30', 'Overdue');
    insertFee.run('FEE-003', 'Student', 'STU-2025-0203', 'Siddharth Verma', 'RTE-02', 'Distance-wise', 16500, 0, '', 16500, 0, '2026-12-15', 'Unpaid');
    insertFee.run('FEE-004', 'Student', 'STU-2025-0204', 'Nandini Reddy', 'RTE-03', 'Semester-wise', 12000, 0, '', 12000, 12000, '2026-09-15', 'Paid');
    insertFee.run('FEE-005', 'Faculty', '29549659', 'Dr. Kavita Menon', 'RTE-05', 'Semester-wise', 14500, 5800, '40% University Faculty Subsidy', 8700, 8700, '2026-09-30', 'Paid');

    const insertPay = db.prepare(
      `INSERT INTO transport_payments (
        payment_id, fee_id, person_id, amount, payment_date, payment_method, transaction_ref,
        verified, verified_by, receipt_number, notes, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'University Finance Sync', ?, ?, 1)`
    );
    insertPay.run('PAY-001', 'FEE-001', 'STU-2024-0101', 15000, '2026-08-22', 'Online Portal', 'TXN-ERP-991042', 'RCPT-2026-0001', 'Full semester fee cleared');
    insertPay.run('PAY-002', 'FEE-002', 'STU-2024-0102', 6500, '2026-08-25', 'UPI', 'UPI-623488912', 'RCPT-2026-0002', 'Installment 1 of 2');
    insertPay.run('PAY-003', 'FEE-004', 'STU-2025-0204', 12000, '2026-08-28', 'Bank Transfer', 'NEFT-88412001', 'RCPT-2026-0003', 'Full semester fee cleared');
    insertPay.run('PAY-004', 'FEE-005', '29549659', 8700, '2026-09-02', 'Online Portal', 'TXN-FAC-29549', 'RCPT-2026-0004', 'Faculty payroll/portal deduction');

    // Incidents
    const insertInc = db.prepare(
      `INSERT INTO incidents (
        incident_id, category, incident_datetime, vehicle_id, driver_id, route_id, location,
        reported_by, severity, description, action_taken, investigation_status, escalated_to, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertInc.run('INC-2026-01', 'Breakdown', '2026-12-05 07:35', 'VEH-004', 'DRV-005', 'RTE-04', 'Lalbagh West Gate Bay', 'Prakash Hegde', 'High', 'Low air brake pressure warning triggered prior to pickup.', 'Dispatched reserve bus VEH-006; passengers transferred within 18 mins.', 'Under Investigation', 'Meera Deshmukh');
    insertInc.run('INC-2026-02', 'Route Disruption', '2026-12-06 17:20', 'VEH-002', 'DRV-002', 'RTE-02', 'Marathahalli Bridge Approach', 'Suresh Nair', 'Medium', 'Metro construction lane closure caused 15-minute detour.', 'Alternate service road notified to afternoon dispatch.', 'Resolved', '');

    // Complaints
    const insertComp = db.prepare(
      `INSERT INTO complaints (
        complaint_id, category, submitted_by_id, submitted_by_name, submitted_by_role,
        submission_date, priority, assigned_staff, status, description, response, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insertComp.run('CMP-2026-01', 'Bus delay complaints', 'STU-2025-0203', 'Siddharth Verma', 'STUDENT', '2026-12-05', 'Medium', 'Rohan Sharma', 'In Progress', 'Route R-102 morning arrival at Marathahalli has been delayed by 8-10 minutes twice this week.', 'Monitoring signal cycle timing; evaluating 5-minute earlier departure.');
    insertComp.run('CMP-2026-02', 'Stop change requests', '29549659', 'Dr. Kavita Menon', 'FACULTY', '2026-12-06', 'Low', 'Meera Deshmukh', 'Under Review', 'Requesting temporary pickup shift from Indiranagar Metro to Ulsoor Lake Promenade for Dec 12-20.', 'Pending route coordinator slot verification.');

    // Notifications
    const insertNotif = db.prepare(
      `INSERT INTO notifications (notification_id, category, title, message, severity, target_role, entity_type, entity_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertNotif.run('NTF-001', 'Document Expiry', 'Vehicle Insurance Expiring Soon', 'VEH-001 (KA-01-UE-4101) Insurance expires on 2026-12-21.', 'Warning', 'TRANSPORT_MANAGER', 'vehicle', 'VEH-001');
    insertNotif.run('NTF-002', 'Document Expiry', 'PUC Certificate Expired', 'VEH-002 (KA-01-UE-4102) PUC expired on 2026-11-30. Renewal required.', 'Critical', 'TRANSPORT_MANAGER', 'vehicle', 'VEH-002');
    insertNotif.run('NTF-003', 'Driver Licence', 'Driver Licence Expiring', 'Raghavendra Rao (DRV-002) HPV licence expires on 2026-12-22.', 'Warning', 'TRANSPORT_MANAGER', 'driver', 'DRV-002');
    insertNotif.run('NTF-004', 'Fuel Anomaly', 'Abnormal Fuel Consumption Flagged', 'VEH-002 recorded 2.47 km/L on Dec 04 (-39.8% below baseline). Human review required.', 'Critical', 'TRANSPORT_MANAGER', 'fuel', 'FUL-003');
    insertNotif.run('NTF-005', 'Maintenance', 'Vehicle Under Maintenance', 'VEH-004 is grounded for critical rear axle brake inspection.', 'Critical', 'ALL', 'maintenance', 'MNT-001');
    insertNotif.run('NTF-006', 'Applications', 'Pending Transport Applications', '3 new student/faculty transport applications await review.', 'Info', 'TRANSPORT_MANAGER', 'application', 'APP-2026-001');

    // Audit Logs
    const insertAudit = db.prepare(
      `INSERT INTO audit_logs (log_id, user_id, user_name, user_role, action, entity_type, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertAudit.run('AUD-001', 'USR-TM-01', 'Meera Deshmukh', 'TRANSPORT_MANAGER', 'ASSIGN', 'vehicle_assignment', 'ASN-01', 'Assigned VEH-001 and DRV-001 to Route R-101');
    insertAudit.run('AUD-002', 'USR-TS-01', 'Rohan Sharma', 'TRANSPORT_STAFF', 'CREATE', 'maintenance_request', 'MNT-001', 'Logged critical brake inspection for VEH-004');
    insertAudit.run('AUD-003', 'USR-UA-01', 'Prof. Arvind Kulkarni', 'UNIVERSITY_ADMIN', 'VERIFY_PAYMENT', 'transport_payment', 'PAY-004', 'Verified faculty transport fee receipt RCPT-2026-0004');
  });

  tx();
}
