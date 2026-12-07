export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  UNIVERSITY_ADMIN = 'UNIVERSITY_ADMIN',
  TRANSPORT_MANAGER = 'TRANSPORT_MANAGER',
  TRANSPORT_STAFF = 'TRANSPORT_STAFF',
  DRIVER = 'DRIVER',
  CONDUCTOR = 'CONDUCTOR',
  FACULTY = 'FACULTY',
  STUDENT = 'STUDENT',
}

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.SUPER_ADMIN]: 'Super Admin',
  [UserRole.UNIVERSITY_ADMIN]: 'University Admin',
  [UserRole.TRANSPORT_MANAGER]: 'Transport Manager',
  [UserRole.TRANSPORT_STAFF]: 'Transport Staff',
  [UserRole.DRIVER]: 'Driver',
  [UserRole.CONDUCTOR]: 'Conductor',
  [UserRole.FACULTY]: 'Faculty',
  [UserRole.STUDENT]: 'Student',
};

export type ModuleKey =
  | 'dashboard'
  | 'vehicles'
  | 'routes'
  | 'drivers'
  | 'student_allocations'
  | 'faculty_allocations'
  | 'attendance'
  | 'gps'
  | 'fuel'
  | 'maintenance'
  | 'fees'
  | 'trips'
  | 'incidents'
  | 'complaints'
  | 'reports'
  | 'settings'
  | 'ai_assistant';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  avatarUrl?: string | null;
  linkedEntityId?: string | null; // student_id, faculty_id, driver_id, or staff_id
  department?: string | null;
  isDemo?: boolean;
}

export interface ModulePermission {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve?: boolean;
  export?: boolean;
}

export type RolePermissionMatrix = Record<UserRole, Record<ModuleKey, ModulePermission>>;

export type VehicleStatus =
  | 'Active'
  | 'Inactive'
  | 'Available'
  | 'Assigned'
  | 'On Route'
  | 'Under Maintenance'
  | 'Out of Service'
  | 'Retired';

export interface Vehicle {
  vehicle_id: string;
  registration_number: string;
  vehicle_name: string;
  manufacturer: string;
  model: string;
  vehicle_type: string;
  ownership_type: string;
  manufacturing_year: number;
  purchase_date: string;
  purchase_cost: number;
  seating_capacity: number;
  standing_capacity: number;
  fuel_type: string;
  engine_number: string;
  chassis_number: string;
  current_odometer: number;
  photo_url: string;
  remarks: string;
  status: VehicleStatus;
  archived: number;
  is_demo: number;
  assigned_route_id?: string | null;
  assigned_route_name?: string | null;
  assigned_driver_id?: string | null;
  assigned_driver_name?: string | null;
  allocated_seats?: number;
  reserved_seats?: number;
  available_seats?: number;
  occupancy_pct?: number;
  doc_expiry_status?: 'Valid' | 'Expiring Soon' | 'Expired' | 'Missing';
  created_at: string;
  updated_at: string;
}

export interface VehicleDocument {
  doc_id: string;
  vehicle_id: string;
  doc_type: 'Registration Certificate' | 'Insurance' | 'Fitness Certificate' | 'PUC' | 'Permit' | 'Road Tax';
  doc_number: string;
  issue_date: string;
  expiry_date: string;
  file_name: string;
  file_data_url?: string | null;
  verification_status: 'Verified' | 'Pending' | 'Expired';
  reminder_days: number;
  created_at: string;
}

export interface RouteRecord {
  route_id: string;
  route_name: string;
  route_number: string;
  starting_point: string;
  destination: string;
  total_distance_km: number;
  estimated_duration_min: number;
  operating_days: string;
  campus: string;
  status: 'Active' | 'Suspended' | 'Draft' | 'Inactive';
  description: string;
  is_demo: number;
  assigned_vehicle_id?: string | null;
  assigned_vehicle_reg?: string | null;
  assigned_driver_id?: string | null;
  assigned_driver_name?: string | null;
  stop_count?: number;
  student_count?: number;
  faculty_count?: number;
  seating_capacity?: number;
  created_at: string;
}

export interface RouteStop {
  stop_id: string;
  route_id: string;
  stop_name: string;
  address: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
  stop_sequence: number;
  pickup_time: string;
  dropoff_time: string;
  distance_from_prev_km: number;
  status: 'Active' | 'Inactive';
}

export interface RouteSchedule {
  schedule_id: string;
  route_id: string;
  trip_type: 'Morning' | 'Afternoon' | 'Evening' | 'Weekend' | 'Holiday';
  departure_time: string;
  arrival_time: string;
  effective_from: string;
  effective_to: string;
  status: 'Active' | 'Suspended';
  suspended_reason?: string | null;
}

export interface DriverRecord {
  driver_id: string;
  full_name: string;
  photo_url: string;
  mobile: string;
  email: string;
  address: string;
  emergency_contact: string;
  joining_date: string;
  employment_type: 'Permanent' | 'Contract' | 'Temporary';
  licence_number: string;
  licence_category: string;
  licence_expiry: string;
  licence_doc_name: string;
  licence_verified: 'Verified' | 'Pending' | 'Expired';
  medical_clearance_date: string;
  training_record: string;
  assigned_vehicle_id?: string | null;
  assigned_vehicle_reg?: string | null;
  assigned_route_id?: string | null;
  assigned_route_name?: string | null;
  availability_status: 'Available' | 'On Duty' | 'On Leave' | 'Suspended' | 'Inactive';
  is_demo: number;
  trips_completed?: number;
  on_time_pct?: number;
  incident_count?: number;
  complaint_count?: number;
}
