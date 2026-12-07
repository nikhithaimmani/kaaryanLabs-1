import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from './db.ts';
import { AuthUser, UserRole } from '../shared/types.ts';

function getAuthorizedDatabaseFacts(user: AuthUser) {
  const isPersonalOnly = user.role === UserRole.STUDENT || user.role === UserRole.FACULTY;
  const isDriverOrConductor = user.role === UserRole.DRIVER || user.role === UserRole.CONDUCTOR;

  if (isPersonalOnly) {
    const entityId = user.linkedEntityId || user.id;
    const allocations =
      user.role === UserRole.STUDENT
        ? db.prepare(`SELECT allocation_id, route_id, vehicle_id, seat_number, status, start_date, end_date FROM student_allocations WHERE student_id = ?`).all(entityId)
        : db.prepare(`SELECT allocation_id, route_id, vehicle_id, seat_number, status, start_date, end_date FROM faculty_allocations WHERE faculty_id = ?`).all(entityId);
    const fees = db.prepare(`SELECT fee_id, net_amount, paid_amount, status, due_date FROM transport_fee_records WHERE person_id = ?`).all(entityId);
    const complaints = db.prepare(`SELECT complaint_id, category, status, submission_date FROM complaints WHERE submitted_by_id = ?`).all(entityId);
    const routes = db.prepare(`SELECT route_id, route_number, route_name, starting_point, destination, status FROM routes WHERE status = 'Active'`).all();

    return {
      scope: `Personal ${user.role} scope (${entityId})`,
      allocations,
      fees,
      complaints,
      activeRoutesSummary: routes,
    };
  }

  if (isDriverOrConductor) {
    const entityId = user.linkedEntityId || '';
    const driver = db.prepare(`SELECT driver_id, full_name, licence_expiry, availability_status, assigned_vehicle_id, assigned_route_id FROM drivers WHERE driver_id = ?`).get(entityId);
    const trips = db.prepare(`SELECT trip_id, trip_date, route_id, vehicle_id, scheduled_departure, status FROM trips WHERE driver_id = ? OR conductor_id = ? ORDER BY trip_date DESC LIMIT 10`).all(entityId, entityId);
    return {
      scope: `Assigned Operations scope (${user.role}: ${entityId})`,
      driver,
      assignedTrips: trips,
    };
  }

  // Admin / Manager / Staff operational overview
  const vehicleCounts = db.prepare(`SELECT status, COUNT(*) as count FROM vehicles WHERE archived = 0 GROUP BY status`).all();
  const routeOccupancy = db.prepare(`
    SELECT r.route_id, r.route_number, r.route_name,
      COALESCE(v.seating_capacity, 0) as seating_capacity,
      (SELECT COUNT(*) FROM student_allocations sa WHERE sa.route_id = r.route_id AND sa.status = 'Active') as student_count,
      (SELECT COUNT(*) FROM faculty_allocations fa WHERE fa.route_id = r.route_id AND fa.status = 'Active') as faculty_count
    FROM routes r
    LEFT JOIN vehicle_assignments va ON va.route_id = r.route_id AND va.status = 'Active'
    LEFT JOIN vehicles v ON v.vehicle_id = va.vehicle_id
    WHERE r.status = 'Active'
  `).all();

  const expiringDocs = db.prepare(`
    SELECT vd.doc_id, vd.vehicle_id, v.registration_number, vd.doc_type, vd.expiry_date, vd.verification_status
    FROM vehicle_documents vd
    JOIN vehicles v ON v.vehicle_id = vd.vehicle_id
    WHERE date(vd.expiry_date) <= date('now', '+45 days')
    ORDER BY vd.expiry_date ASC
  `).all();

  const expiringLicences = db.prepare(`
    SELECT driver_id, full_name, licence_number, licence_expiry
    FROM drivers
    WHERE date(licence_expiry) <= date('now', '+45 days')
  `).all();

  const fuelSummary = db.prepare(`
    SELECT COUNT(*) as entries, ROUND(SUM(quantity_litres), 1) as total_litres,
      ROUND(SUM(total_cost), 2) as total_cost,
      SUM(CASE WHEN approval_status = 'Flagged' OR anomaly_flag != '' THEN 1 ELSE 0 END) as flagged_anomalies
    FROM fuel_records
  `).get();

  const flaggedFuel = db.prepare(`
    SELECT fuel_id, vehicle_id, fuel_date, quantity_litres, mileage_kmpl, anomaly_flag
    FROM fuel_records WHERE approval_status = 'Flagged' OR anomaly_flag != ''
  `).all();

  const maintenanceSummary = db.prepare(`
    SELECT request_id, vehicle_id, request_type, service_category, priority, approval_status, estimated_cost
    FROM maintenance_requests ORDER BY start_date DESC LIMIT 10
  `).all();

  const pendingApps = db.prepare(`
    SELECT application_id, applicant_type, applicant_name, preferred_route_id, status
    FROM transport_applications WHERE status IN ('Submitted', 'Under Review', 'Waitlisted')
  `).all();

  const feeSummary = db.prepare(`
    SELECT
      ROUND(SUM(net_amount), 2) as total_billed,
      ROUND(SUM(paid_amount), 2) as total_collected,
      ROUND(SUM(net_amount - paid_amount), 2) as outstanding_balance,
      SUM(CASE WHEN status IN ('Unpaid', 'Overdue', 'Partial') THEN 1 ELSE 0 END) as pending_accounts
    FROM transport_fee_records
  `).get();

  const recentComplaints = db.prepare(`
    SELECT complaint_id, category, priority, status, submission_date, description
    FROM complaints ORDER BY submission_date DESC LIMIT 8
  `).all();

  const todayTrips = db.prepare(`
    SELECT trip_id, route_id, vehicle_id, status, scheduled_departure, passenger_count
    FROM trips ORDER BY trip_date DESC, scheduled_departure ASC LIMIT 12
  `).all();

  return {
    scope: `University Transport Operations (${user.role})`,
    vehicleCounts,
    routeOccupancy,
    expiringDocs,
    expiringLicences,
    fuelSummary,
    flaggedFuel,
    maintenanceSummary,
    pendingApplications: pendingApps,
    feeSummary,
    recentComplaints,
    recentTrips: todayTrips,
  };
}

export async function runTransportAiAssistant(user: AuthUser, query: string) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'),
      { statusCode: 503 }
    );
  }

  const verifiedFacts = getAuthorizedDatabaseFacts(user);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = `You are the University ERP Transport Operations Analyst.
You must answer the user's question strictly using ONLY the VERIFIED DATABASE FACTS provided in JSON.
Rules:
1. Never invent vehicle numbers, routes, student counts, monetary totals, or dates not present in the JSON.
2. If a requested metric is missing or outside the user's authorized scope, state that clearly.
3. Structure your response concisely with bullet points and exact figures from the verified facts.
4. Clearly separate observed facts from operational recommendations.
5. Keep response under 350 words.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `USER ROLE: ${user.role}\nUSER QUERY: ${query}\n\nVERIFIED DATABASE FACTS:\n${JSON.stringify(verifiedFacts, null, 2)}`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return {
    model: 'gemini-4-hydrogen',
    generatedAt: new Date().toISOString(),
    authorizedScope: verifiedFacts.scope,
    verifiedFacts,
    aiAnalysis: response.text || 'No analysis returned by model.',
  };
}
