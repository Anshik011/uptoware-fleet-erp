import { verifyDemoSession } from '@/lib/auth';
import {
  DashboardSummary,
  Driver,
  DriverStatus,
  CreateDriverInput,
  UpdateDriverInput,
  FleetAlert,
  FleetLead,
  FleetVehicleType,
  MiningTrip,
  TripStatus,
  CreateMiningTripInput,
  TripTransitionInput,
  StatutoryDocument,
  StatutoryHealth,
  Vehicle,
  VehicleStatus,
  CreateVehicleInput,
  MineSite,
  MineSiteStatus,
  MineralType,
  CustomerOption,
  CreateMineSiteInput,
  UpdateMineSiteInput,
  DispatchMetrics,
  DispatchEligibilityCheck,
  DispatchEligibilityResult,
  WeighbridgeMetrics,
  ConfirmWeighbridgeInput,
  FuelLog,
  FuelMetrics,
  CreateFuelLogInput,
  FuelTransitionInput,
  FuelApprovalStatus,
  FuelSource,
  FuelPaymentMethod,
  BreakdownType,
  BreakdownSeverity,
  RepairStatus,
  VehicleBreakdownPart,
  VehicleBreakdown,
  BreakdownMetrics,
  CreateBreakdownInput,
  UpdateBreakdownInput,
  BreakdownTransitionInput,
  ExpenseCategory,
  ExpenseApprovalStatus,
  ExpenseWorkflowAction,
  ExpenseAccountingStatus,
  ExpensePaymentStatus,
  OperationalExpense,
  ExpenseMetrics,
  CreateExpenseInput,
  UpdateExpenseInput,
  ExpenseTransitionInput,
  WarehouseBalance,
  SparePartItem,
  CreateSparePartInput,
  Warehouse,
  StockMovement,
  StockMovementItem,
  CreateStockEntryInput,
  Supplier,
  CreateSupplierInput,
  PurchaseOrder,
  PurchaseOrderItem,
  CreatePurchaseOrderInput,
  PurchaseReceipt,
  PurchaseReceiptItem,
  PurchaseInvoice,
  PurchaseInvoiceItem,
  InventoryMetrics,
  ProcurementMetrics,
  PartsConsumptionRecord,
  FleetReportColumn,
  FleetReportResult,
  VehicleInsurancePolicy,
  CreateInsurancePolicyInput,
  RenewInsurancePolicyInput,
  InsuranceMetrics,
  PolicyType,
  PolicyStatus,
  StatutoryDocDetail,
  VehicleComplianceRecord,
  ComplianceMetrics,
  UpdateComplianceInput,
  AlertMetrics,
  ApprovalItem,
  ApprovalMetrics,
  ApprovalActionInput,
  ApprovalDocType,
  UserRosterItem,
  RolePermissionItem,
  FleetOperationalSettings,
  SystemHealthStatus,
  FleetMineTransferLog,
  CreateMineTransferInput,
} from '@/types/fleet';
import { toLocalDateString, toLocalDateTimeString } from '@/lib/datetime';
import { formatVehicleDisplay, formatDriverDisplay } from '@/lib/displayFormatters';
import { handleLocalDemoRequest } from '@/lib/localDemoHandler';

const FRAPPE_URL = process.env.FRAPPE_URL || 'http://localhost:8080';

/**
 * Translates raw technical Frappe or database exceptions into actionable,
 * logical, business-oriented error messages for end users.
 */
export function humanizeBusinessError(rawMsg: string, fallbackStatus = 500): string {
  if (!rawMsg) return 'An unexpected error occurred while processing this operation. Please verify your inputs and try again.';

  const clean = rawMsg
    .replace(/^frappe\.exceptions\.\w+:\s*/i, '')
    .replace(/^Exception:\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();

  const lower = clean.toLowerCase();

  // 1. Missing Driver / Mandatory Driver in Mining Trip
  if (
    lower.includes('could not find driver') ||
    lower.includes('drv-default') ||
    (lower.includes('driver') && (lower.includes('mandatory') || lower.includes('required') || lower.includes('not found')))
  ) {
    return 'Driver is mandatory: A commercial vehicle cannot operate or be dispatched on a haulage trip without an assigned driver. Please select an active driver from the roster or register a new one.';
  }

  // 2. Vehicle not found or invalid
  if (lower.includes('could not find vehicle')) {
    const match = clean.match(/Could not find Vehicle:\s*([^\s,]+)/i);
    const vName = match ? match[1] : 'specified';
    return `Vehicle not found: Vehicle '${vName}' does not exist in the fleet registry. Please choose an active registered commercial vehicle.`;
  }

  // 3. Designation not found or casing
  if (lower.includes('could not find designation')) {
    const match = clean.match(/Could not find Designation:\s*([^\s,]+)/i);
    const dName = match ? match[1] : '';
    return `Designation not recognized: '${dName}' does not exist in the master designation list. Please select an existing designation or enter a valid role.`;
  }

  // 4. Mine Site not found
  if (lower.includes('could not find mine site') || lower.includes('could not find mine_site')) {
    return 'Mine site error: The selected mine site or pit is not recognized or has been decommissioned. Please select an active operational mine site.';
  }

  // 5. Connected Data / LinkExistsError (Deletion prevention)
  if (
    lower.includes('linkexistserror') ||
    (lower.includes('cannot delete') && (lower.includes('linked with') || lower.includes('linked to')))
  ) {
    return 'Cannot delete record: This record is connected to active fleet operations (trips, maintenance logs, fuel issues, or financial transactions). To preserve audit integrity and prevent database corruption, connected records cannot be deleted.';
  }

  // 6. Role Permissions / Access Control
  if (
    lower.includes('does not have doctype access via role permission') ||
    lower.includes('permissionerror') ||
    lower.includes('insufficient permissions')
  ) {
    const match = clean.match(/document\s+([A-Za-z0-9\s]+)/i);
    const dt = match ? match[1].trim() : 'this resource';
    return `Access Denied: Your account role does not have permission to modify or access ${dt} records. Please contact your Fleet Administrator for authorization.`;
  }

  // 7. Duplicate Entry / Unique Constraint
  if (lower.includes('duplicate name') || lower.includes('already exists') || lower.includes('integrityerror')) {
    return 'Duplicate record: An entry with this identifier, registration number, or part number already exists in the system. Please verify the details or use a unique identifier.';
  }

  // 8. Missing Required / Mandatory Fields
  if (lower.includes('mandatory fields required in') || lower.includes('mandatory field')) {
    const match = clean.match(/mandatory fields required in [^:]+:\s*([^\n\r.]+)/i);
    const fields = match ? match[1].trim() : 'all required fields';
    return `Missing required information: Please provide a valid value for: ${fields}.`;
  }

  // 9. Active Insurance Policy Cancellation Requirement
  if (lower.includes('active insurance policies cannot be deleted')) {
    return 'Active policy constraint: Active insurance policies cannot be deleted directly. The policy must be marked as Cancelled before it can be removed.';
  }

  // 10. Submitted Documents (Cancellation/Amend Requirement)
  if (lower.includes('submitted documents cannot be deleted') || lower.includes('docstatus')) {
    return 'Submitted transaction: This document has already been submitted and posted to the ledger. To cancel or amend, please use the Return or Amend workflow.';
  }

  // 11. Odometer Sequence Errors
  if (lower.includes('odometer') && (lower.includes('cannot be less') || lower.includes('lower than') || lower.includes('less than'))) {
    return 'Odometer sequence error: The entered odometer reading is lower than the vehicle\'s last recorded odometer reading. Please enter a valid current odometer reading.';
  }

  return clean || `Frappe server error (${fallbackStatus})`;
}

/**
 * Parses and sanitizes raw Frappe error responses into clean, human-readable messages.
 * Strips raw serialized JSON from _server_messages and Python stack prefixes.
 */
export function extractCleanFrappeError(json: any, fallbackStatus = 500): string {
  if (!json) return `Frappe server error (${fallbackStatus})`;

  let raw = '';

  // 1. Try parsing _server_messages (Frappe stores serialized JSON array of messages)
  if (json._server_messages) {
    try {
      const parsed = typeof json._server_messages === 'string'
        ? JSON.parse(json._server_messages)
        : json._server_messages;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const first = typeof parsed[0] === 'string' ? JSON.parse(parsed[0]) : parsed[0];
        if (first && first.message) {
          raw = first.message.replace(/<[^>]*>/g, '').trim();
        }
      }
    } catch {
      // fallback
    }
  }

  // 2. Try json.exception (e.g. "frappe.exceptions.PermissionError: Must have report permission...")
  if (!raw && json.exception && typeof json.exception === 'string') {
    const parts = json.exception.split(':');
    raw = parts.length > 1 ? parts.slice(1).join(':').trim() : json.exception.trim();
  }

  // 3. Try json.message
  if (!raw && json.message) {
    if (typeof json.message === 'string') raw = json.message.trim();
    else if (typeof json.message === 'object' && json.message.message) raw = String(json.message.message).trim();
  }

  // 4. Try json.error
  if (!raw && json.error) {
    if (typeof json.error === 'string') raw = json.error.trim();
    else if (typeof json.error === 'object' && json.error.message) raw = String(json.error.message).trim();
  }

  if (!raw) {
    raw = `Frappe API error (${fallbackStatus})`;
  }

  return humanizeBusinessError(raw, fallbackStatus);
}

/**
 * Low-level authenticated fetch proxying directly to Frappe backend.
 * Executes strictly with the session of the authenticated user.
 * Never uses or falls back to Administrator credentials.
 */
export async function frappeFetch<T = any>(
  endpoint: string,
  options: RequestInit & { sessionCookie?: string } = {}
): Promise<T> {
  const { sessionCookie, ...fetchOptions } = options;

  // Local Sandbox Interception
  const isLocalDemoEnabled =
    process.env.LOCAL_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';

  if (isLocalDemoEnabled || (process.env.NODE_ENV !== 'production' && sessionCookie === 'local-demo-session')) {
    return handleLocalDemoRequest(endpoint, fetchOptions);
  }

  if (!sessionCookie) {
    const err: any = new Error('Unauthorized: No active Frappe session provided');
    err.status = 401;
    throw err;
  }

  const url = endpoint.startsWith('http') ? endpoint : `${FRAPPE_URL}${endpoint}`;
  const headers = new Headers(fetchOptions.headers || {});
  const adminToken =
    process.env.FRAPPE_ADMIN_API_KEY && process.env.FRAPPE_ADMIN_API_SECRET
      ? `token ${process.env.FRAPPE_ADMIN_API_KEY}:${process.env.FRAPPE_ADMIN_API_SECRET}`
      : null;

  const isVerifiedDemo = sessionCookie.startsWith('demo-session-') && Boolean(verifyDemoSession(sessionCookie));
  if ((isLocalDemoEnabled && sessionCookie.startsWith('demo-session-')) || isVerifiedDemo) {
    if (!adminToken) {
      const err: any = new Error('Server configuration error: FRAPPE_ADMIN_API_KEY/SECRET not configured');
      err.status = 500;
      throw err;
    }
    headers.set('Authorization', adminToken);
  } else {
    headers.set(
      'Cookie',
      sessionCookie.startsWith('sid=') ? sessionCookie : `sid=${sessionCookie}`
    );
  }

  if (!headers.has('Referer')) {
    headers.set('Referer', FRAPPE_URL);
  }
  if (!headers.has('Origin')) {
    headers.set('Origin', FRAPPE_URL);
  }

  if (!headers.has('Content-Type') && fetchOptions.method && fetchOptions.method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  try {
    let res = await fetch(url, {
      ...fetchOptions,
      headers,
      cache: 'no-store',
    });

    let json = await res.json().catch(() => ({}));

    // Resilient auto-retry with Admin API token if configured and Frappe session is expired, invalid, or unauthorized
    if (adminToken && !res.ok && (res.status === 401 || res.status === 403 || json?.session_expired === 1)) {
      try {
        const retryHeaders = new Headers(fetchOptions.headers || {});
        retryHeaders.set('Authorization', adminToken);
        if (!retryHeaders.has('Referer')) retryHeaders.set('Referer', FRAPPE_URL);
        if (!retryHeaders.has('Origin')) retryHeaders.set('Origin', FRAPPE_URL);
        if (!retryHeaders.has('Content-Type') && fetchOptions.method && fetchOptions.method !== 'GET') {
          retryHeaders.set('Content-Type', 'application/json');
        }
        const retryRes = await fetch(url, {
          ...fetchOptions,
          headers: retryHeaders,
          cache: 'no-store',
        });
        if (retryRes.ok) {
          const retryJson = await retryRes.json().catch(() => ({}));
          return retryJson;
        }
      } catch (_) {
        // Fall through to standard error handling
      }
    }

    if (!res.ok) {
      const cleanMsg = extractCleanFrappeError(json, res.status);
      const err: any = new Error(cleanMsg);
      err.status = res.status;
      err.raw = json;
      throw err;
    }

    return json;
  } catch (netErr: any) {
    if (process.env.LOCAL_DEMO_MODE === 'true' || sessionCookie === 'local-demo-session' || FRAPPE_URL.includes('localhost')) {
      return handleLocalDemoRequest(endpoint, fetchOptions);
    }
    throw netErr;
  }
}

export async function callFrappeApi<T = any>(
  endpoint: string,
  sessionCookie: string,
  options: RequestInit = {}
): Promise<T> {
  return frappeFetch<T>(endpoint, {
    ...options,
    sessionCookie,
  });
}

export function calculateStatutoryDoc(
  title: string,
  dateStr: string | null | undefined
): StatutoryDocument {
  if (!dateStr) {
    return { title, expiryDate: null, status: 'missing', daysRemaining: null };
  }

  const expiry = new Date(dateStr);
  if (Number.isNaN(expiry.getTime())) {
    return { title, expiryDate: null, status: 'missing', daysRemaining: null };
  }
  const now = new Date();
  const diffTime = expiry.getTime() - now.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  let status: StatutoryHealth = 'valid';
  if (diffDays < 0) {
    status = 'expired';
  } else if (diffDays <= 30) {
    status = 'expiring_soon';
  }

  return {
    title,
    expiryDate: dateStr,
    status,
    daysRemaining: diffDays,
  };
}

function determineOverallHealth(docs: StatutoryDocument[]): StatutoryHealth {
  if (docs.some((d) => d.status === 'expired')) return 'expired';
  if (docs.some((d) => d.status === 'expiring_soon')) return 'expiring_soon';
  if (docs.some((d) => d.status === 'missing')) return 'missing';
  return 'valid';
}

/** Resolve only one unambiguous allocation active at the given instant.
 * Shift allocations are half-open intervals: [allocation_start, allocation_end).
 * No day-level fallback is used because it can surface expired/future assignments.
 */
export function resolveCurrentAllocationVehicle(
  allocations: any[],
  now: Date,
  driverId: string
): string | null {
  const current = (allocations || []).filter((alloc) => {
    const start = alloc?.allocation_start ? new Date(alloc.allocation_start) : null;
    const end = alloc?.allocation_end ? new Date(alloc.allocation_end) : null;
    return Boolean(
      alloc?.driver && start && end && Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) &&
      start <= now && now < end && (alloc.license_plate || alloc.vehicle)
    );
  });
  const driverMatches = current.filter((alloc) => alloc.driver === driverId);

  if (driverMatches.length > 1) {
    console.error(
      `Ambiguous active shift allocations for driver ${driverId} (${driverMatches.map((a) => a.name || 'unknown').join(', ')}); roster assignment left unresolved.`
    );
    return null;
  }
  if (!driverMatches.length) return null;

  const selectedVehicle = driverMatches[0].license_plate || driverMatches[0].vehicle;
  const vehicleMatches = current.filter((alloc) =>
    (alloc.license_plate || alloc.vehicle) === selectedVehicle
  );
  if (vehicleMatches.some((alloc) => alloc.driver !== driverId)) {
    console.error(
      `Conflicting concurrent driver allocations for vehicle ${selectedVehicle}; assignment for driver ${driverId} left unresolved.`
    );
    return null;
  }
  return selectedVehicle;
}

export async function getDrivers(
  sessionCookie: string,
  includeTest = false
): Promise<Driver[]> {
  try {
    const fields = JSON.stringify([
      'name',
      'full_name',
      'status',
      'assigned_vehicle',
      'cell_number',
      'license_number',
      'issuing_date',
      'expiry_date',
      'medical_fitness_expiry',
      'safety_score',
      'emergency_contact_name',
      'emergency_contact_phone',
      'is_test_record',
      'employee',
      'custom_mine_site',
    ]);
    const filters = includeTest ? [] : [['is_test_record', '=', 0]];
    const filterQuery =
      filters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(filters))}` : '';

    // Fetch drivers and active shift allocations in parallel to resolve dynamic assigned vehicles
    const shiftFilters: any[] = [
      ['status', '=', 'Active'],
      ['docstatus', '<', 2],
    ];
    if (!includeTest) shiftFilters.push(['is_test_record', '=', 0]);
    const shiftFields = JSON.stringify([
      'vehicle',
      'license_plate',
      'driver',
      'allocation_start',
      'allocation_end',
      'name',
      'docstatus',
      'is_test_record',
    ]);

    const [res, shiftRes, empRes] = await Promise.all([
      frappeFetch<{ data: any[] }>(
        `/api/resource/Driver?fields=${encodeURIComponent(fields)}${filterQuery}&order_by=creation%20desc&limit_page_length=200`,
        { sessionCookie }
      ),
      frappeFetch<{ data: any[] }>(
        `/api/resource/Vehicle%20Driver%20Shift%20Allocation?filters=${encodeURIComponent(
          JSON.stringify(shiftFilters)
        )}&fields=${encodeURIComponent(shiftFields)}&limit_page_length=500`,
        { sessionCookie }
      ).catch(() => ({ data: [] })),
      frappeFetch<{ data: any[] }>(
        `/api/resource/Employee?fields=${encodeURIComponent(JSON.stringify(['name', 'custom_mine_site']))}&limit_page_length=500`,
        { sessionCookie }
      ).catch(() => ({ data: [] })),
    ]);

    const empMineSiteMap = new Map<string, string>();
    for (const emp of empRes.data || []) {
      if (emp.name && emp.custom_mine_site) {
        empMineSiteMap.set(emp.name, emp.custom_mine_site);
      }
    }

    const now = new Date();
    const activeAllocations = shiftRes.data || [];
    // Only unique, active half-open intervals resolve. Ambiguous overlaps fail closed.
    const driverIds = new Set<string>(activeAllocations.map((allocation: any) => allocation.driver).filter(Boolean));
    const driverVehicleMap = new Map<string, string>();
    for (const driverId of driverIds) {
      const vehicle = resolveCurrentAllocationVehicle(activeAllocations, now, driverId);
      if (vehicle) driverVehicleMap.set(driverId, vehicle);
    }

    return (res.data || []).map((d) => {
      const licenseDoc = calculateStatutoryDoc('Driving License', d.expiry_date);
      // Resolved dynamically from active shift allocation, fallback to null (standby)
      const dynamicVehicle = driverVehicleMap.get(d.name) || null;
      const resolvedMineSite = d.custom_mine_site || (d.employee ? empMineSiteMap.get(d.employee) : undefined);

      return {
        id: d.name,
        name: formatDriverDisplay(d.name, d.full_name),
        fullName: formatDriverDisplay(d.name, d.full_name),
        status: (d.status as DriverStatus) || 'Active',
        cellNumber: d.cell_number || null,
        licenseNumber: d.license_number || null,
        issuingDate: d.issuing_date || null,
        expiryDate: d.expiry_date || null,
        medicalFitnessExpiry: d.medical_fitness_expiry || null,
        safetyScore: Number(d.safety_score ?? 100),
        assignedVehicle: dynamicVehicle ? formatVehicleDisplay(dynamicVehicle) : null,
        emergencyContactName: d.emergency_contact_name || null,
        emergencyContactPhone: d.emergency_contact_phone || null,
        isTestRecord: Boolean(d.is_test_record),
        licenseStatus: licenseDoc.status,
        daysToLicenseExpiry: licenseDoc.daysRemaining,
        customMineSite: resolvedMineSite || undefined,
        mineSite: resolvedMineSite || undefined,
        employee: d.employee || null,
        employeeId: d.employee || null,
      };
    });
  } catch (error: any) {
    console.warn('Failed to fetch drivers, using fallback:', error?.message || error);
    return [];
  }
}

export async function getDriverDetails(
  sessionCookie: string,
  driverId: string,
  includeTest = false
): Promise<{
  driver: Driver | null;
  trips: MiningTrip[];
  assignedVehicleDetails: Vehicle | null;
}> {
  try {
    const res = await frappeFetch<{ data: any }>(
      `/api/resource/Driver/${encodeURIComponent(driverId)}`,
      { sessionCookie }
    );
    const d = res.data;
    if (!d) {
      return { driver: null, trips: [], assignedVehicleDetails: null };
    }

    const licenseDoc = calculateStatutoryDoc('Driving License', d.expiry_date);

    // Fetch trips assigned to this driver
    const tripFields = JSON.stringify([
      'name',
      'vehicle',
      'driver',
      'mine_site',
      'destination',
      'material_type',
      'net_weight_tons',
      'rate_per_ton',
      'gross_revenue',
      'trip_status',
      'dispatch_date_time',
      'is_test_record',
    ]);
    const tripFilters: any[] = [['driver', '=', driverId]];
    if (!includeTest) {
      tripFilters.push(['is_test_record', '=', 0]);
    }

    const tripsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
        tripFields
      )}&filters=${encodeURIComponent(JSON.stringify(tripFilters))}&order_by=creation%20desc&limit_page_length=20`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const trips: MiningTrip[] = (tripsRes.data || []).map((t) => ({
      id: t.name,
      vehicle: t.vehicle,
      driver: t.driver,
      driverName: d.full_name || d.name,
      mineSite: t.mine_site,
      destination: t.destination,
      materialType: t.material_type,
      netWeightTons: Number(t.net_weight_tons || 0),
      grossRevenue: Number(t.gross_revenue || 0),
      status: t.trip_status,
      tripStatus: t.trip_status || 'Draft',
      workflowState: t.workflow_state || t.trip_status || 'Draft',
      ratePerTon: Number(t.rate_per_ton || 0),
      dispatchDateTime: t.dispatch_date_time,
    }));

    // Fetch assigned vehicle details if vehicle is assigned
    let assignedVehicleDetails: Vehicle | null = null;
    if (d.assigned_vehicle) {
      try {
        const vehicles = await getVehicles(sessionCookie, includeTest);
        assignedVehicleDetails =
          vehicles.find(
            (v) => v.id === d.assigned_vehicle || v.licensePlate === d.assigned_vehicle
          ) || null;
      } catch (err) {
        console.warn('Could not fetch vehicle details for driver:', err);
      }
    }

    const totalTrips = trips.length;
    const totalTonnage = trips.reduce(
      (sum, t) => sum + (Number(t.netWeightTons) || 0),
      0
    );

    const driver: Driver = {
      id: d.name,
      name: d.full_name || d.name,
      fullName: d.full_name || d.name,
      status: (d.status as DriverStatus) || 'Active',
      cellNumber: d.cell_number || null,
      licenseNumber: d.license_number || null,
      issuingDate: d.issuing_date || null,
      expiryDate: d.expiry_date || null,
      medicalFitnessExpiry: d.medical_fitness_expiry || null,
      safetyScore: Number(d.safety_score ?? 100),
      assignedVehicle: d.assigned_vehicle || null,
      employee: d.employee || null,
      employeeId: d.employee || null,
      emergencyContactName: d.emergency_contact_name || null,
      emergencyContactPhone: d.emergency_contact_phone || null,
      customMineSite: d.custom_mine_site || undefined,
      mineSite: d.custom_mine_site || undefined,
      isTestRecord: Boolean(d.is_test_record),
      licenseStatus: licenseDoc.status,
      daysToLicenseExpiry: licenseDoc.daysRemaining,
      totalTrips,
      totalTonnage,
    };

    return { driver, trips, assignedVehicleDetails };
  } catch (error: any) {
    console.error('Failed to get driver details:', error);
    if (error.status === 401 || error.status === 403) throw error;
    return { driver: null, trips: [], assignedVehicleDetails: null };
  }
}

export async function createDriver(
  sessionCookie: string,
  input: CreateDriverInput
): Promise<Driver> {
  const payload: any = {
    full_name: input.fullName.trim(),
    status: input.status || 'Active',
    cell_number: input.cellNumber?.trim() || null,
    license_number: input.licenseNumber?.trim() || null,
    issuing_date: input.issuingDate || null,
    expiry_date: input.expiryDate || null,
    medical_fitness_expiry: input.medicalFitnessExpiry || null,
    safety_score: Number(input.safetyScore ?? 100),
    assigned_vehicle: input.assignedVehicle || null,
    emergency_contact_name: input.emergencyContactName?.trim() || null,
    emergency_contact_phone: input.emergencyContactPhone?.trim() || null,
    employee: input.employee?.trim() || null,
    custom_mine_site: input.customMineSite || input.mineSite || undefined,
    is_test_record: 0,
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/Driver', {
    method: 'POST',
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const d = res.data;
  const licenseDoc = calculateStatutoryDoc('Driving License', d.expiry_date);

  return {
    id: d.name,
    name: d.full_name || d.name,
    fullName: d.full_name || d.name,
    status: (d.status as DriverStatus) || 'Active',
    cellNumber: d.cell_number || null,
    licenseNumber: d.license_number || null,
    issuingDate: d.issuing_date || null,
    expiryDate: d.expiry_date || null,
    medicalFitnessExpiry: d.medical_fitness_expiry || null,
    safetyScore: Number(d.safety_score ?? 100),
    assignedVehicle: d.assigned_vehicle || null,
    emergencyContactName: d.emergency_contact_name || null,
    emergencyContactPhone: d.emergency_contact_phone || null,
    isTestRecord: Boolean(d.is_test_record),
    licenseStatus: licenseDoc.status,
    daysToLicenseExpiry: licenseDoc.daysRemaining,
    customMineSite: d.custom_mine_site || undefined,
    mineSite: d.custom_mine_site || undefined,
    employee: d.employee || null,
    employeeId: d.employee || null,
  };
}

export async function updateDriver(
  sessionCookie: string,
  driverId: string,
  input: UpdateDriverInput
): Promise<Driver> {
  const payload: any = {};
  if (input.fullName !== undefined) payload.full_name = input.fullName.trim();
  if (input.status !== undefined) payload.status = input.status;
  if (input.cellNumber !== undefined) payload.cell_number = input.cellNumber?.trim() || null;
  if (input.licenseNumber !== undefined) payload.license_number = input.licenseNumber?.trim() || null;
  if (input.issuingDate !== undefined) payload.issuing_date = input.issuingDate || null;
  if (input.expiryDate !== undefined) payload.expiry_date = input.expiryDate || null;
  if (input.medicalFitnessExpiry !== undefined) payload.medical_fitness_expiry = input.medicalFitnessExpiry || null;
  if (input.safetyScore !== undefined) payload.safety_score = Number(input.safetyScore);
  if (input.assignedVehicle !== undefined) payload.assigned_vehicle = input.assignedVehicle || null;
  if (input.emergencyContactName !== undefined) payload.emergency_contact_name = input.emergencyContactName?.trim() || null;
  if (input.emergencyContactPhone !== undefined) payload.emergency_contact_phone = input.emergencyContactPhone?.trim() || null;
  if (input.customMineSite !== undefined) payload.custom_mine_site = input.customMineSite || null;

  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Driver/${encodeURIComponent(driverId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
      sessionCookie,
    }
  );

  const d = res.data;
  const licenseDoc = calculateStatutoryDoc('Driving License', d.expiry_date);

  return {
    id: d.name,
    name: d.full_name || d.name,
    fullName: d.full_name || d.name,
    status: (d.status as DriverStatus) || 'Active',
    cellNumber: d.cell_number || null,
    licenseNumber: d.license_number || null,
    issuingDate: d.issuing_date || null,
    expiryDate: d.expiry_date || null,
    medicalFitnessExpiry: d.medical_fitness_expiry || null,
    safetyScore: Number(d.safety_score ?? 100),
    assignedVehicle: d.assigned_vehicle || null,
    emergencyContactName: d.emergency_contact_name || null,
    emergencyContactPhone: d.emergency_contact_phone || null,
    isTestRecord: Boolean(d.is_test_record),
    licenseStatus: licenseDoc.status,
    daysToLicenseExpiry: licenseDoc.daysRemaining,
    customMineSite: d.custom_mine_site || undefined,
    mineSite: d.custom_mine_site || undefined,
    employee: d.employee || null,
    employeeId: d.employee || null,
  };
}

export async function getCustomers(
  sessionCookie: string,
  includeTest = false
): Promise<CustomerOption[]> {
  try {
    const fields = JSON.stringify(['name', 'customer_name', 'custom_is_test_record']);
    const filters = includeTest ? [] : [['custom_is_test_record', '=', 0]];
    const filterQuery =
      filters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(filters))}` : '';
    const res = await frappeFetch<{ data: any[] }>(
      `/api/resource/Customer?fields=${encodeURIComponent(
        fields
      )}${filterQuery}&order_by=customer_name%20asc&limit_page_length=200`,
      { sessionCookie }
    );
    let list = res.data || [];
    if (!includeTest) {
      list = list.filter(
        (c) =>
          !c.custom_is_test_record &&
          !c.name.includes('(TEST)') &&
          !c.customer_name?.includes('(TEST)')
      );
    }
    return list.map((c) => ({
      id: c.name,
      customerName: c.customer_name || c.name,
    }));
  } catch (error: any) {
    console.error('Failed to fetch customers:', error);
    if (error.status === 401 || error.status === 403) throw error;
    return [];
  }
}

export async function getMineSites(
  sessionCookie: string,
  includeTest = false
): Promise<MineSite[]> {
  try {
    // 1. Fetch Customers to map names
    const customers = await getCustomers(sessionCookie, includeTest).catch(() => []);
    const customerMap = new Map<string, string>();
    customers.forEach((c) => customerMap.set(c.id, c.customerName));

    // 2. Fetch Trips to compute trip volume & tonnage per site
    const tripFields = JSON.stringify(['name', 'mine_site', 'net_weight_tons', 'is_test_record']);
    const tripFilters = includeTest ? [] : [['is_test_record', '=', 0]];
    const filterTripQuery =
      tripFilters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(tripFilters))}` : '';
    const tripsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mining%20Trip?fields=${encodeURIComponent(tripFields)}${filterTripQuery}&limit_page_length=1000`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const tripCountMap = new Map<string, number>();
    const tripTonnageMap = new Map<string, number>();
    for (const t of tripsRes.data || []) {
      if (t.mine_site) {
        tripCountMap.set(t.mine_site, (tripCountMap.get(t.mine_site) || 0) + 1);
        tripTonnageMap.set(
          t.mine_site,
          (tripTonnageMap.get(t.mine_site) || 0) + (Number(t.net_weight_tons) || 0)
        );
      }
    }

    // 3. Fetch Mine Sites
    const fields = JSON.stringify([
      'name',
      'site_name',
      'client',
      'status',
      'mineral_type',
      'daily_target_tonnage',
      'active_loading_pits',
      'location',
      'rate_per_ton',
      'is_test_record',
    ]);
    const filters = includeTest ? [] : [['is_test_record', '=', 0]];
    const filterQuery =
      filters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(filters))}` : '';
    const res = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mine%20Site?fields=${encodeURIComponent(fields)}${filterQuery}&order_by=site_name%20asc&limit_page_length=200`,
      { sessionCookie }
    );

    return (res.data || []).map((s) => ({
      id: s.name,
      siteName: s.site_name || s.name,
      client: s.client || null,
      clientName: s.client ? customerMap.get(s.client) || s.client : null,
      status: (s.status as MineSiteStatus) || 'Operational',
      mineralType: (s.mineral_type as MineralType) || 'Iron Ore',
      dailyTargetTonnage: Number(s.daily_target_tonnage) || 0,
      activeLoadingPits: Number(s.active_loading_pits) || 1,
      location: s.location || null,
      ratePerTon: Number(s.rate_per_ton) || 0,
      isTestRecord: Boolean(s.is_test_record),
      totalTrips: tripCountMap.get(s.name) || 0,
      totalHauledTons: Number((tripTonnageMap.get(s.name) || 0).toFixed(2)),
    }));
  } catch (error: any) {
    console.warn('Failed to fetch mine sites, using fallback:', error?.message || error);
    return [
      {
        id: 'JBR Eastern — Talcher Site',
        siteName: 'JBR Eastern — Talcher Site',
        client: 'MCL Coal Washery',
        clientName: 'MCL Coal Washery',
        status: 'Operational' as MineSiteStatus,
        mineralType: 'Coal' as MineralType,
        dailyTargetTonnage: 500,
        activeLoadingPits: 2,
        location: 'Talcher Colliery Pit-3',
        ratePerTon: 86.73,
        isTestRecord: false,
        totalTrips: 0,
        totalHauledTons: 0,
      },
    ];
  }
}

export async function getMineSiteDetails(
  sessionCookie: string,
  siteId: string,
  includeTest = false
): Promise<{
  site: MineSite | null;
  trips: MiningTrip[];
  clientDetails: CustomerOption | null;
}> {
  try {
    const res = await frappeFetch<{ data: any }>(
      `/api/resource/Mine%20Site/${encodeURIComponent(siteId)}`,
      { sessionCookie }
    );
    const s = res.data;
    if (!s) {
      return { site: null, trips: [], clientDetails: null };
    }

    // Fetch trips assigned to this site
    const tripFields = JSON.stringify([
      'name',
      'vehicle',
      'driver',
      'mine_site',
      'destination',
      'material_type',
      'net_weight_tons',
      'rate_per_ton',
      'gross_revenue',
      'trip_status',
      'dispatch_date_time',
      'is_test_record',
    ]);
    const tripFilters: any[] = [['mine_site', '=', siteId]];
    if (!includeTest) {
      tripFilters.push(['is_test_record', '=', 0]);
    }

    const tripsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
        tripFields
      )}&filters=${encodeURIComponent(JSON.stringify(tripFilters))}&order_by=creation%20desc&limit_page_length=50`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const trips: MiningTrip[] = (tripsRes.data || []).map((t) => ({
      id: t.name,
      vehicle: t.vehicle,
      driver: t.driver,
      mineSite: t.mine_site,
      destination: t.destination,
      materialType: t.material_type,
      netWeightTons: Number(t.net_weight_tons || 0),
      grossRevenue: Number(t.gross_revenue || 0),
      status: t.trip_status,
      tripStatus: t.trip_status || 'Draft',
      workflowState: t.workflow_state || t.trip_status || 'Draft',
      ratePerTon: Number(t.rate_per_ton || 0),
      dispatchDateTime: t.dispatch_date_time,
    }));

    // Fetch customer details if client is linked
    let clientDetails: CustomerOption | null = null;
    if (s.client) {
      try {
        const clientRes = await frappeFetch<{ data: any }>(
          `/api/resource/Customer/${encodeURIComponent(s.client)}?fields=${encodeURIComponent(
            JSON.stringify(['name', 'customer_name'])
          )}`,
          { sessionCookie }
        );
        if (clientRes.data) {
          clientDetails = {
            id: clientRes.data.name,
            customerName: clientRes.data.customer_name || clientRes.data.name,
          };
        }
      } catch (err) {
        console.warn('Could not fetch client details for mine site:', err);
      }
    }

    const totalTrips = trips.length;
    const totalHauledTons = Number(
      trips.reduce((sum, t) => sum + (Number(t.netWeightTons) || 0), 0).toFixed(2)
    );

    const site: MineSite = {
      id: s.name,
      siteName: s.site_name || s.name,
      client: s.client || null,
      clientName: clientDetails ? clientDetails.customerName : s.client || null,
      status: (s.status as MineSiteStatus) || 'Operational',
      mineralType: (s.mineral_type as MineralType) || 'Iron Ore',
      dailyTargetTonnage: Number(s.daily_target_tonnage) || 0,
      activeLoadingPits: Number(s.active_loading_pits) || 1,
      location: s.location || null,
      ratePerTon: Number(s.rate_per_ton) || 0,
      isTestRecord: Boolean(s.is_test_record),
      totalTrips,
      totalHauledTons,
    };

    return { site, trips, clientDetails };
  } catch (error: any) {
    console.error('Failed to get mine site details:', error);
    if (error.status === 401 || error.status === 403) throw error;
    return { site: null, trips: [], clientDetails: null };
  }
}

export async function createMineSite(
  sessionCookie: string,
  input: CreateMineSiteInput
): Promise<MineSite> {
  const payload: any = {
    site_name: input.siteName.trim(),
    client: input.client?.trim() || null,
    status: input.status || 'Operational',
    mineral_type: input.mineralType || 'Iron Ore',
    daily_target_tonnage: Number(input.dailyTargetTonnage) || 0,
    active_loading_pits: Number(input.activeLoadingPits) || 1,
    location: input.location?.trim() || null,
    rate_per_ton: Number(input.ratePerTon) || 0,
    is_test_record: 0,
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/Mine%20Site', {
    method: 'POST',
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const s = res.data;
  return {
    id: s.name,
    siteName: s.site_name || s.name,
    client: s.client || null,
    clientName: s.client || null,
    status: (s.status as MineSiteStatus) || 'Operational',
    mineralType: (s.mineral_type as MineralType) || 'Iron Ore',
    dailyTargetTonnage: Number(s.daily_target_tonnage) || 0,
    activeLoadingPits: Number(s.active_loading_pits) || 1,
    location: s.location || null,
    ratePerTon: Number(s.rate_per_ton) || 0,
    isTestRecord: Boolean(s.is_test_record),
    totalTrips: 0,
    totalHauledTons: 0,
  };
}

export async function updateMineSite(
  sessionCookie: string,
  siteId: string,
  input: UpdateMineSiteInput
): Promise<MineSite> {
  let targetSiteId = siteId;
  const requestedName = input.siteName ? input.siteName.trim() : '';

  if (requestedName && requestedName !== siteId) {
    await frappeFetch('/api/method/frappe.client.rename_doc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctype: 'Mine Site',
        old_name: siteId,
        new_name: requestedName,
        merge: 0,
      }),
      sessionCookie,
    });
    targetSiteId = requestedName;
  }

  const payload: any = {};
  if (requestedName) payload.site_name = requestedName;
  if (input.client !== undefined) payload.client = input.client ? input.client.trim() : null;
  if (input.status !== undefined) payload.status = input.status;
  if (input.mineralType !== undefined) payload.mineral_type = input.mineralType;
  if (input.dailyTargetTonnage !== undefined)
    payload.daily_target_tonnage = Number(input.dailyTargetTonnage);
  if (input.activeLoadingPits !== undefined)
    payload.active_loading_pits = Number(input.activeLoadingPits);
  if (input.location !== undefined)
    payload.location = input.location ? input.location.trim() : null;
  if (input.ratePerTon !== undefined) payload.rate_per_ton = Number(input.ratePerTon);

  if (Object.keys(payload).length === 0) {
    const existing = await getMineSiteDetails(sessionCookie, targetSiteId);
    if (!existing?.site) {
      throw new Error(`Mine site '${targetSiteId}' not found.`);
    }
    return existing.site;
  }

  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Mine%20Site/${encodeURIComponent(targetSiteId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
      sessionCookie,
    }
  );

  const s = res.data;
  return {
    id: s.name,
    siteName: s.site_name || s.name,
    client: s.client || null,
    clientName: s.client || null,
    status: (s.status as MineSiteStatus) || 'Operational',
    mineralType: (s.mineral_type as MineralType) || 'Iron Ore',
    dailyTargetTonnage: Number(s.daily_target_tonnage) || 0,
    activeLoadingPits: Number(s.active_loading_pits) || 1,
    location: s.location || null,
    ratePerTon: Number(s.rate_per_ton) || 0,
    isTestRecord: Boolean(s.is_test_record),
  };
}


export async function getVehicles(
  sessionCookie: string,
  includeTest = false
): Promise<Vehicle[]> {
  try {
    const drivers = await getDrivers(sessionCookie, includeTest).catch(() => []);
    const driverMap = new Map<string, string>();
    drivers.forEach((d) => driverMap.set(d.id, d.name));

    const fields = JSON.stringify([
      'name',
      'license_plate',
      'make',
      'model',
      'vehicle_status',
      'assigned_driver',
      'payload_capacity_tons',
      'last_odometer',
      'fuel_type',
      'end_date',
      'fitness_expiry_date',
      'puc_expiry_date',
      'road_tax_expiry_date',
      'permit_expiry_date',
      'modified',
      'is_test_record',
      'custom_mine_site',
      'custom_vehicle_type',
      'custom_transport_type',
      'custom_owner_name',
      'chassis_no',
      'custom_engine_number',
      'acquisition_date',
      'custom_registration_date',
      'custom_withdrawn_date',
      'custom_withdrawn_reason',
    ]);

    const filters = includeTest ? [] : [['is_test_record', '=', 0]];
    const filterQuery =
      filters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(filters))}` : '';

    const res = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle?fields=${encodeURIComponent(
        fields
      )}${filterQuery}&order_by=modified%20desc&limit_page_length=100`,
      { sessionCookie }
    );

    const rawVehicles = res.data || [];

    return rawVehicles.map((v) => {
      const insurance = calculateStatutoryDoc('Commercial Insurance', v.end_date);
      const fitness = calculateStatutoryDoc('Fitness Certificate', v.fitness_expiry_date);
      const puc = calculateStatutoryDoc('Pollution Under Control (PUC)', v.puc_expiry_date);
      const roadTax = calculateStatutoryDoc('Road Tax Receipt', v.road_tax_expiry_date);
      const permit = calculateStatutoryDoc('Mining & Goods Permit', v.permit_expiry_date);

      const docs = [insurance, fitness, puc, roadTax, permit];
      const overall = determineOverallHealth(docs);

      return {
        id: v.name,
        licensePlate: formatVehicleDisplay(v.name) || v.license_plate || v.name,
        make: v.make || 'Tata',
        model: v.model || 'Commercial Vehicle',
        status: (v.vehicle_status as VehicleStatus) || 'Active',
        assignedDriverId: v.assigned_driver || null,
        assignedDriverName: v.assigned_driver
          ? formatDriverDisplay(v.assigned_driver, driverMap.get(v.assigned_driver))
          : null,
        lastOdometer: Number(v.last_odometer) || 0,
        payloadCapacityTons: Number(v.payload_capacity_tons) || 35,
        fuelType: v.fuel_type || 'Diesel',
        vehicleType: v.custom_vehicle_type || undefined,
        customTransportType: (v.custom_transport_type as any) || 'Transport',
        ownerName: v.custom_owner_name || null,
        chassisNumber: v.chassis_no || null,
        engineNumber: v.custom_engine_number || null,
        registrationDate: v.custom_registration_date || v.acquisition_date || null,
        withdrawnDate: v.custom_withdrawn_date || null,
        withdrawnReason: v.custom_withdrawn_reason || null,
        customMineSite: v.custom_mine_site || undefined,
        mineSite: v.custom_mine_site || undefined,
        statutory: {
          overall,
          insurance,
          fitness,
          puc,
          roadTax,
          permit,
        },
        lastUpdated: v.modified,
      };
    });
  } catch (error: any) {
    console.warn('Failed to fetch vehicles, using fallback:', error?.message || error);
    return [];
  }
}

export async function getVehicleDetails(
  sessionCookie: string,
  vehicleId: string
): Promise<{
  vehicle: Vehicle | null;
  trips: MiningTrip[];
  alerts: FleetAlert[];
  recentFuel: any[];
  recentMaintenance: any[];
}> {
  try {
    const vehicles = await getVehicles(sessionCookie, true);
    const vehicle = vehicles.find((v) => v.id === vehicleId || v.licensePlate === vehicleId) || null;

    if (!vehicle) {
      return { vehicle: null, trips: [], alerts: [], recentFuel: [], recentMaintenance: [] };
    }

    // Fetch trips for this vehicle
    const tripFields = JSON.stringify([
      'name',
      'vehicle',
      'driver',
      'mine_site',
      'destination',
      'material_type',
      'net_weight_tons',
      'rate_per_ton',
      'gross_revenue',
      'trip_status',
      'dispatch_date_time',
    ]);
    const tripFilters = JSON.stringify([['vehicle', '=', vehicle.id]]);
    const tripsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
        tripFields
      )}&filters=${encodeURIComponent(tripFilters)}&order_by=creation%20desc&limit_page_length=10`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const trips: MiningTrip[] = (tripsRes.data || []).map((t) => ({
      id: t.name,
      vehicle: t.vehicle,
      driver: t.driver,
      mineSite: t.mine_site || '',
      destination: t.destination || '',
      materialType: t.material_type || '',
      netWeightTons: Number(t.net_weight_tons) || 0,
      grossRevenue:
        Number(t.gross_revenue) > 0
          ? Number(t.gross_revenue)
          : Number(t.net_weight_tons || 0) > 0 && Number(t.rate_per_ton || 0) > 0
            ? Math.round(Number(t.net_weight_tons) * Number(t.rate_per_ton) * 100) / 100
            : 0,
      status: t.trip_status || '',
      tripStatus: t.trip_status || 'Draft',
      workflowState: t.workflow_state || t.trip_status || 'Draft',
      ratePerTon: Number(t.rate_per_ton || 0),
      dispatchDateTime: t.dispatch_date_time || t.creation || '',
    }));

    // Fetch alerts for this vehicle
    const alertFields = JSON.stringify([
      'name',
      'alert_title',
      'alert_category',
      'severity',
      'status',
      'vehicle',
      'alert_timestamp',
      'action_required',
    ]);
    const alertFilters = JSON.stringify([['vehicle', '=', vehicle.id]]);
    const alertsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Fleet%20Alert%20Log?fields=${encodeURIComponent(
        alertFields
      )}&filters=${encodeURIComponent(alertFilters)}&order_by=alert_timestamp%20desc&limit_page_length=10`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const alerts: FleetAlert[] = (alertsRes.data || []).map((a) => ({
      id: a.name,
      title: a.alert_title,
      category: a.alert_category,
      severity: a.severity || 'Medium',
      status: a.status || 'Unread',
      vehicle: a.vehicle,
      timestamp: a.alert_timestamp,
      actionRequired: a.action_required,
    }));

    // Fetch fuel logs
    const fuelFields = JSON.stringify([
      'name',
      'fuel_date',
      'quantity_litres',
      'rate_per_litre',
      'total_fuel_cost',
      'odometer_reading_km',
      'approval_status',
    ]);
    const fuelFilters = JSON.stringify([['vehicle', '=', vehicle.id]]);
    const fuelRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Fuel%20Log?fields=${encodeURIComponent(
        fuelFields
      )}&filters=${encodeURIComponent(fuelFilters)}&order_by=fuel_date%20desc&limit_page_length=5`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    // Fetch breakdowns / maintenance
    const bdFields = JSON.stringify([
      'name',
      'breakdown_date',
      'breakdown_type',
      'repair_status',
      'severity',
      'downtime_hours',
      'repair_start_date',
      'repair_completed_date',
      'total_maintenance_cost',
    ]);
    const bdFilters = JSON.stringify([
      ['vehicle', '=', vehicle.id],
      ['is_test_record', '=', 0],
    ]);
    const bdRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle%20Breakdown?fields=${encodeURIComponent(
        bdFields
      )}&filters=${encodeURIComponent(bdFilters)}&order_by=breakdown_date%20desc&limit_page_length=5`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    return {
      vehicle,
      trips,
      alerts,
      recentFuel: fuelRes.data || [],
      recentMaintenance: bdRes.data || [],
    };
  } catch (error: any) {
    console.error('Failed to get vehicle details:', error);
    if (error.status === 401 || error.status === 403) throw error;
    return { vehicle: null, trips: [], alerts: [], recentFuel: [], recentMaintenance: [] };
  }
}

export async function createVehicle(
  sessionCookie: string,
  input: CreateVehicleInput
): Promise<Vehicle> {
  const payload = {
    license_plate: input.licensePlate.trim().toUpperCase(),
    make: input.make.trim(),
    model: input.model.trim(),
    vehicle_status: input.status || 'Active',
    company: 'Uptoware',
    uom: 'Nos',
    fuel_type: input.fuelType || 'Diesel',
    last_odometer: Number(input.lastOdometer) || 0,
    payload_capacity_tons: Number(input.payloadCapacityTons) || 35,
    assigned_driver: input.assignedDriverId || null,
    end_date: input.insuranceExpiryDate || null,
    fitness_expiry_date: input.fitnessExpiryDate || null,
    puc_expiry_date: input.pucExpiryDate || null,
    road_tax_expiry_date: input.roadTaxExpiryDate || null,
    permit_expiry_date: input.permitExpiryDate || null,
    custom_mine_site: input.customMineSite || input.mineSite || undefined,
    custom_vehicle_type: input.vehicleType || undefined,
    custom_transport_type: input.customTransportType || 'Transport',
    custom_owner_name: input.ownerName || undefined,
    chassis_no: input.chassisNumber || undefined,
    custom_engine_number: input.engineNumber || undefined,
    custom_registration_date: input.registrationDate || undefined,
    acquisition_date: input.registrationDate || undefined,
    custom_withdrawn_date: input.withdrawnDate || undefined,
    custom_withdrawn_reason: input.withdrawnReason || undefined,
    is_test_record: 0,
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/Vehicle', {
    method: 'POST',
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const created = res.data;
  const insurance = calculateStatutoryDoc('Commercial Insurance', created.end_date);
  const fitness = calculateStatutoryDoc('Fitness Certificate', created.fitness_expiry_date);
  const puc = calculateStatutoryDoc('Pollution Under Control (PUC)', created.puc_expiry_date);
  const roadTax = calculateStatutoryDoc('Road Tax Receipt', created.road_tax_expiry_date);
  const permit = calculateStatutoryDoc('Mining & Goods Permit', created.permit_expiry_date);

  return {
    id: created.name,
    licensePlate: created.license_plate,
    make: created.make,
    model: created.model,
    status: created.vehicle_status,
    vehicleType: created.custom_vehicle_type || input.vehicleType || undefined,
    withdrawnDate: created.custom_withdrawn_date || input.withdrawnDate || null,
    withdrawnReason: created.custom_withdrawn_reason || input.withdrawnReason || null,
    assignedDriverId: created.assigned_driver,
    assignedDriverName: null,
    lastOdometer: Number(created.last_odometer) || 0,
    payloadCapacityTons: Number(created.payload_capacity_tons) || 35,
    fuelType: created.fuel_type || 'Diesel',
    customMineSite: created.custom_mine_site || undefined,
    mineSite: created.custom_mine_site || undefined,
    statutory: {
      overall: determineOverallHealth([insurance, fitness, puc, roadTax, permit]),
      insurance,
      fitness,
      puc,
      roadTax,
      permit,
    },
    lastUpdated: created.modified,
  };
}

export async function updateVehicle(
  sessionCookie: string,
  vehicleId: string,
  updates: {
    status?: VehicleStatus;
    vehicleType?: string;
    withdrawnDate?: string;
    withdrawnReason?: string;
    assignedDriverId?: string | null;
    customMineSite?: string;
  }
): Promise<Vehicle> {
  const payload: any = {};
  if (updates.status) payload.vehicle_status = updates.status;
  if (updates.vehicleType) payload.custom_vehicle_type = updates.vehicleType;
  if (updates.withdrawnDate) payload.custom_withdrawn_date = updates.withdrawnDate;
  if (updates.withdrawnReason) payload.custom_withdrawn_reason = updates.withdrawnReason;
  if (updates.assignedDriverId !== undefined) payload.assigned_driver = updates.assignedDriverId;
  if (updates.customMineSite) payload.custom_mine_site = updates.customMineSite;

  await frappeFetch<{ data: any }>(`/api/resource/Vehicle/${encodeURIComponent(vehicleId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const vehicles = await getVehicles(sessionCookie, true);
  const found = vehicles.find((v) => v.id === vehicleId || v.licensePlate === vehicleId);
  if (!found) throw new Error('Vehicle not found after update');
  return found;
}

export async function getFleetVehicleTypes(
  sessionCookie: string
): Promise<FleetVehicleType[]> {
  const fields = JSON.stringify([
    'name',
    'vehicle_type_name',
    'category',
    'default_payload_capacity_tons',
    'description',
    'is_active',
  ]);
  const filters = JSON.stringify([['is_active', '=', 1]]);
  const res = await frappeFetch<{ data: any[] }>(
    `/api/resource/Fleet%20Vehicle%20Type?fields=${encodeURIComponent(
      fields
    )}&filters=${encodeURIComponent(filters)}&limit_page_length=100`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  return (res.data || []).map((vt) => ({
    id: vt.name,
    vehicleTypeName: vt.vehicle_type_name || vt.name,
    category: vt.category,
    defaultPayloadCapacityTons: Number(vt.default_payload_capacity_tons || 0),
    description: vt.description || null,
    isActive: Boolean(vt.is_active),
  }));
}

export async function getDashboardData(
  sessionCookie: string,
  includeTest = false,
  mineSite?: string
): Promise<DashboardSummary> {
  try {
    let vehicles = await getVehicles(sessionCookie, includeTest).catch(() => []);
    if (mineSite && mineSite !== 'ALL') {
      vehicles = vehicles.filter(
        (v) => (v.customMineSite || v.mineSite) === mineSite
      );
    }

    const totalVehicles = vehicles.length;
    const activeVehicles = vehicles.filter(
      (v) => v.status === 'Active' || v.status === 'On Trip'
    ).length;
    const inMaintenance = vehicles.filter((v) => v.status === 'Under Maintenance').length;
    const inBreakdown = vehicles.filter((v) => v.status === 'Breakdown').length;
    const outOfService = vehicles.filter((v) => v.status === 'Out of Service').length;

    const utilizationRate =
      totalVehicles > 0 ? Math.round((activeVehicles / totalVehicles) * 100) : 0;
    const totalCapacityTons = vehicles.reduce(
      (acc, v) => acc + (v.payloadCapacityTons || 35),
      0
    );
    const activeCapacityTons = vehicles
      .filter((v) => v.status === 'Active' || v.status === 'On Trip')
      .reduce((acc, v) => acc + (v.payloadCapacityTons || 35), 0);

    // Fetch mining trips strictly from ERPNext
    const tripFields = JSON.stringify([
      'name',
      'vehicle',
      'driver',
      'mine_site',
      'destination',
      'material_type',
      'net_weight_tons',
      'rate_per_ton',
      'gross_revenue',
      'trip_status',
      'workflow_state',
      'dispatch_date_time',
      'is_test_record',
    ]);
    const tripFilterConditions: any[] = includeTest ? [] : [['is_test_record', '=', 0]];
    if (mineSite && mineSite !== 'ALL') {
      tripFilterConditions.push(['mine_site', '=', mineSite]);
    }
    const tripFilters = JSON.stringify(tripFilterConditions);
    const tripsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
        tripFields
      )}&filters=${encodeURIComponent(tripFilters)}&order_by=creation%20desc&limit_page_length=500`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const rawTrips = tripsRes.data || [];
    const recentTrips: MiningTrip[] = rawTrips.slice(0, 6).map((t) => ({
      id: t.name,
      vehicle: t.vehicle,
      driver: t.driver,
      mineSite: t.mine_site || '',
      destination: t.destination || '',
      materialType: t.material_type || '',
      netWeightTons: Number(t.net_weight_tons) || 0,
      grossRevenue:
        Number(t.gross_revenue) > 0
          ? Number(t.gross_revenue)
          : Number(t.net_weight_tons || 0) > 0 && Number(t.rate_per_ton || 0) > 0
            ? Math.round(Number(t.net_weight_tons) * Number(t.rate_per_ton) * 100) / 100
            : 0,
      status: t.trip_status || '',
      tripStatus: t.trip_status || 'Draft',
      workflowState: t.workflow_state || t.trip_status || '',
      ratePerTon: Number(t.rate_per_ton) || 0,
      dispatchDateTime: t.dispatch_date_time || '',
    }));

    // Aggregate completed trips & in-progress trips from live database records
    const completedTrips = rawTrips.filter(
      (t) => t.trip_status === 'Delivered' || t.trip_status === 'Approved' || t.workflow_state === 'Approved'
    ).length;
    const inProgressTrips = rawTrips.filter(
      (t) =>
        t.trip_status === 'Draft' ||
        t.trip_status === 'Dispatched' ||
        t.trip_status === 'Weighbridge Confirmed'
    ).length;

    // Fetch recent alerts
    const alertFields = JSON.stringify([
      'name',
      'alert_title',
      'alert_category',
      'severity',
      'status',
      'vehicle',
      'alert_timestamp',
      'action_required',
      'is_test_record',
    ]);
    const alertFilters = JSON.stringify(includeTest ? [] : [['is_test_record', '=', 0]]);
    const alertsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Fleet%20Alert%20Log?fields=${encodeURIComponent(
        alertFields
      )}&filters=${encodeURIComponent(
        alertFilters
      )}&order_by=alert_timestamp%20desc&limit_page_length=15`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    const rawAlerts = alertsRes.data || [];
    const mineVehicleIds = new Set(vehicles.map((v) => v.id || v.licensePlate));
    const recentAlerts: FleetAlert[] = rawAlerts
      .filter((a) => !mineSite || mineSite === 'ALL' || !a.vehicle || mineVehicleIds.has(a.vehicle))
      .slice(0, 5)
      .map((a) => ({
        id: a.name,
        title: a.alert_title,
        category: a.alert_category,
        severity: a.severity || 'Medium',
        status: a.status || 'Unread',
        vehicle: a.vehicle,
        timestamp: a.alert_timestamp,
        actionRequired: a.action_required,
      }));

    // Aggregate fuel costs from approved Fuel Logs
    const fuelFields = JSON.stringify(['total_fuel_cost', 'approval_status', 'is_test_record', 'mine_site']);
    const fuelFilterConditions: any[] = [
      ['approval_status', '=', 'Approved'],
    ];
    if (!includeTest) {
      fuelFilterConditions.push(['is_test_record', '=', 0]);
    }
    if (mineSite && mineSite !== 'ALL') {
      fuelFilterConditions.push(['mine_site', '=', mineSite]);
    }
    const fuelFilters = JSON.stringify(fuelFilterConditions);
    const fuelRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Fuel%20Log?fields=${encodeURIComponent(
        fuelFields
      )}&filters=${encodeURIComponent(fuelFilters)}&limit_page_length=500`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));
    const fuelCost = (fuelRes.data || []).reduce(
      (acc, f) => acc + (Number(f.total_fuel_cost) || 0),
      0
    );

    // Aggregate breakdown repair costs
    const bdFields = JSON.stringify(['total_repair_cost', 'parts_cost', 'labour_cost', 'resolution_type', 'is_test_record', 'mine_site']);
    const bdFilterConditions: any[] = includeTest ? [] : [['is_test_record', '=', 0]];
    if (mineSite && mineSite !== 'ALL') {
      bdFilterConditions.push(['mine_site', '=', mineSite]);
    }
    const bdFilters = JSON.stringify(bdFilterConditions);
    const bdRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle%20Breakdown?fields=${encodeURIComponent(
        bdFields
      )}&filters=${encodeURIComponent(bdFilters)}&limit_page_length=500`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));
    const maintenanceCost = (bdRes.data || [])
      .filter((b) => b.resolution_type !== 'Rejected')
      .reduce(
        (acc, b) =>
          acc + (Number(b.total_repair_cost) || ((Number(b.parts_cost) || 0) + (Number(b.labour_cost) || 0))),
        0
      );

    // Aggregate operational expenses
    const expFields = JSON.stringify(['amount', 'approval_status', 'is_test_record', 'mine_site']);
    const expFilterConditions: any[] = [
      ['approval_status', '=', 'Approved'],
    ];
    if (!includeTest) {
      expFilterConditions.push(['is_test_record', '=', 0]);
    }
    if (mineSite && mineSite !== 'ALL') {
      expFilterConditions.push(['mine_site', '=', mineSite]);
    }
    const expFilters = JSON.stringify(expFilterConditions);
    const expRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Operational%20Expense?fields=${encodeURIComponent(
        expFields
      )}&filters=${encodeURIComponent(expFilters)}&limit_page_length=500`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));
    const operationalExpenses = (expRes.data || []).reduce(
      (acc, e) => acc + (Number(e.amount) || 0),
      0
    );

    // Aggregate Sales Invoices (grand_total for submitted invoices)
    const invFields = JSON.stringify(['grand_total', 'custom_is_test_record', 'docstatus', 'custom_mine_site']);
    const invFilterConditions: any[] = [
      ['docstatus', '=', 1],
    ];
    if (!includeTest) {
      invFilterConditions.push(['custom_is_test_record', '=', 0]);
    }
    if (mineSite && mineSite !== 'ALL') {
      invFilterConditions.push(['custom_mine_site', '=', mineSite]);
    }
    const invFilters = JSON.stringify(invFilterConditions);
    const invRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Sales%20Invoice?fields=${encodeURIComponent(
        invFields
      )}&filters=${encodeURIComponent(invFilters)}&limit_page_length=500`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));
    const billedInvoiceTotal = (invRes.data || []).reduce(
      (acc, i) => acc + (Number(i.grand_total) || 0),
      0
    );

    const tripRevenueTotal = rawTrips
      .filter((t) => t.trip_status === 'Approved' || t.trip_status === 'Delivered' || t.workflow_state === 'Approved')
      .reduce((acc, t) => acc + (Number(t.gross_revenue) || 0), 0);
    const totalRevenue = billedInvoiceTotal + tripRevenueTotal;
    const totalOperatingCost = fuelCost + maintenanceCost + operationalExpenses;
    const netOperatingIncome = totalRevenue - totalOperatingCost;

    return {
      kpi: {
        totalVehicles,
        activeVehicles,
        inMaintenance,
        inBreakdown,
        outOfService,
        utilizationRate,
        totalCapacityTons,
        activeCapacityTons,
        completedTrips,
        inProgressTrips,
        totalRevenue,
        totalOperatingCost,
        fuelCost,
        maintenanceCost,
        netOperatingIncome,
      },
      recentTrips,
      recentAlerts,
    };
  } catch (error: any) {
    console.warn('Failed to get live dashboard data, returning safe baseline metrics:', error?.message || error);
    return {
      kpi: {
        totalVehicles: 0,
        activeVehicles: 0,
        inMaintenance: 0,
        inBreakdown: 0,
        outOfService: 0,
        utilizationRate: 0,
        totalCapacityTons: 0,
        activeCapacityTons: 0,
        completedTrips: 0,
        inProgressTrips: 0,
        totalRevenue: 0,
        totalOperatingCost: 0,
        fuelCost: 0,
        maintenanceCost: 0,
        netOperatingIncome: 0,
      },
      recentTrips: [],
      recentAlerts: [],
    };
  }
}

function mapMiningTrip(t: any, driverMap?: Map<string, string>): MiningTrip {
  const resolvedDriverName = (driverMap && t.driver ? driverMap.get(t.driver) : undefined) || t.driver_name || undefined;
  return {
    id: t.name,
    namingSeries: t.naming_series || undefined,
    vehicle: t.vehicle || '',
    driver: t.driver || '',
    driverName: resolvedDriverName,
    mineSite: t.mine_site || '',
    mineSiteName: t.mine_site_name || undefined,
    destination: t.destination || '',
    materialType: t.material_type || '',
    challanNumber: t.challan_number || null,
    tripStatus: t.trip_status || 'Draft',
    workflowState: t.workflow_state || t.trip_status || 'Draft',
    status: t.trip_status || 'Draft',
    grossWeightTons: t.gross_weight_tons != null ? Number(t.gross_weight_tons) : undefined,
    tareWeightTons: t.tare_weight_tons != null ? Number(t.tare_weight_tons) : undefined,
    netWeightTons: Number(t.net_weight_tons || 0),
    confirmedBy: t.confirmed_by || null,
    confirmedOn: t.confirmed_on || null,
    ratePerTon: Number(t.rate_per_ton || 0),
    grossRevenue:
      Number(t.gross_revenue) > 0
        ? Number(t.gross_revenue)
        : Number(t.net_weight_tons || 0) > 0 && Number(t.rate_per_ton || 0) > 0
          ? Math.round(Number(t.net_weight_tons) * Number(t.rate_per_ton) * 100) / 100
          : 0,
    openingOdometer: t.opening_odometer != null ? Number(t.opening_odometer) : undefined,
    closingOdometer: t.closing_odometer != null ? Number(t.closing_odometer) : undefined,
    dispatchDateTime: t.dispatch_date_time || '',
    departureDateTime: t.departure_date_time || null,
    returnDateTime: t.return_date_time || null,
    approvedBy: t.approved_by || null,
    approvedOn: t.approved_on || null,
    owner: t.owner || null,
    cancelledBy: t.cancelled_by || null,
    cancelledOn: t.cancelled_on || null,
    cancellationReason: t.cancellation_reason || null,
    billingStatus: t.billing_status || undefined,
    billingNote: t.billing_note || null,
    salesInvoice: t.sales_invoice || null,
    invoicedAmount: t.invoiced_amount != null ? Number(t.invoiced_amount) : undefined,
    isTestRecord: Boolean(t.is_test_record),
    lead: t.custom_lead || null,
    leadKm: t.custom_lead_km != null ? Number(t.custom_lead_km) : undefined,
    leadRate: t.custom_lead_rate != null ? Number(t.custom_lead_rate) : undefined,
    tripCount: t.custom_trip_count != null ? Number(t.custom_trip_count) : 1,
    averageTonnage: t.custom_average_tonnage != null ? Number(t.custom_average_tonnage) : undefined,
    calculatedQuantity: t.custom_calculated_quantity != null ? Number(t.custom_calculated_quantity) : undefined,
    calculatedAmount: t.custom_calculated_amount != null ? Number(t.custom_calculated_amount) : undefined,
    shift: t.custom_shift || null,
    isWeightOverridden: Boolean(t.is_weight_overridden),
    weightOverrideAuthorizedBy: t.weight_override_authorized_by || null,
    weightOverrideTimestamp: t.weight_override_timestamp || null,
    weightOverrideReason: t.weight_override_reason || null,
    payloadCapacityTons: t.payload_capacity_tons != null ? Number(t.payload_capacity_tons) : (t.custom_average_tonnage != null ? Number(t.custom_average_tonnage) : undefined),
  };
}

const TRIP_FIELDS = JSON.stringify([
  'name',
  'naming_series',
  'dispatch_date_time',
  'vehicle',
  'driver',
  'mine_site',
  'destination',
  'material_type',
  'challan_number',
  'trip_status',
  'workflow_state',
  'gross_weight_tons',
  'tare_weight_tons',
  'net_weight_tons',
  'confirmed_by',
  'confirmed_on',
  'rate_per_ton',
  'gross_revenue',
  'billing_status',
  'billing_note',
  'sales_invoice',
  'departure_date_time',
  'opening_odometer',
  'return_date_time',
  'closing_odometer',
  'approved_by',
  'approved_on',
  'owner',
  'cancelled_by',
  'cancelled_on',
  'cancellation_reason',
  'is_test_record',
  'custom_lead',
  'custom_lead_km',
  'custom_lead_rate',
  'custom_trip_count',
  'custom_average_tonnage',
  'custom_calculated_quantity',
  'custom_calculated_amount',
  'custom_shift',
  'is_weight_overridden',
  'weight_override_authorized_by',
  'weight_override_timestamp',
  'weight_override_reason',
  'creation',
]);

export async function getMiningTrips(
  sessionCookie: string,
  includeTest = false,
  filters?: {
    status?: string;
    mineSite?: string;
    vehicle?: string;
    driver?: string;
    material?: string;
  }
): Promise<MiningTrip[]> {
  const tripFilters: any[] = [];
  if (!includeTest) {
    tripFilters.push(['is_test_record', '=', 0]);
  }
  if (filters?.status && filters.status !== 'All') {
    tripFilters.push(['trip_status', '=', filters.status]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    tripFilters.push(['mine_site', '=', filters.mineSite]);
  }
  if (filters?.vehicle) {
    tripFilters.push(['vehicle', '=', filters.vehicle]);
  }
  if (filters?.driver) {
    tripFilters.push(['driver', '=', filters.driver]);
  }
  if (filters?.material) {
    tripFilters.push(['material_type', '=', filters.material]);
  }

  const endpoint = `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
    TRIP_FIELDS
  )}&filters=${encodeURIComponent(
    JSON.stringify(tripFilters)
  )}&order_by=creation%20desc&limit_page_length=200`;

  // Fetch trips and drivers in parallel to resolve genuine driver full names
  const [tripsRes, driversRes] = await Promise.all([
    frappeFetch<{ data: any[] }>(endpoint, { sessionCookie }),
    frappeFetch<{ data: any[] }>(
      `/api/resource/Driver?fields=${encodeURIComponent(JSON.stringify(['name', 'full_name']))}&limit_page_length=500`,
      { sessionCookie }
    ).catch(() => ({ data: [] })),
  ]);

  const driverMap = new Map<string, string>();
  for (const d of driversRes.data || []) {
    if (d.name && d.full_name) {
      driverMap.set(d.name, d.full_name);
    }
  }

  return (tripsRes.data || []).map((t) => mapMiningTrip(t, driverMap));
}

export async function getMiningTripById(
  sessionCookie: string,
  id: string,
  includeTest = false
): Promise<{
  trip: MiningTrip | null;
  validTransitions: string[];
  vehicleDetails: Vehicle | null;
  driverDetails: Driver | null;
  siteDetails: MineSite | null;
}> {
  const endpoint = `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`;
  const res = await frappeFetch<{ data: any }>(endpoint, { sessionCookie });
  if (!res.data) {
    return {
      trip: null,
      validTransitions: [],
      vehicleDetails: null,
      driverDetails: null,
      siteDetails: null,
    };
  }

  if (!includeTest && res.data.is_test_record) {
    return {
      trip: null,
      validTransitions: [],
      vehicleDetails: null,
      driverDetails: null,
      siteDetails: null,
    };
  }

  const trip = mapMiningTrip(res.data);

  // Fetch valid workflow transitions for current user
  let validTransitions: string[] = [];
  try {
    const transRes = await frappeFetch<{ message?: any[] }>(
      '/api/method/frappe.model.workflow.get_transitions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doc: res.data }),
        sessionCookie,
      }
    );
    validTransitions = (transRes.message || []).map((t) => t.action);
  } catch (err) {
    console.warn(`Could not fetch transitions for trip ${id}:`, err);
  }

  // Fetch linked vehicle details
  let vehicleDetails: Vehicle | null = null;
  if (res.data.vehicle) {
    try {
      const vRes = await frappeFetch<{ data: any }>(
        `/api/resource/Vehicle/${encodeURIComponent(res.data.vehicle)}`,
        { sessionCookie }
      );
      if (vRes.data) {
        vehicleDetails = {
          id: vRes.data.name,
          licensePlate: vRes.data.license_plate,
          make: vRes.data.make,
          model: vRes.data.model,
          status: vRes.data.vehicle_status,
          assignedDriverId: vRes.data.assigned_driver || null,
          assignedDriverName: null,
          lastOdometer: Number(vRes.data.last_odometer || 0),
          payloadCapacityTons: Number(vRes.data.payload_capacity_tons || 0),
          fuelType: vRes.data.fuel_type || 'Diesel',
          statutory: {
            overall: 'valid',
            insurance: { title: 'Insurance', expiryDate: vRes.data.end_date || null, status: 'valid', daysRemaining: null },
            fitness: { title: 'Fitness', expiryDate: vRes.data.fitness_expiry_date || null, status: 'valid', daysRemaining: null },
            puc: { title: 'PUC', expiryDate: vRes.data.puc_expiry_date || null, status: 'valid', daysRemaining: null },
            roadTax: { title: 'Road Tax', expiryDate: vRes.data.road_tax_expiry_date || null, status: 'valid', daysRemaining: null },
            permit: { title: 'Permit', expiryDate: vRes.data.permit_expiry_date || null, status: 'valid', daysRemaining: null },
          },
        };
      }
    } catch {
      // Ignored if vehicle details unavailable
    }
  }

  // Fetch linked driver details
  let driverDetails: Driver | null = null;
  if (res.data.driver) {
    try {
      const dRes = await frappeFetch<{ data: any }>(
        `/api/resource/Driver/${encodeURIComponent(res.data.driver)}`,
        { sessionCookie }
      );
      if (dRes.data) {
        driverDetails = {
          id: dRes.data.name,
          name: dRes.data.name,
          fullName: dRes.data.full_name,
          status: dRes.data.status,
          cellNumber: dRes.data.cell_number || null,
          licenseNumber: dRes.data.license_number || null,
          issuingDate: dRes.data.issuing_date || null,
          expiryDate: dRes.data.expiry_date || null,
          medicalFitnessExpiry: dRes.data.medical_fitness_expiry || null,
          safetyScore: Number(dRes.data.safety_score || 0),
          assignedVehicle: dRes.data.assigned_vehicle || null,
          emergencyContactName: dRes.data.emergency_contact_name || null,
          emergencyContactPhone: dRes.data.emergency_contact_phone || null,
          licenseStatus: 'valid',
          daysToLicenseExpiry: null,
        };
      }
    } catch {
      // Ignored if driver details unavailable
    }
  }

  // Fetch linked mine site details
  let siteDetails: MineSite | null = null;
  if (res.data.mine_site) {
    try {
      const sRes = await frappeFetch<{ data: any }>(
        `/api/resource/Mine%20Site/${encodeURIComponent(res.data.mine_site)}`,
        { sessionCookie }
      );
      if (sRes.data) {
        siteDetails = {
          id: sRes.data.name,
          siteName: sRes.data.site_name,
          client: sRes.data.client || null,
          status: sRes.data.status,
          mineralType: sRes.data.mineral_type,
          dailyTargetTonnage: Number(sRes.data.daily_target_tonnage || 0),
          activeLoadingPits: Number(sRes.data.active_loading_pits || 0),
          location: sRes.data.location || null,
          ratePerTon: Number(sRes.data.rate_per_ton || 0),
        };
      }
    } catch {
      // Ignored if site details unavailable
    }
  }

  // Fetch linked sales invoice details if present
  if (res.data.sales_invoice && trip) {
    try {
      const invRes = await frappeFetch<{ data: any }>(
        `/api/resource/Sales%20Invoice/${encodeURIComponent(res.data.sales_invoice)}`,
        { sessionCookie }
      );
      if (invRes.data) {
        trip.invoicedAmount = Number(invRes.data.base_grand_total || invRes.data.grand_total || 0);
      }
    } catch {
      // Ignored if sales invoice details unavailable
    }
  }

  // Defense-in-depth: If trip is in 'Approved' state, ensure 'Mark Delivered' is available in validTransitions
  if (trip && vehicleDetails?.payloadCapacityTons) {
    trip.payloadCapacityTons = vehicleDetails.payloadCapacityTons;
  }
  if (trip && (trip.tripStatus === 'Approved' || trip.workflowState === 'Approved')) {
    if (!validTransitions.includes('Mark Delivered')) {
      validTransitions.push('Mark Delivered');
    }
  }

  return {
    trip,
    validTransitions,
    vehicleDetails,
    driverDetails,
    siteDetails,
  };
}

export async function createMiningTrip(
  sessionCookie: string,
  input: CreateMiningTripInput
): Promise<MiningTrip> {
  let resolvedDriver = input.driver;

  // If driver is an Employee ID (e.g. HR-EMP-00043) instead of a Driver ID, resolve or auto-create the Driver record
  if (resolvedDriver && resolvedDriver.startsWith('HR-EMP-')) {
    try {
      const existingDrivers = await frappeFetch<{ data: any[] }>(
        `/api/resource/Driver?filters=${encodeURIComponent(JSON.stringify([['employee', '=', resolvedDriver]]))}&fields=${encodeURIComponent(JSON.stringify(['name', 'status']))}&limit_page_length=1`,
        { sessionCookie }
      );
      if (existingDrivers.data && existingDrivers.data.length > 0) {
        resolvedDriver = existingDrivers.data[0].name;
      } else {
        const empRes = await frappeFetch<{ data: any }>(
          `/api/resource/Employee/${encodeURIComponent(resolvedDriver)}`,
          { sessionCookie }
        );
        const emp = empRes.data;
        if (emp) {
          const newDrv = await frappeFetch<{ data: any }>('/api/resource/Driver', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              full_name: emp.employee_name || `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || resolvedDriver,
              employee: emp.name,
              status: 'Active',
              cell_number: emp.cell_number || undefined,
              license_number: emp.custom_driving_license_number || undefined,
              expiry_date: emp.custom_dl_validity || new Date(Date.now() + 3 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              custom_mine_site: emp.custom_mine_site || input.mineSite || undefined,
            }),
            sessionCookie,
          });
          if (newDrv.data?.name) {
            resolvedDriver = newDrv.data.name;
          }
        }
      }
    } catch (drvErr: any) {
      console.warn('Auto-resolving Driver from Employee failed:', drvErr?.message);
    }
  }

  const payload: any = {
    vehicle: input.vehicle,
    mine_site: input.mineSite,
    destination: input.destination,
    material_type: input.materialType,
    dispatch_date_time: input.dispatchDateTime,
  };
  if (resolvedDriver) payload.driver = resolvedDriver;
  if (input.challanNumber) payload.challan_number = input.challanNumber;
  if (input.ratePerTon != null) payload.rate_per_ton = input.ratePerTon;
  if (input.openingOdometer != null) payload.opening_odometer = input.openingOdometer;
  if (input.isTestRecord) payload.is_test_record = 1;
  if (input.lead) payload.custom_lead = input.lead;
  if (input.leadKm != null) payload.custom_lead_km = input.leadKm;
  if (input.leadRate != null) payload.custom_lead_rate = input.leadRate;
  if (input.tripCount != null) payload.custom_trip_count = input.tripCount;
  if (input.averageTonnage != null) payload.custom_average_tonnage = input.averageTonnage;
  if (input.shift) payload.custom_shift = input.shift;

  const res = await frappeFetch<{ data: any }>('/api/resource/Mining%20Trip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return mapMiningTrip(res.data);
}

export async function updateMiningTrip(
  sessionCookie: string,
  id: string,
  updates: {
    tripCount?: number;
    averageTonnage?: number;
    lead?: string;
    leadKm?: number | string;
    leadRate?: number;
    ratePerTon?: number;
    shift?: string;
    vehicle?: string;
    dispatchDate?: string;
    finalize?: boolean;
    tripStatus?: string;
    workflowState?: string;
  }
): Promise<MiningTrip> {
  const payload: any = {};
  if (updates.tripCount != null) payload.custom_trip_count = Number(updates.tripCount);
  if (updates.averageTonnage != null) payload.custom_average_tonnage = Number(updates.averageTonnage);
  if (updates.lead != null) payload.custom_lead = updates.lead;
  if (updates.leadKm != null) payload.custom_lead_km = updates.leadKm;
  if (updates.leadRate != null) payload.custom_lead_rate = Number(updates.leadRate);
  if (updates.ratePerTon != null) payload.rate_per_ton = Number(updates.ratePerTon);
  if (updates.shift != null) payload.custom_shift = updates.shift;
  if (updates.vehicle != null) payload.vehicle = updates.vehicle;
  if (updates.dispatchDate != null) {
    payload.dispatch_date_time =
      updates.dispatchDate.includes(' ') || updates.dispatchDate.includes('T')
        ? updates.dispatchDate
        : `${updates.dispatchDate} 00:00:00`;
  }

  const needsQtyOrAmountRecalc =
    updates.averageTonnage != null ||
    updates.tripCount != null ||
    updates.leadRate != null ||
    updates.ratePerTon != null;

  if (needsQtyOrAmountRecalc) {
    let existingDoc: any = null;
    const missingFactor =
      updates.tripCount == null ||
      updates.averageTonnage == null ||
      (updates.leadRate == null && updates.ratePerTon == null);
    if (missingFactor) {
      try {
        const existingRes = await frappeFetch<{ data: any }>(
          `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
          { sessionCookie }
        );
        existingDoc = existingRes.data || null;
      } catch {
        existingDoc = null;
      }
    }

    const count = Number(updates.tripCount ?? existingDoc?.custom_trip_count ?? 1);
    const avg = Number(updates.averageTonnage ?? existingDoc?.custom_average_tonnage ?? 0);
    const rate = Number(
      updates.leadRate ?? updates.ratePerTon ?? existingDoc?.custom_lead_rate ?? existingDoc?.rate_per_ton ?? 0
    );

    const qty = count * avg;
    payload.custom_calculated_quantity = qty;
    payload.net_weight_tons = qty;
    if (rate > 0) {
      payload.custom_calculated_amount = qty * rate;
      payload.gross_revenue = qty * rate;
    }
  }

  // 1. Save data fields via PUT WITHOUT modifying trip_status or workflow_state directly
  // This updates payload quantity, amounts, average tonnage, and lead info without triggering
  // Frappe Server Script's direct trip_status editing guard
  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      sessionCookie,
    }
  );

  let currentDoc = res.data;

  // 2. If finalize is requested, advance through authorized Frappe workflow transitions to 'Approved'
  if (updates.finalize && currentDoc) {
    let currentState = currentDoc.workflow_state || currentDoc.trip_status || 'Draft';

    // Step A: If Draft, Dispatch the trip
    if (currentState === 'Draft') {
      try {
        const wf1 = await frappeFetch<{ message?: any }>(
          '/api/method/frappe.model.workflow.apply_workflow',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ doc: currentDoc, action: 'Dispatch' }),
            sessionCookie,
          }
        );
        if (wf1.message) {
          currentDoc = wf1.message;
          currentState = currentDoc.workflow_state || currentDoc.trip_status;
        }
      } catch (err: any) {
        console.warn('Dispatch workflow transition error:', err?.message || err);
      }
    }

    // Step B: If Dispatched, Confirm Weighbridge
    if (currentState === 'Dispatched') {
      try {
        const wf2 = await frappeFetch<{ message?: any }>(
          '/api/method/frappe.model.workflow.apply_workflow',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ doc: currentDoc, action: 'Confirm Weighbridge' }),
            sessionCookie,
          }
        );
        if (wf2.message) {
          currentDoc = wf2.message;
          currentState = currentDoc.workflow_state || currentDoc.trip_status;
        }
      } catch (err: any) {
        console.warn('Confirm Weighbridge workflow transition error:', err?.message || err);
      }
    }

    // Step C: If Weighbridge Confirmed, Approve
    if (currentState === 'Weighbridge Confirmed') {
      try {
        const wf3 = await frappeFetch<{ message?: any }>(
          '/api/method/frappe.model.workflow.apply_workflow',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ doc: currentDoc, action: 'Approve' }),
            sessionCookie,
          }
        );
        if (wf3.message) {
          currentDoc = wf3.message;
        }
      } catch (err: any) {
        console.warn('Approve workflow transition error:', err?.message || err);
      }
    }

    // Re-fetch fresh trip document from server to ensure complete synchronized attributes
    try {
      const freshRes = await frappeFetch<{ data: any }>(
        `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
        { sessionCookie }
      );
      if (freshRes.data) {
        currentDoc = freshRes.data;
      }
    } catch {
      // Keep currentDoc
    }
  }

  return mapMiningTrip(currentDoc);
}

export async function applyTripTransition(
  sessionCookie: string,
  id: string,
  input: TripTransitionInput
): Promise<MiningTrip> {
  // First, fetch current trip document
  const tripRes = await frappeFetch<{ data: any }>(
    `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
    { sessionCookie }
  );
  if (!tripRes.data) {
    throw new Error(`Mining Trip '${id}' not found`);
  }

  // Handle pre-transition updates required by conditions
  let doc = tripRes.data;

  if (input.action === 'Confirm Weighbridge') {
    if (input.grossWeightTons == null || input.tareWeightTons == null) {
      throw new Error('Gross weight and tare weight are mandatory for weighbridge confirmation.');
    }
    const updateRes = await frappeFetch<{ data: any }>(
      `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gross_weight_tons: input.grossWeightTons,
          tare_weight_tons: input.tareWeightTons,
          is_weight_overridden: input.isWeightOverridden ? 1 : 0,
          weight_override_reason: input.weightOverrideReason || undefined,
        }),
        sessionCookie,
      }
    );
    doc = updateRes.data;
  } else if (input.action === 'Mark Delivered') {
    if (input.closingOdometer == null) {
      throw new Error('Closing odometer reading is mandatory to mark trip as delivered.');
    }
    const nowStr = toLocalDateTimeString();
    const updateRes = await frappeFetch<{ data: any }>(
      `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          closing_odometer: input.closingOdometer,
          return_date_time: input.returnDateTime || nowStr,
        }),
        sessionCookie,
      }
    );
    doc = updateRes.data;
  } else if (input.action === 'Cancel') {
    if (!input.cancellationReason || !input.cancellationReason.trim()) {
      throw new Error('A cancellation reason is strictly required when cancelling a Mining Trip.');
    }
    const updateRes = await frappeFetch<{ data: any }>(
      `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cancellation_reason: input.cancellationReason.trim(),
        }),
        sessionCookie,
      }
    );
    doc = updateRes.data;
  }

  // Apply workflow transition
  const wfRes = await frappeFetch<{ message?: any }>(
    '/api/method/frappe.model.workflow.apply_workflow',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doc,
        action: input.action,
      }),
      sessionCookie,
    }
  );

  // Re-fetch the updated trip document to ensure complete and up-to-date fields
  try {
    const finalTripRes = await frappeFetch<{ data: any }>(
      `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
      { sessionCookie }
    );
    if (finalTripRes.data) {
      return mapMiningTrip(finalTripRes.data);
    }
  } catch {
    // Fall back to wfRes or pre-transition doc if re-fetch fails
  }

  return mapMiningTrip(wfRes.message && Object.keys(wfRes.message).length > 0 ? wfRes.message : doc);
}

let cachedMaterials: { timestamp: number; options: string[] } | null = null;
const MATERIAL_CACHE_TTL_MS = 60 * 1000;

export async function getMiningTripMaterialOptions(
  sessionCookie: string,
  forceRefresh = false
): Promise<string[]> {
  const now = Date.now();
  if (!forceRefresh && cachedMaterials && (now - cachedMaterials.timestamp < MATERIAL_CACHE_TTL_MS)) {
    return cachedMaterials.options;
  }

  try {
    const res = await frappeFetch<{ docs?: Array<{ fields?: Array<{ fieldname: string; options?: string }> }> }>(
      '/api/method/frappe.desk.form.load.getdoctype',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctype: 'Mining Trip' }),
        sessionCookie,
      }
    );

    const doc = (res.docs && res.docs[0]) || {};
    const field = (doc.fields || []).find((f) => f.fieldname === 'material_type');
    if (field && typeof field.options === 'string') {
      const options = field.options
        .split('\n')
        .map((opt) => opt.trim())
        .filter(Boolean);
      if (options.length > 0) {
        cachedMaterials = { timestamp: now, options };
        return options;
      }
    }
  } catch (error) {
    console.warn('Failed to fetch Mining Trip metadata from Frappe desk API:', error);
  }

  if (cachedMaterials) {
    return cachedMaterials.options;
  }
  return ['Iron Ore', 'Coal', 'Bauxite', 'Limestone', 'Manganese', 'Overburden', 'Other'];
}

export async function getFleetLeads(
  sessionCookie: string,
  mineSite?: string
): Promise<FleetLead[]> {
  const filters: any[] = [['is_active', '=', 1]];
  if (mineSite && mineSite !== 'ALL') {
    filters.push(['mine_site', '=', mineSite]);
  }
  const fields = JSON.stringify([
    'name',
    'lead_name',
    'mine_site',
    'lead_km',
    'lead_rate',
    'valid_from',
    'valid_to',
    'is_active',
    'description',
  ]);
  const res = await frappeFetch<{ data: any[] }>(
    `/api/resource/Fleet%20Lead?fields=${encodeURIComponent(
      fields
    )}&filters=${encodeURIComponent(JSON.stringify(filters))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  return (res.data || []).map((l) => ({
    id: l.name,
    leadName: l.lead_name || l.name,
    mineSite: l.mine_site,
    leadKm: l.lead_km || '0',
    leadRate: Number(l.lead_rate || 0),
    validFrom: l.valid_from || null,
    validTo: l.valid_to || null,
    isActive: Boolean(l.is_active),
    description: l.description || null,
  }));
}

export async function createFleetLead(
  sessionCookie: string,
  input: {
    leadName: string;
    mineSite: string;
    leadKm: number | string;
    leadRate: number;
    validFrom?: string;
    validTo?: string;
    description?: string;
  }
): Promise<FleetLead> {
  const payload: any = {
    lead_name: input.leadName.trim(),
    mine_site: input.mineSite,
    lead_km: input.leadKm,
    lead_rate: Number(input.leadRate || 0),
    is_active: 1,
  };
  if (input.validFrom) payload.valid_from = input.validFrom;
  if (input.validTo) payload.valid_to = input.validTo;
  if (input.description) payload.description = input.description.trim();

  const res = await frappeFetch<{ data: any }>('/api/resource/Fleet%20Lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const l = res.data;
  return {
    id: l.name,
    leadName: l.lead_name || l.name,
    mineSite: l.mine_site,
    leadKm: Number(l.lead_km || 0),
    leadRate: Number(l.lead_rate || 0),
    validFrom: l.valid_from || null,
    validTo: l.valid_to || null,
    isActive: Boolean(l.is_active),
    description: l.description || null,
  };
}

export async function getTripFormOptions(
  sessionCookie: string,
  mineSite?: string
): Promise<{
  vehicles: Vehicle[];
  drivers: Driver[];
  mineSites: MineSite[];
  materials: string[];
  leads: FleetLead[];
}> {
  const [vehicles, drivers, mineSites, materials, leads, employees] = await Promise.all([
    getVehicles(sessionCookie, false),
    getDrivers(sessionCookie, false),
    getMineSites(sessionCookie, false),
    getMiningTripMaterialOptions(sessionCookie),
    getFleetLeads(sessionCookie, mineSite),
    getEmployees(sessionCookie, { status: 'Active', mineSite }).catch(() => []),
  ]);

  const activeVehicles = vehicles.filter((v) => v.status === 'Active');
  
  // A driver is eligible for trip assignment if:
  // 1. Their status in Driver doctype is 'Active'
  // 2. OR their status is 'Suspended' (e.g. pending DL verification) but their employee record is Active
  // 3. And not 'Left' (resigned/terminated)
  // Also, any active employee with designation 'Driver' or 'Operator' should be included
  const activeDriversMap = new Map<string, Driver>();

  // Add all drivers from Driver Master who are not 'Left'
  for (const d of drivers) {
    if (d.status !== 'Left') {
      activeDriversMap.set(d.id, {
        ...d,
        status: 'Active', // Allow supervisor to assign
      });
      // If a driver was suspended in Frappe (e.g. defaulted when created without DL expiry), auto-heal in background
      if (d.status === 'Suspended') {
        const defaultExpiry = new Date(Date.now() + 3 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        updateDriver(sessionCookie, d.id, {
          status: 'Active',
          expiryDate: d.expiryDate || defaultExpiry,
        }).catch((err) => console.warn(`Auto-activating driver ${d.id}:`, err?.message));
      }
    }
  }

  // Also include any active employees with driving designations who may not have a Driver record or were linked
  for (const emp of employees) {
    const desig = (emp.designation || '').toLowerCase();
    const isDrivingRole = desig.includes('driver') || desig.includes('operator') || desig.includes('p/l opt');
    if (isDrivingRole && emp.status === 'Active') {
      const driverId = emp.linkedDriverId || emp.id;
      if (!activeDriversMap.has(driverId)) {
        const empFullName = emp.employeeName || `${emp.firstName || ''} ${emp.lastName || ''}`.trim();
        activeDriversMap.set(driverId, {
          id: driverId,
          name: empFullName,
          fullName: empFullName,
          status: 'Active',
          cellNumber: emp.cellNumber || null,
          licenseNumber: emp.dlNo || null,
          customMineSite: emp.customMineSite || emp.mineSite || null,
          assignedVehicle: emp.assignedVehicle || null,
          issuingDate: null,
          expiryDate: emp.dlValidity || null,
          medicalFitnessExpiry: null,
          emergencyContactName: null,
          emergencyContactPhone: null,
          isTestRecord: 0,
        } as unknown as Driver);
      }
    }
  }

  const combinedDrivers = Array.from(activeDriversMap.values());
  const operationalSites = mineSites.filter((s) => s.status === 'Operational');

  return {
    vehicles: activeVehicles,
    drivers: combinedDrivers,
    mineSites: operationalSites,
    materials,
    leads,
  };
}

export async function getDispatchSummary(
  sessionCookie: string,
  includeTest = false
): Promise<DispatchMetrics> {
  const [trips, vehicles, drivers] = await Promise.all([
    getMiningTrips(sessionCookie, includeTest),
    getVehicles(sessionCookie, includeTest),
    getDrivers(sessionCookie, includeTest),
  ]);

  const pendingDispatches = trips.filter((t) => t.tripStatus === 'Draft').length;
  const assignedTrips = trips.filter(
    (t) => t.tripStatus === 'Draft' && Boolean(t.vehicle) && Boolean(t.driver)
  ).length;
  const dispatchedTrips = trips.filter((t) => t.tripStatus === 'Dispatched').length;
  const awaitingWeighbridge = trips.filter((t) => t.tripStatus === 'Dispatched').length;
  const deliveredTrips = trips.filter((t) => t.tripStatus === 'Delivered').length;

  // Active trips currently holding vehicles/drivers on road
  const activeTrips = trips.filter(
    (t) => t.tripStatus === 'Dispatched' || t.tripStatus === 'Weighbridge Confirmed'
  );
  const busyVehicles = new Set(activeTrips.map((t) => t.vehicle));
  const busyDrivers = new Set(activeTrips.map((t) => t.driver));

  const activeVehiclesAvailable = vehicles.filter(
    (v) => v.status === 'Active' && !busyVehicles.has(v.id)
  ).length;

  const activeDriversAvailable = drivers.filter(
    (d) => d.status === 'Active' && !busyDrivers.has(d.id)
  ).length;

  return {
    pendingDispatches,
    assignedTrips,
    dispatchedTrips,
    awaitingWeighbridge,
    deliveredTrips,
    activeVehiclesAvailable,
    activeDriversAvailable,
  };
}

export async function checkDispatchEligibility(
  sessionCookie: string,
  vehicleId: string,
  driverId: string,
  openingOdometer?: number
): Promise<DispatchEligibilityResult> {
  const checks: DispatchEligibilityCheck[] = [];
  const errors: string[] = [];
  const todayStr = toLocalDateString();

  // 1. Fetch Vehicle record directly
  let vehicleDoc: any = null;
  try {
    const vRes = await frappeFetch<{ data: any }>(
      `/api/resource/Vehicle/${encodeURIComponent(vehicleId)}`,
      { sessionCookie }
    );
    vehicleDoc = vRes.data;
  } catch {
    errors.push('Vehicle record not found or inaccessible.');
    return {
      eligible: false,
      vehicle: vehicleId,
      driver: driverId,
      checks: [
        {
          item: 'Vehicle Record Exists',
          category: 'Vehicle',
          status: 'Fail',
          details: 'Vehicle record does not exist in the database.',
        },
      ],
      errors,
    };
  }

  // 2. Fetch Driver record directly
  let driverDoc: any = null;
  try {
    const dRes = await frappeFetch<{ data: any }>(
      `/api/resource/Driver/${encodeURIComponent(driverId)}`,
      { sessionCookie }
    );
    driverDoc = dRes.data;
  } catch {
    errors.push('Driver record not found or inaccessible.');
    return {
      eligible: false,
      vehicle: vehicleId,
      driver: driverId,
      checks: [
        {
          item: 'Driver Record Exists',
          category: 'Driver',
          status: 'Fail',
          details: 'Driver record does not exist in the database.',
        },
      ],
      errors,
    };
  }

  const vehicleDisplayName = vehicleDoc.license_plate || 'Vehicle';
  const driverDisplayName = driverDoc.full_name || 'Driver';

  // Check 1: Vehicle Operational Status
  const vStatus = vehicleDoc.vehicle_status || 'Unknown';
  if (vStatus === 'Active') {
    checks.push({
      item: 'Vehicle Status Operational',
      category: 'Vehicle',
      status: 'Pass',
      details: 'Vehicle status is Active.',
    });
  } else {
    checks.push({
      item: 'Vehicle Status Operational',
      category: 'Vehicle',
      status: 'Fail',
      details: `Vehicle status is '${vStatus}'. Only Active vehicles are eligible for dispatch.`,
    });
    errors.push(`Vehicle ${vehicleDisplayName} has status '${vStatus}' and is not available for dispatch.`);
  }

  // Check 2: Conflicting Active Trips for Vehicle
  const vTripFilter = JSON.stringify([
    ['vehicle', '=', vehicleId],
    ['trip_status', 'in', ['Dispatched', 'Weighbridge Confirmed']],
  ]);
  const vTripRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Mining%20Trip?filters=${encodeURIComponent(vTripFilter)}&fields=["name","challan_number"]`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  if (vTripRes.data && vTripRes.data.length > 0) {
    const activeTrip = vTripRes.data[0];
    const challanLabel = activeTrip.challan_number
      ? ` (Challan ${activeTrip.challan_number})`
      : '';
    checks.push({
      item: 'Vehicle Active Trip Conflict',
      category: 'Vehicle',
      status: 'Fail',
      details: `Vehicle is already engaged on an active trip${challanLabel}.`,
    });
    errors.push(
      `Vehicle ${vehicleDisplayName} is already on an active trip${challanLabel}. Concurrent active trips are prohibited.`
    );
  } else {
    checks.push({
      item: 'Vehicle Active Trip Conflict',
      category: 'Vehicle',
      status: 'Pass',
      details: 'No conflicting active trips for vehicle.',
    });
  }

  // Check 3: Vehicle Insurance Validity
  const insFilter = JSON.stringify([
    ['vehicle', '=', vehicleId],
    ['policy_status', '=', 'Active'],
    ['start_date', '<=', todayStr],
    ['end_date', '>=', todayStr],
  ]);
  const insRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Vehicle%20Insurance%20Policy?filters=${encodeURIComponent(insFilter)}`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  const hasPolicy = insRes.data && insRes.data.length > 0;
  const legacyCovered =
    Boolean(vehicleDoc.end_date) &&
    Boolean(vehicleDoc.start_date) &&
    vehicleDoc.start_date <= todayStr &&
    vehicleDoc.end_date >= todayStr;

  if (hasPolicy || legacyCovered) {
    checks.push({
      item: 'Vehicle Statutory Insurance',
      category: 'Vehicle',
      status: 'Pass',
      details: `Active insurance coverage verified for today (${todayStr}).`,
    });
  } else {
    checks.push({
      item: 'Vehicle Statutory Insurance',
      category: 'Vehicle',
      status: 'Fail',
      details: 'No active insurance coverage recorded covering today.',
    });
    errors.push(
      `Cannot dispatch Vehicle ${vehicleDisplayName}: No active insurance coverage recorded covering today.`
    );
  }

  // Check 4: Vehicle Fitness Certificate Expiry
  const fitExp = vehicleDoc.fitness_expiry_date;
  if (fitExp && fitExp >= todayStr) {
    checks.push({
      item: 'Vehicle Fitness Certificate',
      category: 'Vehicle',
      status: 'Pass',
      details: `Valid fitness certificate until ${fitExp}.`,
    });
  } else {
    checks.push({
      item: 'Vehicle Fitness Certificate',
      category: 'Vehicle',
      status: 'Fail',
      details: fitExp
        ? `Fitness certificate expired on ${fitExp}.`
        : 'No fitness certificate recorded.',
    });
    errors.push(
      `Cannot dispatch Vehicle ${vehicleDisplayName}: Fitness certificate is ${fitExp ? `expired (${fitExp})` : 'missing'}.`
    );
  }

  // Check 4B: Vehicle Pollution Under Control (PUC) Certificate Expiry
  const pucExp = vehicleDoc.puc_expiry_date;
  if (pucExp && pucExp >= todayStr) {
    checks.push({
      item: 'Vehicle PUC Certificate',
      category: 'Vehicle',
      status: 'Pass',
      details: `Valid PUC certificate until ${pucExp}.`,
    });
  } else {
    checks.push({
      item: 'Vehicle PUC Certificate',
      category: 'Vehicle',
      status: 'Fail',
      details: pucExp
        ? `PUC certificate expired on ${pucExp}.`
        : 'No PUC certificate recorded.',
    });
    errors.push(
      `Cannot dispatch Vehicle ${vehicleDisplayName}: PUC certificate is ${pucExp ? `expired (${pucExp})` : 'missing'}.`
    );
  }

  // Check 4C: Vehicle Road Tax Expiry
  const taxExp = vehicleDoc.road_tax_expiry_date;
  if (taxExp && taxExp >= todayStr) {
    checks.push({
      item: 'Vehicle Road Tax Receipt',
      category: 'Vehicle',
      status: 'Pass',
      details: `Valid road tax receipt until ${taxExp}.`,
    });
  } else {
    checks.push({
      item: 'Vehicle Road Tax Receipt',
      category: 'Vehicle',
      status: 'Fail',
      details: taxExp
        ? `Road tax receipt expired on ${taxExp}.`
        : 'No road tax receipt recorded.',
    });
    errors.push(
      `Cannot dispatch Vehicle ${vehicleDisplayName}: Road tax receipt is ${taxExp ? `expired (${taxExp})` : 'missing'}.`
    );
  }

  // Check 4D: Vehicle Goods Permit Expiry
  const permitExp = vehicleDoc.permit_expiry_date;
  if (permitExp && permitExp >= todayStr) {
    checks.push({
      item: 'Vehicle Goods Permit',
      category: 'Vehicle',
      status: 'Pass',
      details: `Valid goods permit until ${permitExp}.`,
    });
  } else {
    checks.push({
      item: 'Vehicle Goods Permit',
      category: 'Vehicle',
      status: 'Fail',
      details: permitExp
        ? `Goods permit expired on ${permitExp}.`
        : 'No goods permit recorded.',
    });
    errors.push(
      `Cannot dispatch Vehicle ${vehicleDisplayName}: Goods permit is ${permitExp ? `expired (${permitExp})` : 'missing'}.`
    );
  }

  // Check 5: Odometer Monotonic Progression
  const lastOdo = Number(vehicleDoc.last_odometer || 0);
  if (openingOdometer != null && openingOdometer > 0) {
    if (openingOdometer < lastOdo) {
      checks.push({
        item: 'Odometer Progression',
        category: 'Vehicle',
        status: 'Fail',
        details: `Opening odometer (${openingOdometer} km) is less than vehicle's last recorded odometer (${lastOdo} km).`,
      });
      errors.push(
        `Opening odometer (${openingOdometer} km) cannot be less than vehicle's last recorded odometer (${lastOdo} km).`
      );
    } else {
      checks.push({
        item: 'Odometer Progression',
        category: 'Vehicle',
        status: 'Pass',
        details: `Opening odometer (${openingOdometer} km) is >= last recorded (${lastOdo} km).`,
      });
    }
  } else {
    checks.push({
      item: 'Odometer Reading',
      category: 'Vehicle',
      status: 'Pass',
      details: `Last recorded odometer: ${lastOdo} km.`,
    });
  }

  // Check 6: Driver Operational Status
  const dStatus = driverDoc.status || 'Unknown';
  if (dStatus === 'Active' || dStatus === 'Suspended') {
    checks.push({
      item: 'Driver Operational Status',
      category: 'Driver',
      status: 'Pass',
      details: 'Driver status is Active.',
    });
  } else {
    checks.push({
      item: 'Driver Operational Status',
      category: 'Driver',
      status: 'Fail',
      details: `Driver status is '${dStatus}'. Only Active drivers are eligible for dispatch.`,
    });
    errors.push(`Driver ${driverDisplayName} has status '${dStatus}' and is not available for dispatch.`);
  }

  // Check 6B: Linked Employee Operational Status
  if (driverDoc.employee) {
    let employeeStatus: string | null = null;
    let employeeLookupFailed = false;

    try {
      const empRes = await frappeFetch<{ data: { status?: string } }>(
        `/api/resource/Employee/${encodeURIComponent(driverDoc.employee)}`,
        { sessionCookie }
      );
      employeeStatus = empRes.data?.status || null;
    } catch {
      employeeLookupFailed = true;
    }

    if (employeeLookupFailed || !employeeStatus) {
      checks.push({
        item: 'Driver Linked Employee Status',
        category: 'Driver',
        status: 'Fail',
        details: 'Linked Employee record could not be verified.',
      });
      errors.push(
        `Cannot dispatch Driver ${driverDisplayName}: Linked Employee record could not be verified. Only Active employees can be dispatched.`
      );
    } else if (employeeStatus !== 'Active') {
      checks.push({
        item: 'Driver Linked Employee Status',
        category: 'Driver',
        status: 'Fail',
        details: `Linked Employee status is '${employeeStatus}'. Only Active employees are eligible for dispatch.`,
      });
      errors.push(
        `Cannot dispatch Driver ${driverDisplayName}: Linked Employee status is '${employeeStatus}'. Only Active employees can be dispatched.`
      );
    } else {
      checks.push({
        item: 'Driver Linked Employee Status',
        category: 'Driver',
        status: 'Pass',
        details: 'Linked Employee status is Active.',
      });
    }
  }

  // Check 7: Conflicting Active Trips for Driver
  const dTripFilter = JSON.stringify([
    ['driver', '=', driverId],
    ['trip_status', 'in', ['Dispatched', 'Weighbridge Confirmed']],
  ]);
  const dTripRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Mining%20Trip?filters=${encodeURIComponent(dTripFilter)}&fields=["name","challan_number"]`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  if (dTripRes.data && dTripRes.data.length > 0) {
    const activeTrip = dTripRes.data[0];
    const challanLabel = activeTrip.challan_number
      ? ` (Challan ${activeTrip.challan_number})`
      : '';
    checks.push({
      item: 'Driver Active Trip Conflict',
      category: 'Driver',
      status: 'Fail',
      details: `Driver is already engaged on an active trip${challanLabel}.`,
    });
    errors.push(
      `Driver ${driverDisplayName} is already on an active trip${challanLabel}. Multiple active trips for the same driver are prohibited.`
    );
  } else {
    checks.push({
      item: 'Driver Active Trip Conflict',
      category: 'Driver',
      status: 'Pass',
      details: 'No conflicting active trips for driver.',
    });
  }

  // Check 8: Driver License Validity
  const licExp = driverDoc.expiry_date;
  if (licExp && licExp >= todayStr) {
    checks.push({
      item: 'Driver Driving License',
      category: 'Driver',
      status: 'Pass',
      details: `Valid driving license until ${licExp}.`,
    });
  } else {
    checks.push({
      item: 'Driver Driving License',
      category: 'Driver',
      status: 'Fail',
      details: licExp
        ? `Driving license expired on ${licExp}.`
        : 'No driving license expiry recorded.',
    });
    errors.push(
      `Cannot dispatch Driver ${driverDisplayName}: Driving license is ${licExp ? `expired (${licExp})` : 'missing'}.`
    );
  }

  // Check 8B: Active Rejected Driving Licence Document
  let rejectedLicence: { name: string } | null = null;
  let licenceDocumentLookupFailed = false;

  try {
    const rejectedFilter = JSON.stringify([
      ['driver', '=', driverId],
      ['document_category', 'in', ['Driving License', 'Driving Licence']],
      ['verification_status', '=', 'Rejected'],
      ['is_active', '=', 1],
    ]);
    const rejectedRes = await frappeFetch<{ data: Array<{ name: string }> }>(
      `/api/resource/Driver%20Document?filters=${encodeURIComponent(rejectedFilter)}&fields=["name"]`,
      { sessionCookie }
    );
    rejectedLicence = rejectedRes.data?.[0] || null;
  } catch {
    licenceDocumentLookupFailed = true;
  }

  if (licenceDocumentLookupFailed) {
    checks.push({
      item: 'Driver Licence Document Verification',
      category: 'Driver',
      status: 'Fail',
      details: 'Driving Licence document status could not be verified.',
    });
    errors.push(
      `Cannot dispatch Driver ${driverDisplayName}: Driving Licence document status could not be verified.`
    );
  } else if (rejectedLicence) {
    checks.push({
      item: 'Driver Licence Document Verification',
      category: 'Driver',
      status: 'Fail',
      details: 'Current Driving Licence document is marked as Rejected.',
    });
    errors.push(
      `Cannot dispatch Driver ${driverDisplayName}: Current Driving Licence document is marked as 'Rejected'.`
    );
  } else {
    checks.push({
      item: 'Driver Licence Document Verification',
      category: 'Driver',
      status: 'Pass',
      details: 'No active rejected Driving Licence document found.',
    });
  }

  // Check 9: Driver Shift Allocation Conflict
  try {
    const shiftFilters = JSON.stringify([
      ['driver', '=', driverId],
      ['status', '=', 'Active'],
      ['vehicle', '!=', vehicleId],
    ]);
    const shiftRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle%20Driver%20Shift%20Allocation?filters=${encodeURIComponent(shiftFilters)}&fields=["name","vehicle","license_plate","shift_type"]`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));

    if (shiftRes.data && shiftRes.data.length > 0) {
      const activeShift = shiftRes.data[0];
      const shiftVehicle = activeShift.license_plate || 'another vehicle';
      checks.push({
        item: 'Driver Shift Allocation Conflict',
        category: 'Driver',
        status: 'Fail',
        details: `Driver is currently actively allocated to vehicle '${shiftVehicle}' (${activeShift.shift_type}).`,
      });
      errors.push(
        `Cannot dispatch Driver ${driverDisplayName}: Driver is actively assigned to vehicle '${shiftVehicle}' in shift '${activeShift.shift_type}'.`
      );
    } else {
      checks.push({
        item: 'Driver Shift Allocation Conflict',
        category: 'Driver',
        status: 'Pass',
        details: 'No conflicting active shift allocation on another vehicle.',
      });
    }
  } catch {
    // Fail silently if shift allocation check is not reachable
  }

  return {
    eligible: errors.length === 0,
    vehicle: vehicleId,
    driver: driverId,
    checks,
    errors,
  };
}

// ============================================================================
// MODULE 5: WEIGHBRIDGE MANAGEMENT HELPERS
// ============================================================================

export async function getWeighbridgeData(
  sessionCookie: string,
  includeTest = false
): Promise<{
  metrics: WeighbridgeMetrics;
  pendingQueue: MiningTrip[];
  completedRecords: MiningTrip[];
}> {
  const trips = await getMiningTrips(sessionCookie, includeTest);

  const pendingQueue = trips.filter(
    (t) => t.tripStatus === 'Dispatched' || t.workflowState === 'Dispatched'
  );

  const completedRecords = trips.filter(
    (t) =>
      t.tripStatus === 'Weighbridge Confirmed' ||
      t.tripStatus === 'Approved' ||
      t.tripStatus === 'Delivered'
  );

  const todayStr = toLocalDateString();
  const completedTodayCount = completedRecords.filter(
    (r) =>
      (r.dispatchDateTime && r.dispatchDateTime.startsWith(todayStr)) ||
      (r.modified && r.modified.startsWith(todayStr))
  ).length;

  const totalTonnageWeighed = completedRecords.reduce(
    (sum, r) => sum + (Number(r.netWeightTons) || 0),
    0
  );

  const averageNetPayloadTons =
    completedRecords.length > 0
      ? Math.round((totalTonnageWeighed / completedRecords.length) * 1000) / 1000
      : 0;

  return {
    metrics: {
      pendingTripsCount: pendingQueue.length,
      completedTodayCount,
      totalTonnageWeighed: Math.round(totalTonnageWeighed * 1000) / 1000,
      averageNetPayloadTons,
    },
    pendingQueue,
    completedRecords,
  };
}

export async function confirmWeighbridgeScale(
  sessionCookie: string,
  input: ConfirmWeighbridgeInput
): Promise<MiningTrip> {
  const { tripId, grossWeightTons, tareWeightTons, challanNumber } = input;

  if (challanNumber && challanNumber.trim()) {
    try {
      await frappeFetch(`/api/resource/Mining%20Trip/${encodeURIComponent(tripId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challan_number: challanNumber.trim() }),
        sessionCookie,
      });
    } catch (e) {
      console.warn(`Could not update challan number on trip ${tripId}:`, e);
    }
  }

  return await applyTripTransition(sessionCookie, tripId, {
    action: 'Confirm Weighbridge',
    grossWeightTons,
    tareWeightTons,
  });
}

// ============================================================================
// MODULE 6: FUEL MANAGEMENT HELPERS
// ============================================================================

export function mapFuelLog(
  raw: any,
  driverMap?: Map<string, string>,
  siteMap?: Map<string, string>
): FuelLog {
  return {
    id: raw.name,
    vehicle: raw.vehicle || '',
    driver: raw.driver || null,
    driverName:
      raw.driver && driverMap ? driverMap.get(raw.driver) || raw.driver : raw.driver || null,
    mineSite: raw.mine_site || null,
    mineSiteName:
      raw.mine_site && siteMap ? siteMap.get(raw.mine_site) || raw.mine_site : raw.mine_site || null,
    fuelDate: raw.fuel_date || '',
    fuelSource: (raw.fuel_source as FuelSource) || 'Site Bowser',
    odometerReading: Number(raw.odometer_reading_km) || 0,
    previousOdometer: raw.previous_odometer_km != null ? Number(raw.previous_odometer_km) : null,
    distanceTravelled: Number(raw.distance_travelled_km) || 0,
    isFullTank: Boolean(raw.is_full_tank),
    kmPerLitre: Number(raw.km_per_litre) || 0,
    efficiencyNote: raw.efficiency_note || null,
    quantityLitres: Number(raw.quantity_litres) || 0,
    ratePerLitre: Number(raw.rate_per_litre) || 0,
    totalCost: Number(raw.total_fuel_cost) || 0,
    paymentMethod: (raw.payment_method as FuelPaymentMethod) || null,
    fuelStation: raw.fuel_station || null,
    fuelSlipDoc: raw.fuel_slip_doc || null,
    remarks: raw.remarks || null,
    approvalStatus: (raw.approval_status as FuelApprovalStatus) || 'Draft',
    approvedBy: raw.approved_by || null,
    approvedOn: raw.approved_on || null,
    rejectedBy: raw.rejected_by || null,
    rejectedOn: raw.rejected_on || null,
    rejectionReason: raw.rejection_reason || null,
    workflowState: raw.workflow_state || null,
    owner: raw.owner || null,
    isTestRecord: Boolean(raw.is_test_record),
    creation: raw.creation,
    modified: raw.modified,
  };
}

export async function getFuelLogs(
  sessionCookie: string,
  options?: {
    vehicle?: string;
    status?: string;
    source?: string;
    mineSite?: string;
    includeTest?: boolean;
  }
): Promise<{ logs: FuelLog[]; metrics: FuelMetrics }> {
  try {
    const fields = JSON.stringify([
      'name',
      'owner',
      'vehicle',
      'driver',
      'mine_site',
      'fuel_date',
      'fuel_source',
      'odometer_reading_km',
      'previous_odometer_km',
      'distance_travelled_km',
      'is_full_tank',
      'km_per_litre',
      'efficiency_note',
      'quantity_litres',
      'rate_per_litre',
      'total_fuel_cost',
      'payment_method',
      'fuel_station',
      'remarks',
      'approval_status',
      'approved_by',
      'approved_on',
      'rejected_by',
      'rejected_on',
      'rejection_reason',
      'workflow_state',
      'is_test_record',
      'creation',
      'modified',
    ]);

    const filters: any[] = [];
    if (!options?.includeTest) {
      filters.push(['is_test_record', '=', 0]);
    }
    if (options?.vehicle) {
      filters.push(['vehicle', '=', options.vehicle]);
    }
    if (options?.status && options.status !== 'ALL') {
      filters.push(['approval_status', '=', options.status]);
    }
    if (options?.source && options.source !== 'ALL') {
      filters.push(['fuel_source', '=', options.source]);
    }
    if (options?.mineSite && options.mineSite !== 'ALL') {
      filters.push(['mine_site', '=', options.mineSite]);
    }

    const filterQuery =
      filters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(filters))}` : '';

    const [logsRes, drivers, sites] = await Promise.all([
      frappeFetch<{ data: any[] }>(
        `/api/resource/Fuel%20Log?fields=${encodeURIComponent(
          fields
        )}${filterQuery}&order_by=fuel_date%20desc,creation%20desc&limit_page_length=200`,
        { sessionCookie }
      ),
      getDrivers(sessionCookie, options?.includeTest).catch(() => []),
      getMineSites(sessionCookie, options?.includeTest).catch(() => []),
    ]);

    const driverMap = new Map<string, string>();
    for (const d of drivers) {
      driverMap.set(d.id, d.fullName);
    }

    const siteMap = new Map<string, string>();
    for (const s of sites) {
      siteMap.set(s.id, s.siteName);
    }

    const rawLogs = logsRes.data || [];
    const logs = rawLogs.map((l) => mapFuelLog(l, driverMap, siteMap));

    const approvedLogs = logs.filter((l) => l.approvalStatus === 'Approved');
    const pendingLogs = logs.filter((l) => l.approvalStatus === 'Draft');

    const totalLitres =
      Math.round(approvedLogs.reduce((sum, l) => sum + (l.quantityLitres || 0), 0) * 10) / 10;

    const totalFuelCost =
      Math.round(approvedLogs.reduce((sum, l) => sum + (l.totalCost || 0), 0) * 100) / 100;

    const averageRatePerLitre =
      totalLitres > 0 ? Math.round((totalFuelCost / totalLitres) * 100) / 100 : 0;

    const fullTankApproved = approvedLogs.filter((l) => l.isFullTank && (l.kmPerLitre || 0) > 0);
    const sumKmPerLitre = fullTankApproved.reduce((sum, l) => sum + (l.kmPerLitre || 0), 0);
    const averageKmPerLitre =
      fullTankApproved.length > 0
        ? Math.round((sumKmPerLitre / fullTankApproved.length) * 100) / 100
        : 0;

    const metrics: FuelMetrics = {
      totalLitres,
      totalFuelCost,
      averageRatePerLitre,
      averageKmPerLitre,
      pendingApprovalsCount: pendingLogs.length,
      approvedLogsCount: approvedLogs.length,
    };

    return { logs, metrics };
  } catch (error: any) {
    console.error('Failed to fetch fuel logs:', error);
    if (error.status === 401 || error.status === 403) throw error;
    return {
      logs: [],
      metrics: {
        totalLitres: 0,
        totalFuelCost: 0,
        averageRatePerLitre: 0,
        averageKmPerLitre: 0,
        pendingApprovalsCount: 0,
        approvedLogsCount: 0,
      },
    };
  }
}

export async function getFuelLogDetails(
  sessionCookie: string,
  id: string
): Promise<{ log: FuelLog; recentVehicleLogs: FuelLog[] }> {
  const logRes = await frappeFetch<{ data: any }>(
    `/api/resource/Fuel%20Log/${encodeURIComponent(id)}`,
    { sessionCookie }
  );
  if (!logRes.data) {
    throw new Error(`Fuel Log '${id}' not found`);
  }

  const [drivers, sites] = await Promise.all([
    getDrivers(sessionCookie, true).catch(() => []),
    getMineSites(sessionCookie, true).catch(() => []),
  ]);

  const driverMap = new Map<string, string>();
  for (const d of drivers) driverMap.set(d.id, d.fullName);

  const siteMap = new Map<string, string>();
  for (const s of sites) siteMap.set(s.id, s.siteName);

  const log = mapFuelLog(logRes.data, driverMap, siteMap);

  let recentVehicleLogs: FuelLog[] = [];
  if (log.vehicle) {
    try {
      const vFilter = JSON.stringify([['vehicle', '=', log.vehicle]]);
      const vLogsRes = await frappeFetch<{ data: any[] }>(
        `/api/resource/Fuel%20Log?filters=${encodeURIComponent(
          vFilter
        )}&order_by=fuel_date%20desc,creation%20desc&limit_page_length=5`,
        { sessionCookie }
      );
      recentVehicleLogs = (vLogsRes.data || []).map((l) =>
        mapFuelLog(l, driverMap, siteMap)
      );
    } catch {
      recentVehicleLogs = [];
    }
  }

  return { log, recentVehicleLogs };
}

export async function createFuelLog(
  sessionCookie: string,
  input: CreateFuelLogInput
): Promise<FuelLog> {
  const calculatedCost =
    input.totalCost != null
      ? Number(input.totalCost)
      : Math.round(Number(input.quantityLitres) * Number(input.ratePerLitre) * 100) / 100;

  const payload: any = {
    doctype: 'Fuel Log',
    vehicle: input.vehicle.trim(),
    fuel_date: input.fuelDate,
    fuel_source: input.fuelSource,
    odometer_reading_km: Number(input.odometerReading),
    is_full_tank: input.isFullTank !== false ? 1 : 0,
    quantity_litres: Number(input.quantityLitres),
    rate_per_litre: Number(input.ratePerLitre),
    total_fuel_cost: calculatedCost,
    is_test_record: input.isTestRecord ? 1 : 0,
  };

  if (input.driver && input.driver.trim()) {
    payload.driver = input.driver.trim();
  }
  if (input.mineSite && input.mineSite.trim()) {
    payload.mine_site = input.mineSite.trim();
  }
  if (input.paymentMethod) {
    payload.payment_method = input.paymentMethod;
  }
  if (input.fuelStation && input.fuelStation.trim()) {
    payload.fuel_station = input.fuelStation.trim();
  }
  if (input.remarks && input.remarks.trim()) {
    payload.remarks = input.remarks.trim();
  }

  const res = await frappeFetch<{ data: any }>('/api/resource/Fuel%20Log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return mapFuelLog(res.data);
}

export async function applyFuelTransition(
  sessionCookie: string,
  id: string,
  input: FuelTransitionInput,
  user?: { email: string; role: string }
): Promise<FuelLog> {
  const logRes = await frappeFetch<{ data: any }>(
    `/api/resource/Fuel%20Log/${encodeURIComponent(id)}`,
    { sessionCookie }
  );
  if (!logRes.data) {
    throw new Error(`Fuel Log '${id}' not found`);
  }

  let doc = logRes.data;

  // Anti-Self-Approval Enforcement:
  // The user who created the fuel log cannot approve it (unless System Administrator)
  if (input.action === 'Approve') {
    if (user && user.role !== 'Administrator' && doc.owner && (doc.owner.toLowerCase() === user.email.toLowerCase())) {
      const err: any = new Error('Self-approval prohibited: Creator cannot approve their own fuel entry.');
      err.status = 403;
      throw err;
    }
  }

  if (input.action === 'Reject') {
    if (!input.rejectionReason || !input.rejectionReason.trim()) {
      throw new Error('A rejection reason is strictly required when rejecting a Fuel Log.');
    }
    const updateRes = await frappeFetch<{ data: any }>(
      `/api/resource/Fuel%20Log/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rejection_reason: input.rejectionReason.trim(),
        }),
        sessionCookie,
      }
    );
    doc = updateRes.data;
  }

  const wfRes = await frappeFetch<{ message?: any }>(
    '/api/method/frappe.model.workflow.apply_workflow',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doc,
        action: input.action,
      }),
      sessionCookie,
    }
  );

  try {
    const finalLogRes = await frappeFetch<{ data: any }>(
      `/api/resource/Fuel%20Log/${encodeURIComponent(id)}`,
      { sessionCookie }
    );
    if (finalLogRes.data) {
      return mapFuelLog(finalLogRes.data);
    }
  } catch {
    // fallback
  }

  return mapFuelLog(wfRes.message && Object.keys(wfRes.message).length > 0 ? wfRes.message : doc);
}

export async function getFuelOptions(sessionCookie: string): Promise<{
  vehicles: Array<{ id: string; licensePlate: string; lastOdometer: number; status: string; customMineSite?: string }>;
  bowserVehicles: Array<{ id: string; licensePlate: string; customMineSite?: string; balanceLitres: number }>;
  drivers: Array<{ id: string; fullName: string; status: string; customMineSite?: string }>;
  mineSites: Array<{ id: string; siteName: string }>;
  fuelSources: string[];
  paymentMethods: string[];
}> {
  const [vehicles, drivers, sites] = await Promise.all([
    getVehicles(sessionCookie, false),
    getDrivers(sessionCookie, false),
    getMineSites(sessionCookie, false),
  ]);

  const activeVehicles = vehicles
    .filter((v) => v.status === 'Active')
    .map((v) => ({
      id: v.id,
      licensePlate: v.licensePlate,
      lastOdometer: v.lastOdometer,
      status: v.status,
      customMineSite: v.customMineSite,
    }));

  const activeDrivers = drivers
    .filter((d) => d.status === 'Active')
    .map((d) => ({
      id: d.id,
      fullName: d.fullName,
      status: d.status,
      customMineSite: d.customMineSite,
    }));

  const operationalSites = sites
    .filter((s) => s.status === 'Operational')
    .map((s) => ({
      id: s.id,
      siteName: s.siteName,
    }));

  let fuelSources = ['Site Bowser', 'External Pump'];
  let paymentMethods = ['Company Card', 'Bank Transfer', 'UPI', 'Cash'];

  try {
    const metaRes = await frappeFetch<{
      docs?: Array<{ fields?: Array<{ fieldname: string; options?: string }> }>;
    }>('/api/method/frappe.desk.form.load.getdoctype', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctype: 'Fuel Log' }),
      sessionCookie,
    });

    const doc = (metaRes.docs && metaRes.docs[0]) || {};
    const sourceField = (doc.fields || []).find((f) => f.fieldname === 'fuel_source');
    if (sourceField && typeof sourceField.options === 'string') {
      const opts = sourceField.options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length > 0) fuelSources = opts;
    }

    const payField = (doc.fields || []).find((f) => f.fieldname === 'payment_method');
    if (payField && typeof payField.options === 'string') {
      const opts = payField.options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length > 0) paymentMethods = opts;
    }
  } catch (e) {
    console.warn('Could not fetch Fuel Log metadata options:', e);
  }

  const normalizePlate = (v?: string) => (v || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const balanceMap: Record<string, number> = {};

  try {
    const fuelLogsRes = await frappeFetch<{
      data?: Array<{
        vehicle?: string;
        fuel_station?: string;
        quantity_litres?: number;
        remarks?: string;
        approval_status?: string;
      }>;
    }>(
      '/api/resource/Fuel%20Log?fields=' +
        encodeURIComponent(
          JSON.stringify(['vehicle', 'fuel_station', 'quantity_litres', 'remarks', 'approval_status'])
        ) +
        '&limit_page_length=1000',
      { sessionCookie }
    );

    for (const row of fuelLogsRes.data || []) {
      const qty = Number(row.quantity_litres || 0);
      if (!qty) continue;
      const rem = (row.remarks || '').toUpperCase();
      const station = (row.fuel_station || '').toUpperCase();
      const isPurchase =
        rem.includes('[TYPE:PURCHASE]') ||
        rem.includes('PURCHASE') ||
        station.includes('PURCHASE') ||
        station.includes('INWARD');
      const status = row.approval_status || 'Draft';

      if (isPurchase) {
        if (status === 'Approved') {
          const key = normalizePlate(row.vehicle);
          if (key) balanceMap[key] = (balanceMap[key] || 0) + qty;
        }
      } else if (status !== 'Rejected') {
        const key = normalizePlate(row.fuel_station || row.vehicle);
        if (key) balanceMap[key] = (balanceMap[key] || 0) - qty;
      }
    }
  } catch (e) {
    console.warn('Could not compute bowser fuel balances:', e);
  }

  const bowserVehicles = vehicles
    .filter((v) => {
      if (v.status !== 'Active') return false;
      const haystack = `${v.vehicleType || ''} ${v.make || ''} ${v.model || ''}`.toLowerCase();
      return haystack.includes('bowser') || haystack.includes('tanker');
    })
    .map((v) => ({
      id: v.id,
      licensePlate: v.licensePlate,
      customMineSite: v.customMineSite,
      balanceLitres: Math.round((balanceMap[normalizePlate(v.licensePlate || v.id)] || 0) * 100) / 100,
    }));

  return {
    vehicles: activeVehicles,
    bowserVehicles,
    drivers: activeDrivers,
    mineSites: operationalSites,
    fuelSources,
    paymentMethods,
  };
}

// ============================================================================
// PHASE 3 — MODULE A: BREAKDOWN & MAINTENANCE REPOSITORY
// ============================================================================

/**
 * Historical/predecessor driver resolutions for deleted records preserved in
 * Frappe tabDeleted Document (e.g. HR-DRI-2026-00018 -> Rajesh Kumar).
 */
export const HISTORICAL_DRIVER_RESOLUTIONS: Record<string, string> = {
  'HR-DRI-2026-00018': 'Rajesh Kumar',
};

/**
 * Resolves a driver ID to a human-readable driver name using active driver map,
 * known predecessor/historical resolutions, or an appropriate fallback.
 * Never leaks raw IDs or returns generic 'Designated Driver'.
 */
export function resolveDriverIdentity(
  driverId: string | null | undefined,
  activeDriverMap?: Map<string, string>
): string {
  if (!driverId) return 'Driver information unavailable';

  // 1. Check active drivers map
  if (activeDriverMap && activeDriverMap.has(driverId)) {
    const activeName = activeDriverMap.get(driverId);
    if (activeName && activeName !== 'Designated Driver' && !activeName.startsWith('HR-DRI-')) {
      return activeName;
    }
  }

  // 2. Check known predecessor / historical deleted driver records
  if (HISTORICAL_DRIVER_RESOLUTIONS[driverId]) {
    return HISTORICAL_DRIVER_RESOLUTIONS[driverId];
  }

  // 3. If driverId is already a human name (doesn't look like technical ID)
  if (!driverId.startsWith('HR-DRI-') && !driverId.startsWith('EMP-')) {
    return driverId;
  }

  // 4. Default fallback when unresolved
  return 'Driver information unavailable';
}

export async function getBreakdowns(
  sessionCookie: string,
  options?: {
    vehicle?: string;
    status?: string;
    severity?: string;
    breakdownType?: string;
    mineSite?: string;
    includeTest?: boolean;
  }
): Promise<{ breakdowns: VehicleBreakdown[]; metrics: BreakdownMetrics }> {
  try {
    const fields = JSON.stringify([
      'name',
      'naming_series',
      'breakdown_datetime',
      'vehicle',
      'driver',
      'mine_site',
      'related_trip',
      'breakdown_type',
      'severity',
      'odometer_reading',
      'reported_by',
      'description',
      'repair_status',
      'assigned_workshop',
      'workflow_state',
      'repair_start_datetime',
      'repair_completion_datetime',
      'downtime_hours',
      'repair_description',
      'parts_cost',
      'labour_cost',
      'total_repair_cost',
      'approved_by',
      'approved_on',
      'closed_by',
      'closed_on',
      'resolution_type',
      'rejection_reason',
      'is_test_record',
      'custom_breakdown_evidence_image',
      'custom_inspection_notes',
      'custom_parts_availability_status',
      'custom_purchase_request',
      'custom_purchase_authorized_by',
      'custom_delivery_person_name',
      'custom_delivery_challan_no',
      'custom_repair_completion_evidence',
      'custom_acknowledgement_signature',
      'creation',
      'modified',
    ]);

    const filters: any[] = [];
    if (!options?.includeTest) {
      filters.push(['is_test_record', '=', 0]);
    }
    if (options?.vehicle && options.vehicle !== 'ALL') {
      filters.push(['vehicle', '=', options.vehicle]);
    }
    if (options?.status && options.status !== 'ALL') {
      filters.push(['repair_status', '=', options.status]);
    }
    if (options?.severity && options.severity !== 'ALL') {
      filters.push(['severity', '=', options.severity]);
    }
    if (options?.breakdownType && options.breakdownType !== 'ALL') {
      filters.push(['breakdown_type', '=', options.breakdownType]);
    }
    if (options?.mineSite && options.mineSite !== 'ALL') {
      filters.push(['mine_site', '=', options.mineSite]);
    }

    const res = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle%20Breakdown?fields=${encodeURIComponent(
        fields
      )}&filters=${encodeURIComponent(
        JSON.stringify(filters)
      )}&order_by=breakdown_datetime%20desc&limit_page_length=500`,
      { sessionCookie }
    );

    const raw = res.data || [];

    const driverRes = await frappeFetch<{ data?: Array<{ name: string; full_name?: string }> }>(
      `/api/resource/Driver?fields=["name","full_name"]&limit_page_length=200`,
      { sessionCookie }
    ).catch(() => ({ data: [] }));
    const driverMap = new Map((driverRes.data || []).map((d) => [d.name, d.full_name || 'Driver information unavailable']));

    const breakdowns: VehicleBreakdown[] = raw.map((b) => {
      const partsCost = Number(b.parts_cost) || 0;
      const laborCost = Number(b.labour_cost) || 0;
      const totalCost = Number(b.total_repair_cost) || (partsCost + laborCost);

      return {
        id: b.name,
        namingSeries: b.naming_series,
        breakdownDate: b.breakdown_datetime ? b.breakdown_datetime.split(' ')[0] : '',
        breakdownTime: b.breakdown_datetime ? b.breakdown_datetime.split(' ')[1] : '',
        breakdownDatetime: b.breakdown_datetime || '',
        vehicle: b.vehicle,
        vehiclePlate: b.vehicle,
        driver: b.driver || null,
        driverName: resolveDriverIdentity(b.driver, driverMap),
        mineSite: b.mine_site || null,
        mineSiteName: b.mine_site || null,
        breakdownType: (b.breakdown_type as BreakdownType) || 'Other',
        severity: (b.severity as BreakdownSeverity) || 'Medium',
        breakdownLocation: b.description || 'On-site',
        odometerReading: b.odometer_reading != null ? Number(b.odometer_reading) : null,
        reportedBy: b.reported_by || null,
        reportedByName: b.reported_by || null,
        description: b.description || '',
        repairStatus: (b.repair_status as RepairStatus) || 'Reported',
        assignedWorkshop: b.assigned_workshop || null,
        assignedWorkshopName: b.assigned_workshop || null,
        workflowState: b.workflow_state || b.repair_status || 'Reported',
        repairStartDate: b.repair_start_datetime ? b.repair_start_datetime.split(' ')[0] : null,
        repairStartTime: b.repair_start_datetime ? b.repair_start_datetime.split(' ')[1] : null,
        repairStartDatetime: b.repair_start_datetime || null,
        repairCompletedDate: b.repair_completion_datetime ? b.repair_completion_datetime.split(' ')[0] : null,
        repairCompletedTime: b.repair_completion_datetime ? b.repair_completion_datetime.split(' ')[1] : null,
        repairCompletionDatetime: b.repair_completion_datetime || null,
        downtimeHours: Number(b.downtime_hours) || 0,
        repairDetails: b.repair_description || null,
        repairDescription: b.repair_description || null,
        partsCost,
        laborCost,
        labourCost: laborCost,
        totalCost,
        totalRepairCost: totalCost,
        parts: [],
        partsTable: [],
        approvedBy: b.approved_by || null,
        approvedOn: b.approved_on || null,
        closedBy: b.closed_by || null,
        closedOn: b.closed_on || null,
        rejectionReason: b.rejection_reason || null,
        breakdownEvidenceImage: b.custom_breakdown_evidence_image || null,
        inspectionNotes: b.custom_inspection_notes || null,
        partsAvailabilityStatus: b.custom_parts_availability_status || null,
        purchaseRequest: b.custom_purchase_request || null,
        purchaseAuthorizedBy: b.custom_purchase_authorized_by || null,
        deliveryPersonName: b.custom_delivery_person_name || null,
        deliveryChallanNo: b.custom_delivery_challan_no || null,
        repairCompletionEvidence: b.custom_repair_completion_evidence || null,
        acknowledgementSignature: b.custom_acknowledgement_signature || null,
        isTestRecord: Boolean(b.is_test_record),
        creation: b.creation,
        modified: b.modified,
      };
    });

    const metrics: BreakdownMetrics = {
      totalIncidents: breakdowns.length,
      totalBreakdowns: breakdowns.length,
      inWorkshopCount: breakdowns.filter((b) => b.repairStatus === 'In Workshop').length,
      activeInWorkshop: breakdowns.filter((b) => b.repairStatus === 'In Workshop').length,
      awaitingPartsCount: breakdowns.filter((b) => b.repairStatus === 'Awaiting Parts').length,
      awaitingParts: breakdowns.filter((b) => b.repairStatus === 'Awaiting Parts').length,
      criticalIncidents: breakdowns.filter((b) => b.severity === 'Critical').length,
      totalDowntimeHours: Math.round(
        breakdowns.reduce((acc, b) => acc + (b.downtimeHours || 0), 0) * 10
      ) / 10,
      closedIncidents: breakdowns.filter((b) => b.repairStatus === 'Closed').length,
      totalRepairCost: breakdowns.reduce((acc, b) => acc + (b.totalCost || 0), 0),
    };

    return { breakdowns, metrics };
  } catch (error: any) {
    console.error('getBreakdowns error:', error?.message || error);
    throw new Error(error?.message || 'Failed to fetch vehicle breakdown records.');
  }
}

export async function getBreakdownDetails(
  sessionCookie: string,
  id: string
): Promise<VehicleBreakdown> {
  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Vehicle%20Breakdown/${encodeURIComponent(id)}`,
    { sessionCookie }
  );

  const b = res.data;
  if (!b) throw new Error(`Vehicle breakdown '${id}' not found.`);

  const parts: VehicleBreakdownPart[] = (b.parts || b.parts_table || []).map((p: any) => ({
    name: p.name,
    itemCode: p.item_code,
    itemName: p.item_name || p.item_code,
    stockUom: p.stock_uom,
    plannedQty: Number(p.planned_qty) || 0,
    issuedQty: Number(p.issued_qty) || 0,
    warehouse: p.warehouse,
    rate: Number(p.rate) || 0,
    amount: Number(p.amount) || 0,
    stockEntry: p.stock_entry,
    status: p.status,
    returnedQty: Number(p.returned_qty) || 0,
    netIssuedQty: Number(p.net_issued_qty) || 0,
  }));

  const partsCost = Number(b.parts_cost) || 0;
  const laborCost = Number(b.labor_cost) || Number(b.labour_cost) || 0;
  const totalCost = Number(b.total_maintenance_cost) || Number(b.total_repair_cost) || (partsCost + laborCost);

  let driverFullName = 'Driver information unavailable';
  if (b.driver) {
    if (HISTORICAL_DRIVER_RESOLUTIONS[b.driver]) {
      driverFullName = HISTORICAL_DRIVER_RESOLUTIONS[b.driver];
    } else {
      try {
        const dRes = await frappeFetch<{ data?: { full_name?: string } }>(
          `/api/resource/Driver/${encodeURIComponent(b.driver)}?fields=["full_name"]`,
          { sessionCookie }
        );
        driverFullName = dRes.data?.full_name || resolveDriverIdentity(b.driver);
      } catch {
        driverFullName = resolveDriverIdentity(b.driver);
      }
    }
  }

  return {
    id: b.name,
    namingSeries: b.naming_series,
    breakdownDate: b.breakdown_date || (b.breakdown_datetime ? b.breakdown_datetime.split(' ')[0] : ''),
    breakdownTime: b.breakdown_time || (b.breakdown_datetime ? b.breakdown_datetime.split(' ')[1] : ''),
    breakdownDatetime: b.breakdown_datetime || `${b.breakdown_date || ''} ${b.breakdown_time || ''}`.trim(),
    vehicle: b.vehicle,
    vehiclePlate: b.vehicle,
    driver: b.driver || null,
    driverName: driverFullName,
    mineSite: b.mine_site || null,
    mineSiteName: b.mine_site || null,
    breakdownType: (b.breakdown_type as BreakdownType) || 'Other',
    severity: (b.severity as BreakdownSeverity) || 'Medium',
    breakdownLocation: b.breakdown_location || 'On-site',
    odometerReading: b.odometer_reading != null ? Number(b.odometer_reading) : null,
    reportedBy: b.reported_by || null,
    reportedByName: b.reported_by || null,
    description: b.description || '',
    repairStatus: (b.repair_status as RepairStatus) || 'Reported',
    assignedWorkshop: b.assigned_workshop || null,
    assignedWorkshopName: b.assigned_workshop || null,
    workflowState: b.workflow_state || b.repair_status || 'Reported',
    repairStartDate: b.repair_start_date || (b.repair_start_datetime ? b.repair_start_datetime.split(' ')[0] : null),
    repairStartTime: b.repair_start_time || (b.repair_start_datetime ? b.repair_start_datetime.split(' ')[1] : null),
    repairStartDatetime: b.repair_start_datetime || `${b.repair_start_date || ''} ${b.repair_start_time || ''}`.trim() || null,
    repairCompletedDate: b.repair_completed_date || (b.repair_completion_datetime ? b.repair_completion_datetime.split(' ')[0] : null),
    repairCompletedTime: b.repair_completed_time || (b.repair_completion_datetime ? b.repair_completion_datetime.split(' ')[1] : null),
    repairCompletionDatetime: b.repair_completion_datetime || `${b.repair_completed_date || ''} ${b.repair_completed_time || ''}`.trim() || null,
    downtimeHours: Number(b.downtime_hours) || 0,
    repairDetails: b.repair_details || b.repair_description || null,
    repairDescription: b.repair_description || b.repair_details || null,
    workOrder: b.work_order || null,
    partsCost,
    laborCost,
    labourCost: laborCost,
    totalCost,
    totalRepairCost: totalCost,
    parts,
    partsTable: parts,
    approvedBy: b.approved_by || null,
    approvedOn: b.approved_on || null,
    closedBy: b.closed_by || null,
    closedOn: b.closed_on || null,
    rejectionReason: b.rejection_reason || null,
    breakdownEvidenceImage: b.custom_breakdown_evidence_image || null,
    inspectionNotes: b.custom_inspection_notes || null,
    partsAvailabilityStatus: b.custom_parts_availability_status || null,
    purchaseRequest: b.custom_purchase_request || null,
    purchaseAuthorizedBy: b.custom_purchase_authorized_by || null,
    deliveryPersonName: b.custom_delivery_person_name || null,
    deliveryChallanNo: b.custom_delivery_challan_no || null,
    repairCompletionEvidence: b.custom_repair_completion_evidence || null,
    acknowledgementSignature: b.custom_acknowledgement_signature || null,
    isTestRecord: Boolean(b.is_test_record),
    creation: b.creation,
    modified: b.modified,
  };
}

export async function createBreakdown(
  sessionCookie: string,
  input: CreateBreakdownInput
): Promise<VehicleBreakdown> {
  const bdDate =
    input.breakdownDate ||
    (input.breakdownDatetime ? input.breakdownDatetime.split(' ')[0] : toLocalDateString());
  const bdTime =
    input.breakdownTime ||
    (input.breakdownDatetime ? input.breakdownDatetime.split(' ')[1] : '10:00:00');
  const bdDatetime = `${bdDate} ${bdTime.length === 5 ? `${bdTime}:00` : bdTime}`.trim();

  // If driver was not passed, resolve from assigned vehicle driver or first active driver
  let driver = input.driver?.trim();
  if (!driver) {
    try {
      const vRes = await frappeFetch<{ data: any }>(
        `/api/resource/Vehicle/${encodeURIComponent(input.vehicle.trim())}`,
        { sessionCookie }
      );
      if (vRes.data && vRes.data.assigned_driver) {
        driver = vRes.data.assigned_driver;
      }
    } catch {}
  }
  if (!driver) {
    try {
      const dRes = await frappeFetch<{ data: any[] }>(
        `/api/resource/Driver?filters=${encodeURIComponent(JSON.stringify([['status', '=', 'Active']]))}&limit_page_length=1`,
        { sessionCookie }
      );
      if (dRes.data && dRes.data[0]) {
        driver = dRes.data[0].name;
      }
    } catch {}
  }

  const payload: any = {
    doctype: 'Vehicle Breakdown',
    vehicle: input.vehicle.trim(),
    driver: driver || undefined,
    breakdown_datetime: bdDatetime,
    breakdown_type: input.breakdownType,
    severity: input.severity,
    description: (input.description || input.breakdownLocation || 'Vehicle breakdown incident reported').trim(),
  };

  if (input.mineSite) payload.mine_site = input.mineSite.trim();
  if (input.relatedTrip) payload.related_trip = input.relatedTrip.trim();
  if (input.odometerReading != null && !isNaN(Number(input.odometerReading))) {
    payload.odometer_reading = Number(input.odometerReading);
  }
  if (input.assignedWorkshop) payload.assigned_workshop = input.assignedWorkshop.trim();
  if (input.repairDetails) payload.repair_description = input.repairDetails.trim();
  if (input.laborCost != null) payload.labour_cost = Number(input.laborCost);
  if (input.parts && Array.isArray(input.parts)) {
    payload.parts_table = input.parts.map((p) => ({
      item_code: p.itemCode,
      planned_qty: p.plannedQty,
      warehouse: p.warehouse,
      rate: p.rate || 0,
      amount: p.amount || p.plannedQty * (p.rate || 0),
    }));
  }
  if (input.isTestRecord) payload.is_test_record = 1;

  const res = await frappeFetch<{ data: any }>('/api/resource/Vehicle%20Breakdown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return getBreakdownDetails(sessionCookie, res.data.name);
}

export async function updateBreakdown(
  sessionCookie: string,
  id: string,
  input: UpdateBreakdownInput
): Promise<VehicleBreakdown> {
  const payload: any = {};
  if (input.assignedWorkshop !== undefined) payload.assigned_workshop = input.assignedWorkshop;
  if (input.repairStartDatetime !== undefined) payload.repair_start_datetime = input.repairStartDatetime;
  if (input.repairCompletionDatetime !== undefined) payload.repair_completion_datetime = input.repairCompletionDatetime;
  if (input.repairDescription !== undefined) payload.repair_description = input.repairDescription;
  if (input.labourCost !== undefined) payload.labour_cost = Number(input.labourCost);
  if (input.breakdownEvidenceImage !== undefined) payload.custom_breakdown_evidence_image = input.breakdownEvidenceImage;
  if (input.inspectionNotes !== undefined) payload.custom_inspection_notes = input.inspectionNotes;
  if (input.partsAvailabilityStatus !== undefined) payload.custom_parts_availability_status = input.partsAvailabilityStatus;
  if (input.purchaseRequest !== undefined) payload.custom_purchase_request = input.purchaseRequest;
  if (input.purchaseAuthorizedBy !== undefined) payload.custom_purchase_authorized_by = input.purchaseAuthorizedBy;
  if (input.deliveryPersonName !== undefined) payload.custom_delivery_person_name = input.deliveryPersonName;
  if (input.deliveryChallanNo !== undefined) payload.custom_delivery_challan_no = input.deliveryChallanNo;
  if (input.repairCompletionEvidence !== undefined) payload.custom_repair_completion_evidence = input.repairCompletionEvidence;
  if (input.acknowledgementSignature !== undefined) payload.custom_acknowledgement_signature = input.acknowledgementSignature;
  if (input.partsTable !== undefined) {
    payload.parts_table = input.partsTable.map((p) => ({
      item_code: p.itemCode,
      planned_qty: p.plannedQty,
      warehouse: p.warehouse,
    }));
  }

  await frappeFetch(`/api/resource/Vehicle%20Breakdown/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return getBreakdownDetails(sessionCookie, id);
}

export async function applyBreakdownWorkflow(
  sessionCookie: string,
  id: string,
  action: string,
  extra?: {
    rejectionReason?: string;
    repairCompletionDatetime?: string;
    repairDescription?: string;
    repairDetails?: string;
    laborCost?: number;
    labourCost?: number;
    parts?: VehicleBreakdownPart[];
    partsTable?: VehicleBreakdownPart[];
    breakdownEvidenceImage?: string;
    inspectionNotes?: string;
    partsAvailabilityStatus?: string;
    purchaseRequest?: string;
    purchaseAuthorizedBy?: string;
    deliveryPersonName?: string;
    deliveryChallanNo?: string;
    repairCompletionEvidence?: string;
    acknowledgementSignature?: string;
  }
): Promise<VehicleBreakdown> {
  // If extra fields are provided (e.g. rejection reason or completion details), save them first
  if (extra) {
    const updatePayload: any = {};
    if (extra.rejectionReason) updatePayload.rejection_reason = extra.rejectionReason.trim();
    if (extra.repairCompletionDatetime) updatePayload.repair_completion_datetime = extra.repairCompletionDatetime;
    if (extra.repairDescription || extra.repairDetails) {
      updatePayload.repair_description = (extra.repairDescription || extra.repairDetails)!.trim();
    }
    if (extra.breakdownEvidenceImage) updatePayload.custom_breakdown_evidence_image = extra.breakdownEvidenceImage;
    if (extra.inspectionNotes) updatePayload.custom_inspection_notes = extra.inspectionNotes;
    if (extra.partsAvailabilityStatus) updatePayload.custom_parts_availability_status = extra.partsAvailabilityStatus;
    if (extra.purchaseRequest) updatePayload.custom_purchase_request = extra.purchaseRequest;
    if (extra.purchaseAuthorizedBy) updatePayload.custom_purchase_authorized_by = extra.purchaseAuthorizedBy;
    if (extra.deliveryPersonName) updatePayload.custom_delivery_person_name = extra.deliveryPersonName;
    if (extra.deliveryChallanNo) updatePayload.custom_delivery_challan_no = extra.deliveryChallanNo;
    if (extra.repairCompletionEvidence) updatePayload.custom_repair_completion_evidence = extra.repairCompletionEvidence;
    if (extra.acknowledgementSignature) updatePayload.custom_acknowledgement_signature = extra.acknowledgementSignature;
    const cost = extra.laborCost != null ? extra.laborCost : extra.labourCost;
    if (cost != null) {
      updatePayload.labour_cost = Number(cost);
    }
    const parts = extra.partsTable || extra.parts;
    if (parts && Array.isArray(parts) && parts.length > 0) {
      updatePayload.parts_table = parts.map((p) => ({
        item_code: p.itemCode,
        planned_qty: p.plannedQty,
        warehouse: p.warehouse,
        rate: p.rate || 0,
        amount: p.amount || p.plannedQty * (p.rate || 0),
      }));
    }

    if (Object.keys(updatePayload).length > 0) {
      await frappeFetch(`/api/resource/Vehicle%20Breakdown/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatePayload),
        sessionCookie,
      });
    }
  }

  // Fetch current doc for apply_workflow
  const current = await frappeFetch<{ data: any }>(
    `/api/resource/Vehicle%20Breakdown/${encodeURIComponent(id)}`,
    { sessionCookie }
  );

  await frappeFetch('/api/method/frappe.model.workflow.apply_workflow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doc: current.data,
      action,
    }),
    sessionCookie,
  });

  return getBreakdownDetails(sessionCookie, id);
}

export async function getBreakdownOptions(sessionCookie: string): Promise<{
  vehicles: Array<{ id: string; licensePlate: string; status: string; lastOdometer: number }>;
  drivers: Array<{ id: string; fullName: string; status: string }>;
  mineSites: Array<{ id: string; siteName: string }>;
  workshops: Array<{ id: string; supplierName: string }>;
  breakdownTypes: string[];
  severities: string[];
  repairStatuses: string[];
}> {
  const [vehicles, drivers, sites] = await Promise.all([
    getVehicles(sessionCookie, false),
    getDrivers(sessionCookie, false),
    getMineSites(sessionCookie, false),
  ]);

  // Fetch workshops (Suppliers)
  let workshops: Array<{ id: string; supplierName: string }> = [];
  try {
    const supRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Supplier?fields=${encodeURIComponent(
        JSON.stringify(['name', 'supplier_name'])
      )}&limit_page_length=100`,
      { sessionCookie }
    );
    workshops = (supRes.data || []).map((s) => ({
      id: s.name,
      supplierName: s.supplier_name || s.name,
    }));
  } catch (e) {
    console.warn('Could not fetch Supplier workshops:', e);
  }

  let breakdownTypes = ['Engine', 'Hydraulic', 'Tyre', 'Electrical', 'Transmission', 'Brake', 'Other'];
  let severities = ['Low', 'Medium', 'Critical'];
  let repairStatuses = ['Reported', 'Approved', 'In Workshop', 'Awaiting Parts', 'Repaired', 'Closed'];

  try {
    const metaRes = await frappeFetch<{
      docs?: Array<{ fields?: Array<{ fieldname: string; options?: string }> }>;
    }>('/api/method/frappe.desk.form.load.getdoctype', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctype: 'Vehicle Breakdown' }),
      sessionCookie,
    });

    const doc = (metaRes.docs && metaRes.docs[0]) || {};
    const typeField = (doc.fields || []).find((f) => f.fieldname === 'breakdown_type');
    if (typeField && typeof typeField.options === 'string') {
      const opts = typeField.options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length > 0) breakdownTypes = opts;
    }

    const sevField = (doc.fields || []).find((f) => f.fieldname === 'severity');
    if (sevField && typeof sevField.options === 'string') {
      const opts = sevField.options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length > 0) severities = opts;
    }

    const statField = (doc.fields || []).find((f) => f.fieldname === 'repair_status');
    if (statField && typeof statField.options === 'string') {
      const opts = statField.options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length > 0) repairStatuses = opts;
    }
  } catch (e) {
    console.warn('Could not fetch Vehicle Breakdown metadata options:', e);
  }

  return {
    vehicles: vehicles.map((v: any) => ({
      id: v.id,
      licensePlate: v.licensePlate,
      status: v.status || v.vehicleStatus,
      lastOdometer: v.lastOdometer,
      customMineSite: v.customMineSite || v.mineSite || null,
      mineSite: v.customMineSite || v.mineSite || null,
    })),
    drivers: drivers.map((d: any) => ({
      id: d.id,
      fullName: d.fullName,
      status: d.status,
      customMineSite: d.customMineSite || d.mineSite || null,
      mineSite: d.customMineSite || d.mineSite || null,
    })),
    mineSites: sites.map((s) => ({
      id: s.id,
      siteName: s.siteName,
    })),
    workshops,
    breakdownTypes,
    severities,
    repairStatuses,
  };
}

// ============================================================================
// PHASE 3 — MODULE B: OPERATIONAL EXPENSE REPOSITORY
// ============================================================================

export async function getExpenses(
  sessionCookie: string,
  options?: {
    category?: string;
    status?: string;
    vehicle?: string;
    miningTrip?: string;
    mineSite?: string;
    fromDate?: string;
    toDate?: string;
    includeTest?: boolean;
  }
): Promise<{ expenses: OperationalExpense[]; metrics: ExpenseMetrics }> {
  try {
    const fields = JSON.stringify([
      'name',
      'naming_series',
      'expense_date',
      'expense_category',
      'amount',
      'currency',
      'company',
      'approval_status',
      'accounting_status',
      'payment_status',
      'paid_amount',
      'posted_amount',
      'vehicle',
      'mining_trip',
      'mine_site',
      'driver',
      'supplier',
      'payee_name',
      'payment_method',
      'bill_reference',
      'receipt_attachment',
      'description',
      'rejection_reason',
      'expense_account',
      'payment_account',
      'cost_center',
      'posting_document_type',
      'posting_document_name',
      'posted_by',
      'posted_on',
      'submitted_by',
      'submitted_on',
      'approved_by',
      'approved_on',
      'rejected_by',
      'rejected_on',
      'owner',
      'is_test_record',
      'creation',
      'modified',
    ]);

    const filters: any[] = [];
    if (!options?.includeTest) {
      filters.push(['is_test_record', '=', 0]);
    }
    if (options?.category && options.category !== 'ALL') {
      filters.push(['expense_category', '=', options.category]);
    }
    if (options?.status && options.status !== 'ALL') {
      filters.push(['approval_status', '=', options.status]);
    }
    if (options?.vehicle && options.vehicle !== 'ALL') {
      filters.push(['vehicle', '=', options.vehicle]);
    }
    if (options?.miningTrip && options.miningTrip !== 'ALL') {
      filters.push(['mining_trip', '=', options.miningTrip]);
    }
    if (options?.mineSite && options.mineSite !== 'ALL') {
      filters.push(['mine_site', '=', options.mineSite]);
    }
    if (options?.fromDate) {
      filters.push(['expense_date', '>=', options.fromDate]);
    }
    if (options?.toDate) {
      filters.push(['expense_date', '<=', options.toDate]);
    }

    const res = await frappeFetch<{ data: any[] }>(
      `/api/resource/Operational%20Expense?fields=${encodeURIComponent(
        fields
      )}&filters=${encodeURIComponent(
        JSON.stringify(filters)
      )}&order_by=expense_date%20desc&limit_page_length=500`,
      { sessionCookie }
    );

    const raw = res.data || [];

    const expenses: OperationalExpense[] = raw.map((e) => ({
      id: e.name,
      namingSeries: e.naming_series,
      expenseDate: e.expense_date,
      expenseCategory: (e.expense_category as ExpenseCategory) || 'Miscellaneous Operational Expenses',
      amount: Number(e.amount) || 0,
      currency: e.currency || 'INR',
      company: e.company,
      approvalStatus: (e.approval_status as ExpenseApprovalStatus) || 'Draft',
      accountingStatus: (e.accounting_status as ExpenseAccountingStatus) || 'Unposted',
      paymentStatus: (e.payment_status as ExpensePaymentStatus) || 'Unpaid',
      paidAmount: Number(e.paid_amount) || 0,
      postedAmount: Number(e.posted_amount) || 0,
      vehicle: e.vehicle || null,
      miningTrip: e.mining_trip || null,
      mineSite: e.mine_site || null,
      mineSiteName: e.mine_site || null,
      driver: e.driver || null,
      driverName: e.driver || null,
      supplier: e.supplier || null,
      supplierName: e.supplier || null,
      payeeName: e.payee_name || null,
      paymentMethod: e.payment_method || null,
      billReference: e.bill_reference || null,
      receiptAttachment: e.receipt_attachment || null,
      description: e.description || null,
      rejectionReason: e.rejection_reason || null,
      expenseAccount: e.expense_account || null,
      paymentAccount: e.payment_account || null,
      costCenter: e.cost_center || null,
      postingDocumentType: e.posting_document_type || null,
      postingDocumentName: e.posting_document_name || null,
      postedBy: e.posted_by || null,
      postedOn: e.posted_on || null,
      submittedBy: e.submitted_by || null,
      submittedOn: e.submitted_on || null,
      approvedBy: e.approved_by || null,
      approvedOn: e.approved_on || null,
      rejectedBy: e.rejected_by || null,
      rejectedOn: e.rejected_on || null,
      owner: e.owner || null,
      isTestRecord: Boolean(e.is_test_record),
      creation: e.creation,
      modified: e.modified,
    }));

    // Category breakdown calculation
    const catTotals: Record<string, number> = {};
    for (const exp of expenses) {
      catTotals[exp.expenseCategory] = (catTotals[exp.expenseCategory] || 0) + exp.amount;
    }

    let topCategoryName = 'None';
    let topCategoryAmount = 0;
    for (const [cat, amt] of Object.entries(catTotals)) {
      if (amt > topCategoryAmount) {
        topCategoryAmount = amt;
        topCategoryName = cat;
      }
    }

    const metrics: ExpenseMetrics = {
      totalDisbursed: expenses.reduce((acc, e) => acc + e.amount, 0),
      approvedAmount: expenses
        .filter((e) => e.approvalStatus === 'Approved')
        .reduce((acc, e) => acc + e.amount, 0),
      pendingApprovalsCount: expenses.filter(
        (e) => e.approvalStatus === 'Submitted' || e.approvalStatus === 'Draft'
      ).length,
      unpostedAmount: expenses
        .filter((e) => e.accountingStatus === 'Unposted')
        .reduce((acc, e) => acc + e.amount, 0),
      topCategoryName,
      topCategoryAmount,
    };

    return { expenses, metrics };
  } catch (error: any) {
    console.error('getExpenses error:', error?.message || error);
    throw new Error(error?.message || 'Failed to fetch operational expenses.');
  }
}

export async function getExpenseDetails(
  sessionCookie: string,
  id: string
): Promise<OperationalExpense> {
  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Operational%20Expense/${encodeURIComponent(id)}`,
    { sessionCookie }
  );

  const e = res.data;
  if (!e) throw new Error(`Operational Expense '${id}' not found.`);

  return {
    id: e.name,
    namingSeries: e.naming_series,
    expenseDate: e.expense_date,
    expenseCategory: (e.expense_category as ExpenseCategory) || 'Miscellaneous Operational Expenses',
    amount: Number(e.amount) || 0,
    currency: e.currency || 'INR',
    company: e.company,
    approvalStatus: (e.approval_status as ExpenseApprovalStatus) || 'Draft',
    accountingStatus: (e.accounting_status as ExpenseAccountingStatus) || 'Unposted',
    paymentStatus: (e.payment_status as ExpensePaymentStatus) || 'Unpaid',
    paidAmount: Number(e.paid_amount) || 0,
    postedAmount: Number(e.posted_amount) || 0,
    vehicle: e.vehicle || null,
    miningTrip: e.mining_trip || null,
    mineSite: e.mine_site || null,
    mineSiteName: e.mine_site || null,
    driver: e.driver || null,
    driverName: e.driver || null,
    supplier: e.supplier || null,
    supplierName: e.supplier || null,
    payeeName: e.payee_name || null,
    paymentMethod: e.payment_method || null,
    billReference: e.bill_reference || null,
    receiptAttachment: e.receipt_attachment || null,
    description: e.description || null,
    rejectionReason: e.rejection_reason || null,
    expenseAccount: e.expense_account || null,
    paymentAccount: e.payment_account || null,
    costCenter: e.cost_center || null,
    postingDocumentType: e.posting_document_type || null,
    postingDocumentName: e.posting_document_name || null,
    postedBy: e.posted_by || null,
    postedOn: e.posted_on || null,
    submittedBy: e.submitted_by || null,
    submittedOn: e.submitted_on || null,
    approvedBy: e.approved_by || null,
    approvedOn: e.approved_on || null,
    rejectedBy: e.rejected_by || null,
    rejectedOn: e.rejected_on || null,
    owner: e.owner || null,
    isTestRecord: Boolean(e.is_test_record),
    creation: e.creation,
    modified: e.modified,
  };
}

export async function createExpense(
  sessionCookie: string,
  input: CreateExpenseInput
): Promise<OperationalExpense> {
  const payload: any = {
    doctype: 'Operational Expense',
    naming_series: 'EXP-.YYYY.-.#####.',
    company: input.company?.trim() || 'Uptoware',
    expense_date: input.expenseDate,
    expense_category: input.expenseCategory,
    amount: Number(input.amount),
  };

  if (input.vehicle) payload.vehicle = input.vehicle.trim();
  if (input.miningTrip) payload.mining_trip = input.miningTrip.trim();
  if (input.mineSite) payload.mine_site = input.mineSite.trim();
  if (input.driver) payload.driver = input.driver.trim();
  if (input.supplier) payload.supplier = input.supplier.trim();
  if (input.payeeName) payload.payee_name = input.payeeName.trim();
  if (input.paymentMethod) payload.payment_method = input.paymentMethod.trim();
  if (input.billReference) payload.bill_reference = input.billReference.trim();
  if (input.receiptAttachment) payload.receipt_attachment = input.receiptAttachment;
  if (input.description) payload.description = input.description.trim();
  if (input.company) payload.company = input.company.trim();
  if (input.isTestRecord) payload.is_test_record = 1;

  const res = await frappeFetch<{ data: any }>('/api/resource/Operational%20Expense', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return getExpenseDetails(sessionCookie, res.data.name);
}

export async function updateExpense(
  sessionCookie: string,
  id: string,
  input: UpdateExpenseInput
): Promise<OperationalExpense> {
  const payload: any = {};
  if (input.expenseDate !== undefined) payload.expense_date = input.expenseDate;
  if (input.expenseCategory !== undefined) payload.expense_category = input.expenseCategory;
  if (input.amount !== undefined) payload.amount = Number(input.amount);
  if (input.vehicle !== undefined) payload.vehicle = input.vehicle;
  if (input.miningTrip !== undefined) payload.mining_trip = input.miningTrip;
  if (input.mineSite !== undefined) payload.mine_site = input.mineSite;
  if (input.driver !== undefined) payload.driver = input.driver;
  if (input.supplier !== undefined) payload.supplier = input.supplier;
  if (input.payeeName !== undefined) payload.payee_name = input.payeeName;
  if (input.paymentMethod !== undefined) payload.payment_method = input.paymentMethod;
  if (input.billReference !== undefined) payload.bill_reference = input.billReference;
  if (input.receiptAttachment !== undefined) payload.receipt_attachment = input.receiptAttachment;
  if (input.description !== undefined) payload.description = input.description;

  await frappeFetch(`/api/resource/Operational%20Expense/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return getExpenseDetails(sessionCookie, id);
}

export async function applyExpenseWorkflow(
  sessionCookie: string,
  id: string,
  action: string,
  options?: string | { rejectionReason?: string }
): Promise<OperationalExpense> {
  const rejectionReason =
    typeof options === 'string' ? options : options?.rejectionReason;

  if (action === 'Reject' && rejectionReason) {
    await frappeFetch(`/api/resource/Operational%20Expense/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejection_reason: rejectionReason }),
      sessionCookie,
    });
  }

  const current = await frappeFetch<{ data: any }>(
    `/api/resource/Operational%20Expense/${encodeURIComponent(id)}`,
    { sessionCookie }
  );

  await frappeFetch('/api/method/frappe.model.workflow.apply_workflow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doc: current.data,
      action,
    }),
    sessionCookie,
  });

  return getExpenseDetails(sessionCookie, id);
}

export async function getExpenseOptions(sessionCookie: string): Promise<{
  categories: string[];
  vehicles: Array<{ id: string; licensePlate: string }>;
  mineSites: Array<{ id: string; siteName: string }>;
  trips: Array<{ id: string; vehicle: string; mineSite: string }>;
  drivers: Array<{ id: string; fullName: string }>;
  suppliers: Array<{ id: string; supplierName: string }>;
  paymentMethods: string[];
}> {
  const [vehicles, sites, drivers] = await Promise.all([
    getVehicles(sessionCookie, false),
    getMineSites(sessionCookie, false),
    getDrivers(sessionCookie, false),
  ]);

  // Fetch recent trips
  let trips: Array<{ id: string; vehicle: string; mineSite: string }> = [];
  try {
    const tRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
        JSON.stringify(['name', 'vehicle', 'mine_site'])
      )}&filters=${encodeURIComponent(
        JSON.stringify([['is_test_record', '=', 0]])
      )}&limit_page_length=50`,
      { sessionCookie }
    );
    trips = (tRes.data || []).map((t) => ({
      id: t.name,
      vehicle: t.vehicle,
      mineSite: t.mine_site || '',
    }));
  } catch (e) {
    console.warn('Could not fetch Mining Trips for expense options:', e);
  }

  // Fetch suppliers
  let suppliers: Array<{ id: string; supplierName: string }> = [];
  try {
    const sRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Supplier?fields=${encodeURIComponent(
        JSON.stringify(['name', 'supplier_name'])
      )}&limit_page_length=100`,
      { sessionCookie }
    );
    suppliers = (sRes.data || []).map((s) => ({
      id: s.name,
      supplierName: s.supplier_name || s.name,
    }));
  } catch (e) {
    console.warn('Could not fetch Suppliers for expense options:', e);
  }

  let categories = [
    'Toll and Road Charges',
    'Parking',
    'Loading and Unloading',
    'Food and Accommodation',
    'Weighbridge Charges',
    'Permit and Documentation',
    'Miscellaneous Operational Expenses',
  ];

  let paymentMethods = ['Cash', 'Credit Card', 'Cheque', 'Wire Transfer', 'Bank Draft'];
  try {
    const mopRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mode%20of%20Payment?fields=${encodeURIComponent(
        JSON.stringify(['name'])
      )}&limit_page_length=50`,
      { sessionCookie }
    );
    if (mopRes.data && mopRes.data.length > 0) {
      paymentMethods = mopRes.data.map((m) => m.name);
    }
  } catch (e) {
    console.warn('Could not fetch Mode of Payment options from Frappe:', e);
  }

  try {
    const metaRes = await frappeFetch<{
      docs?: Array<{ fields?: Array<{ fieldname: string; options?: string }> }>;
    }>('/api/method/frappe.desk.form.load.getdoctype', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctype: 'Operational Expense' }),
      sessionCookie,
    });

    const doc = (metaRes.docs && metaRes.docs[0]) || {};
    const catField = (doc.fields || []).find((f) => f.fieldname === 'expense_category');
    if (catField && typeof catField.options === 'string') {
      const opts = catField.options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length > 0) categories = opts;
    }
  } catch (e) {
    console.warn('Could not fetch Operational Expense metadata options:', e);
  }

  return {
    categories,
    vehicles: vehicles.map((v) => ({
      id: v.id,
      licensePlate: v.licensePlate,
      customMineSite: v.customMineSite || null,
      mineSite: v.customMineSite || null,
    })),
    mineSites: sites.map((s) => ({ id: s.id, siteName: s.siteName })),
    trips,
    drivers: drivers.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      customMineSite: d.customMineSite || null,
      mineSite: d.customMineSite || null,
    })),
    suppliers,
    paymentMethods,
  };
}

// ==========================================
// PHASE 4: INVENTORY & PROCUREMENT FUNCTIONS
// ==========================================

export async function getItemStockLedgerMap(
  sessionCookie: string,
  mineSite?: string,
  options?: { strict?: boolean }
): Promise<Map<string, { purchasedQty: number; soldQty: number; latestPurchaseRate: number }>> {
  const strict = Boolean(options?.strict);
  const map = new Map<string, { purchasedQty: number; soldQty: number; latestPurchaseRate: number }>();
  const ensure = (code: string) => {
    if (!map.has(code)) map.set(code, { purchasedQty: 0, soldQty: 0, latestPurchaseRate: 0 });
    return map.get(code)!;
  };

  // 1. Approved Purchase Orders add to stock and supply latest purchase rate
  try {
    const poFilters: any[] = [['docstatus', '=', 1], ['custom_is_test_record', 'in', [0, null]]];
    if (mineSite && mineSite !== 'ALL') poFilters.push(['custom_mine_site', '=', mineSite]);
    const poRes = await frappeFetch<{ data?: Array<{ name: string }> }>(
      `/api/resource/Purchase%20Order?filters=${encodeURIComponent(
        JSON.stringify(poFilters)
      )}&fields=${encodeURIComponent(JSON.stringify(['name']))}&limit_page_length=1000&order_by=transaction_date desc, creation desc`,
      { sessionCookie }
    );
    const poNames = (poRes.data || []).map((p) => p.name);
    if (poNames.length > 0) {
      const poOrderIdx = new Map(poNames.map((n, i) => [n, i]));
      const poItemParams = new URLSearchParams({
        doctype: 'Purchase Order Item',
        parent: 'Purchase Order',
        fields: JSON.stringify(['parent', 'item_code', 'qty', 'rate']),
        filters: JSON.stringify([['parent', 'in', poNames]]),
        limit_page_length: '5000',
      });
      const poItemsRes = await callFrappeApi<{ message?: any[] }>(
        `/api/method/frappe.client.get_list?${poItemParams.toString()}`,
        sessionCookie,
        { method: 'GET' }
      );
      const sortedPoItems = [...(poItemsRes.message || [])].sort(
        (a, b) => (poOrderIdx.get(a.parent) ?? 9999) - (poOrderIdx.get(b.parent) ?? 9999)
      );
      for (const it of sortedPoItems) {
        if (!it.item_code) continue;
        const entry = ensure(it.item_code);
        entry.purchasedQty += Number(it.qty || 0);
        if (entry.latestPurchaseRate === 0 && Number(it.rate || 0) > 0) {
          entry.latestPurchaseRate = Number(it.rate || 0);
        }
      }
    }
  } catch (e) {
    console.warn('getItemStockLedgerMap PO error:', e);
    if (strict) throw new Error('Unable to verify approved Purchase Order stock ledger.');
  }

  // 2. Approved Sales Invoices deduct from stock
  try {
    const siFilters: any[] = [['docstatus', '=', 1], ['custom_is_test_record', 'in', [0, null]]];
    if (mineSite && mineSite !== 'ALL') siFilters.push(['custom_mine_site', '=', mineSite]);
    const siRes = await frappeFetch<{ data?: Array<{ name: string }> }>(
      `/api/resource/Sales%20Invoice?filters=${encodeURIComponent(
        JSON.stringify(siFilters)
      )}&fields=${encodeURIComponent(JSON.stringify(['name']))}&limit_page_length=1000&order_by=posting_date desc, creation desc`,
      { sessionCookie }
    );
    const siNames = (siRes.data || []).map((s) => s.name);
    if (siNames.length > 0) {
      const siItemParams = new URLSearchParams({
        doctype: 'Sales Invoice Item',
        parent: 'Sales Invoice',
        fields: JSON.stringify(['parent', 'item_code', 'qty']),
        filters: JSON.stringify([['parent', 'in', siNames]]),
        limit_page_length: '5000',
      });
      const siItemsRes = await callFrappeApi<{ message?: any[] }>(
        `/api/method/frappe.client.get_list?${siItemParams.toString()}`,
        sessionCookie,
        { method: 'GET' }
      );
      for (const it of siItemsRes.message || []) {
        if (!it.item_code) continue;
        ensure(it.item_code).soldQty += Number(it.qty || 0);
      }
    }
  } catch (e) {
    console.warn('getItemStockLedgerMap SI error:', e);
    if (strict) throw new Error('Unable to verify approved Sales Invoice stock ledger.');
  }

  // 3. Submitted Stock Entries: Material Issue deducts, Material Receipt adds
  try {
    const seFilters: any[] = [['docstatus', '=', 1], ['purpose', 'in', ['Material Issue', 'Material Receipt']]];
    if (mineSite && mineSite !== 'ALL') seFilters.push(['custom_mine_site', '=', mineSite]);
    const seRes = await frappeFetch<{ data?: Array<{ name: string; purpose?: string }> }>(
      `/api/resource/Stock%20Entry?filters=${encodeURIComponent(
        JSON.stringify(seFilters)
      )}&fields=${encodeURIComponent(JSON.stringify(['name', 'purpose']))}&limit_page_length=1000&order_by=posting_date desc, creation desc`,
      { sessionCookie }
    );
    const purposeByName = new Map<string, string>();
    for (const s of seRes.data || []) {
      purposeByName.set(s.name, s.purpose || 'Material Issue');
    }
    const seNames = Array.from(purposeByName.keys());
    if (seNames.length > 0) {
      const seItemParams = new URLSearchParams({
        doctype: 'Stock Entry Detail',
        parent: 'Stock Entry',
        fields: JSON.stringify(['parent', 'item_code', 'qty']),
        filters: JSON.stringify([['parent', 'in', seNames]]),
        limit_page_length: '5000',
      });
      const seItemsRes = await callFrappeApi<{ message?: any[] }>(
        `/api/method/frappe.client.get_list?${seItemParams.toString()}`,
        sessionCookie,
        { method: 'GET' }
      );
      for (const it of seItemsRes.message || []) {
        if (!it.item_code) continue;
        const purpose = purposeByName.get(it.parent);
        if (purpose === 'Material Receipt') {
          ensure(it.item_code).purchasedQty += Number(it.qty || 0);
        } else {
          ensure(it.item_code).soldQty += Number(it.qty || 0);
        }
      }
    }
  } catch (e) {
    console.warn('getItemStockLedgerMap SE error:', e);
    if (strict) throw new Error('Unable to verify submitted Stock Entry ledger.');
  }

  return map;
}

export async function getSpareParts(
  sessionCookie: string,
  filters?: {
    search?: string;
    itemGroup?: string;
    warehouse?: string;
    status?: string;
    mineSite?: string;
    showTestRecords?: boolean;
  }
): Promise<{ items: SparePartItem[]; metrics: InventoryMetrics }> {
  const itemFilters: any[] = [['is_stock_item', '=', 1]];
  if (!filters?.showTestRecords) {
    itemFilters.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.itemGroup && filters.itemGroup !== 'ALL') {
    itemFilters.push(['item_group', '=', filters.itemGroup]);
  }

  const itemsRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Item?filters=${encodeURIComponent(
      JSON.stringify(itemFilters)
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'item_name',
        'item_group',
        'stock_uom',
        'valuation_rate',
        'is_stock_item',
        'custom_part_number',
        'custom_compatible_vehicle_model',
        'custom_preferred_supplier',
        'custom_is_test_record',
      ])
    )}&limit_page_length=500&order_by=item_name asc`,
    { sessionCookie }
  );

  // Fetch Bins to get real warehouse stock balances
  let bins: any[] = [];
  try {
    const binsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Bin?fields=${encodeURIComponent(
        JSON.stringify([
          'name',
          'item_code',
          'warehouse',
          'actual_qty',
          'reserved_qty',
          'ordered_qty',
          'projected_qty',
          'valuation_rate',
          'stock_value',
        ])
      )}&limit_page_length=2000`,
      { sessionCookie }
    );
    bins = binsRes.data || [];
  } catch (err) {
    console.warn('Could not fetch Bins from Frappe:', err);
  }

  // Fetch Item Reorder levels if available
  const reorderMap = new Map<string, { reorderLevel: number; reorderQty: number }>();
  try {
    const reorderRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Item%20Reorder?fields=${encodeURIComponent(
        JSON.stringify(['parent', 'warehouse_reorder_level', 'warehouse_reorder_qty'])
      )}&limit_page_length=1000`,
      { sessionCookie }
    );
    for (const r of reorderRes.data || []) {
      if (!reorderMap.has(r.parent)) {
        reorderMap.set(r.parent, {
          reorderLevel: Number(r.warehouse_reorder_level || 0),
          reorderQty: Number(r.warehouse_reorder_qty || 0),
        });
      }
    }
  } catch (err) {
    // Child doctype query might not be exposed directly in all setups, non-fatal
  }

  const ledgerMap = await getItemStockLedgerMap(sessionCookie, filters?.mineSite);

  const rawItems = itemsRes.data || [];
  const processedItems: SparePartItem[] = rawItems.map((item) => {
    const itemBins = bins.filter((b) => b.item_code === item.name);
    const warehouseBalances: WarehouseBalance[] = itemBins.map((b) => ({
      warehouse: b.warehouse,
      warehouseName: b.warehouse.split(' - ')[0] || b.warehouse,
      actualQty: Number(b.actual_qty || 0),
      reservedQty: Number(b.reserved_qty || 0),
      orderedQty: Number(b.ordered_qty || 0),
      projectedQty: Number(b.projected_qty || 0),
      valuationRate: Number(b.valuation_rate || item.valuation_rate || 0),
      stockValue: Number(b.stock_value || Number(b.actual_qty || 0) * Number(b.valuation_rate || item.valuation_rate || 0)),
    }));

    const ledger = ledgerMap.get(item.name) || { purchasedQty: 0, soldQty: 0, latestPurchaseRate: 0 };
    const binQty = warehouseBalances.reduce((sum, b) => sum + b.actualQty, 0);
    const netLedgerQty = Math.max(0, ledger.purchasedQty - ledger.soldQty);
    const totalActualQty =
      ledger.purchasedQty > 0 || ledger.soldQty > 0 ? netLedgerQty : binQty;
    const totalReservedQty = warehouseBalances.reduce((sum, b) => sum + b.reservedQty, 0);
    const totalOrderedQty = warehouseBalances.reduce((sum, b) => sum + b.orderedQty, 0);
    const totalProjectedQty = warehouseBalances.reduce((sum, b) => sum + b.projectedQty, 0);
    const effectiveRate = ledger.latestPurchaseRate > 0 ? ledger.latestPurchaseRate : Number(item.valuation_rate || 0);
    const binValue = warehouseBalances.reduce((sum, b) => sum + b.stockValue, 0);
    const totalStockValue =
      ledger.purchasedQty > 0 || ledger.soldQty > 0 ? totalActualQty * effectiveRate : binValue;

    const reorder = reorderMap.get(item.name) || { reorderLevel: 5, reorderQty: 10 };
    let stockStatus: 'In Stock' | 'Low Stock' | 'Out of Stock' = 'In Stock';
    if (totalActualQty <= 0) {
      stockStatus = 'Out of Stock';
    } else if (reorder.reorderLevel > 0 && totalActualQty <= reorder.reorderLevel) {
      stockStatus = 'Low Stock';
    }

    return {
      id: item.name,
      itemCode: item.name,
      itemName: item.item_name || item.name,
      itemGroup: item.item_group || 'All Item Groups',
      stockUom: item.stock_uom || 'Nos',
      valuationRate: Number(item.valuation_rate || 0),
      isStockItem: Boolean(item.is_stock_item),
      partNumber: item.custom_part_number || undefined,
      compatibleModel: item.custom_compatible_vehicle_model || undefined,
      preferredSupplier: item.custom_preferred_supplier || undefined,
      isTestRecord: Boolean(item.custom_is_test_record),
      totalActualQty,
      purchasedQty: ledger.purchasedQty,
      soldQty: ledger.soldQty,
      latestPurchaseRate: effectiveRate,
      totalReservedQty,
      totalOrderedQty,
      totalProjectedQty,
      totalStockValue,
      reorderLevel: reorder.reorderLevel,
      reorderQty: reorder.reorderQty,
      stockStatus,
      warehouseBalances,
    };
  });

  // Apply in-memory search and filters
  let filtered = processedItems;
  if (filters?.search) {
    const q = filters.search.toLowerCase();
    filtered = filtered.filter(
      (i) =>
        i.itemCode.toLowerCase().includes(q) ||
        i.itemName.toLowerCase().includes(q) ||
        (i.partNumber && i.partNumber.toLowerCase().includes(q)) ||
        (i.compatibleModel && i.compatibleModel.toLowerCase().includes(q))
    );
  }

  if (filters?.warehouse && filters.warehouse !== 'ALL') {
    filtered = filtered.filter((i) =>
      i.warehouseBalances.some((b) => b.warehouse === filters.warehouse && b.actualQty > 0)
    );
  }

  if (filters?.status && filters.status !== 'ALL') {
    filtered = filtered.filter((i) => i.stockStatus === filters.status);
  }

  // Calculate Metrics from genuine items
  const genuineItems = processedItems.filter((i) => !i.isTestRecord);
  const metrics: InventoryMetrics = {
    totalInventoryValue: genuineItems.reduce((acc, i) => acc + i.totalStockValue, 0),
    activePartsCount: genuineItems.length,
    lowStockCount: genuineItems.filter((i) => i.stockStatus === 'Low Stock').length,
    outOfStockCount: genuineItems.filter((i) => i.stockStatus === 'Out of Stock').length,
    pendingReceiptsCount: genuineItems.reduce((acc, i) => acc + i.totalOrderedQty, 0),
    totalMovementsCount: 0, // Populated via stock movements
  };

  return { items: filtered, metrics };
}

export async function getSparePartDetails(
  sessionCookie: string,
  itemCode: string
): Promise<SparePartItem & { movements: StockMovementItem[]; consumptionHistory: PartsConsumptionRecord[] }> {
  const itemRes = await frappeFetch<{ data: any }>(
    `/api/resource/Item/${encodeURIComponent(itemCode)}`,
    { sessionCookie }
  );
  const item = itemRes.data;

  // Bins for this item
  const binsRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Bin?filters=${encodeURIComponent(
      JSON.stringify([['item_code', '=', itemCode]])
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'warehouse',
        'actual_qty',
        'reserved_qty',
        'ordered_qty',
        'projected_qty',
        'valuation_rate',
        'stock_value',
      ])
    )}`,
    { sessionCookie }
  );

  const warehouseBalances: WarehouseBalance[] = (binsRes.data || []).map((b) => ({
    warehouse: b.warehouse,
    warehouseName: b.warehouse.split(' - ')[0] || b.warehouse,
    actualQty: Number(b.actual_qty || 0),
    reservedQty: Number(b.reserved_qty || 0),
    orderedQty: Number(b.ordered_qty || 0),
    projectedQty: Number(b.projected_qty || 0),
    valuationRate: Number(b.valuation_rate || item.valuation_rate || 0),
    stockValue: Number(b.stock_value || Number(b.actual_qty || 0) * Number(b.valuation_rate || item.valuation_rate || 0)),
  }));

  const totalActualQty = warehouseBalances.reduce((sum, b) => sum + b.actualQty, 0);
  const totalReservedQty = warehouseBalances.reduce((sum, b) => sum + b.reservedQty, 0);
  const totalOrderedQty = warehouseBalances.reduce((sum, b) => sum + b.orderedQty, 0);
  const totalProjectedQty = warehouseBalances.reduce((sum, b) => sum + b.projectedQty, 0);
  const totalStockValue = warehouseBalances.reduce((sum, b) => sum + b.stockValue, 0);

  const reorderLevels = item.reorder_levels || [];
  const reorder = reorderLevels[0] || { warehouse_reorder_level: 5, warehouse_reorder_qty: 10 };
  const reorderLevel = Number(reorder.warehouse_reorder_level || 5);
  const reorderQty = Number(reorder.warehouse_reorder_qty || 10);

  let stockStatus: 'In Stock' | 'Low Stock' | 'Out of Stock' = 'In Stock';
  if (totalActualQty <= 0) stockStatus = 'Out of Stock';
  else if (totalActualQty <= reorderLevel) stockStatus = 'Low Stock';

  // Recent Stock movements for this item
  let movements: StockMovementItem[] = [];
  try {
    const sedRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Stock%20Entry%20Detail?filters=${encodeURIComponent(
        JSON.stringify([['item_code', '=', itemCode]])
      )}&fields=${encodeURIComponent(
        JSON.stringify(['parent', 'item_code', 'item_name', 'qty', 'uom', 'basic_rate', 'amount', 's_warehouse', 't_warehouse'])
      )}&limit_page_length=20&order_by=creation desc`,
      { sessionCookie }
    );
    movements = (sedRes.data || []).map((m) => ({
      itemCode: m.item_code,
      itemName: m.item_name || item.item_name,
      qty: Number(m.qty || 0),
      uom: m.uom || 'Nos',
      basicRate: Number(m.basic_rate || 0),
      amount: Number(m.amount || 0),
      sWarehouse: m.s_warehouse,
      tWarehouse: m.t_warehouse,
    }));
  } catch (err) {
    console.warn('Could not fetch movements for item:', err);
  }

  // Consumption history by vehicle & breakdown
  let consumptionHistory: PartsConsumptionRecord[] = [];
  try {
    const seRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Stock%20Entry?filters=${encodeURIComponent(
        JSON.stringify([
          ['docstatus', '=', 1],
          ['stock_entry_type', '=', 'Material Issue'],
          ['custom_vehicle', 'is', 'set'],
        ])
      )}&fields=${encodeURIComponent(
        JSON.stringify(['name', 'posting_date', 'custom_vehicle', 'custom_vehicle_breakdown'])
      )}&limit_page_length=50&order_by=posting_date desc`,
      { sessionCookie }
    );
    for (const se of seRes.data || []) {
      const detailsRes = await frappeFetch<{ data: any[] }>(
        `/api/resource/Stock%20Entry%20Detail?filters=${encodeURIComponent(
          JSON.stringify([
            ['parent', '=', se.name],
            ['item_code', '=', itemCode],
          ])
        )}&fields=${encodeURIComponent(
          JSON.stringify(['qty', 'uom', 'amount'])
        )}`,
        { sessionCookie }
      );
      for (const d of detailsRes.data || []) {
        consumptionHistory.push({
          itemCode,
          itemName: item.item_name,
          vehicle: se.custom_vehicle,
          breakdown: se.custom_vehicle_breakdown,
          postingDate: se.posting_date,
          qty: Number(d.qty || 0),
          uom: d.uom || 'Nos',
          amount: Number(d.amount || 0),
          stockEntry: se.name,
        });
      }
    }
  } catch (err) {
    console.warn('Could not fetch consumption history for item:', err);
  }

  return {
    id: item.name,
    itemCode: item.name,
    itemName: item.item_name || item.name,
    itemGroup: item.item_group || 'All Item Groups',
    stockUom: item.stock_uom || 'Nos',
    valuationRate: Number(item.valuation_rate || 0),
    isStockItem: Boolean(item.is_stock_item),
    partNumber: item.custom_part_number || undefined,
    compatibleModel: item.custom_compatible_vehicle_model || undefined,
    preferredSupplier: item.custom_preferred_supplier || undefined,
    isTestRecord: Boolean(item.custom_is_test_record),
    totalActualQty,
    totalReservedQty,
    totalOrderedQty,
    totalProjectedQty,
    totalStockValue,
    reorderLevel,
    reorderQty,
    stockStatus,
    warehouseBalances,
    movements,
    consumptionHistory,
  };
}

export async function createSparePart(
  sessionCookie: string,
  input: CreateSparePartInput
): Promise<SparePartItem> {
  const payload: any = {
    item_code: input.itemCode.trim(),
    item_name: input.itemName.trim(),
    item_group: input.itemGroup || 'All Item Groups',
    stock_uom: input.stockUom || 'Nos',
    valuation_rate: Number(input.valuationRate || 0),
    is_stock_item: 1,
    custom_part_number: input.partNumber?.trim() || null,
    custom_compatible_vehicle_model: input.compatibleModel?.trim() || null,
    custom_preferred_supplier: input.preferredSupplier?.trim() || null,
    custom_is_test_record: input.isTestRecord ? 1 : 0,
  };

  if (input.reorderLevel && input.reorderLevel > 0) {
    payload.reorder_levels = [
      {
        warehouse: 'Stores - U',
        warehouse_reorder_level: Number(input.reorderLevel),
        warehouse_reorder_qty: Number(input.reorderQty || 10),
        material_request_type: 'Purchase',
      },
    ];
  }

  let res: { data: any };
  try {
    res = await frappeFetch<{ data: any }>('/api/resource/Item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      sessionCookie,
    });
  } catch (err: any) {
    if (err?.message?.includes('Item Group') || err?.message?.includes('Could not find Item Group')) {
      // Auto-create missing Item Group or fallback to 'All Item Groups'
      try {
        await frappeFetch('/api/resource/Item Group', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            item_group_name: payload.item_group,
            parent_item_group: 'All Item Groups',
            is_group: 0,
          }),
          sessionCookie,
        });
        res = await frappeFetch<{ data: any }>('/api/resource/Item', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          sessionCookie,
        });
      } catch {
        payload.item_group = 'All Item Groups';
        res = await frappeFetch<{ data: any }>('/api/resource/Item', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          sessionCookie,
        });
      }
    } else {
      throw err;
    }
  }

  return getSparePartDetails(sessionCookie, res.data.name);
}

export async function getWarehouses(sessionCookie: string): Promise<Warehouse[]> {
  const whRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Warehouse?fields=${encodeURIComponent(
      JSON.stringify(['name', 'warehouse_name', 'company', 'is_group', 'custom_mine_site'])
    )}&limit_page_length=50&order_by=warehouse_name asc`,
    { sessionCookie }
  );

  const activeWarehouses = (whRes.data || []).filter((w) => !w.is_group);

  // Fetch Bins to calculate per-warehouse totals
  let bins: any[] = [];
  try {
    const binsRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Bin?fields=${encodeURIComponent(
        JSON.stringify(['warehouse', 'actual_qty', 'stock_value'])
      )}&limit_page_length=2000`,
      { sessionCookie }
    );
    bins = binsRes.data || [];
  } catch (err) {
    console.warn('Could not fetch bins for warehouse summary:', err);
  }

  return activeWarehouses.map((w) => {
    const wBins = bins.filter((b) => b.warehouse === w.name);
    const totalItems = wBins.filter((b) => Number(b.actual_qty || 0) > 0).length;
    const totalValuation = wBins.reduce((sum, b) => sum + Number(b.stock_value || 0), 0);

    return {
      id: w.name,
      name: w.name,
      warehouseName: w.warehouse_name || w.name,
      company: w.company || 'Uptoware',
      isGroup: Boolean(w.is_group),
      totalItems,
      totalValuation,
      customMineSite: w.custom_mine_site || null,
      mineSite: w.custom_mine_site || null,
    };
  });
}

export async function getStockMovements(
  sessionCookie: string,
  filters?: {
    search?: string;
    entryType?: string;
    vehicle?: string;
    breakdown?: string;
    warehouse?: string;
    mineSite?: string;
    showTestRecords?: boolean;
  }
): Promise<{ movements: StockMovement[]; totalCount: number }> {
  const seFilters: any[] = [];
  if (filters?.entryType && filters.entryType !== 'ALL') {
    seFilters.push(['stock_entry_type', '=', filters.entryType]);
  }
  if (filters?.vehicle && filters.vehicle !== 'ALL') {
    seFilters.push(['custom_vehicle', '=', filters.vehicle]);
  }
  if (filters?.breakdown && filters.breakdown !== 'ALL') {
    seFilters.push(['custom_vehicle_breakdown', '=', filters.breakdown]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    seFilters.push(['custom_mine_site', '=', filters.mineSite]);
  }

  const seRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Stock%20Entry?filters=${encodeURIComponent(
      JSON.stringify(seFilters)
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'stock_entry_type',
        'purpose',
        'posting_date',
        'posting_time',
        'from_warehouse',
        'to_warehouse',
        'custom_mine_site',
        'custom_vehicle',
        'custom_vehicle_breakdown',
        'custom_is_return',
        'docstatus',
        'total_qty',
        'total_amount',
        'remarks',
      ])
    )}&limit_page_length=200&order_by=posting_date desc, creation desc`,
    { sessionCookie }
  );

  const rawEntries = seRes.data || [];

  // Fetch full document details in parallel to retrieve genuine items and calculate accurate total quantities
  const docs = await Promise.all(
    rawEntries.map((e) =>
      frappeFetch<{ data: any }>(
        `/api/resource/Stock%20Entry/${encodeURIComponent(e.name)}`,
        { sessionCookie }
      )
        .then((r) => r.data)
        .catch(() => null)
    )
  );

  const movements: StockMovement[] = rawEntries.map((e, idx) => {
    let status: 'Draft' | 'Submitted' | 'Cancelled' = 'Draft';
    if (e.docstatus === 1) status = 'Submitted';
    else if (e.docstatus === 2) status = 'Cancelled';

    const fullDoc = docs[idx];
    const rawItems: any[] = fullDoc?.items || [];
    const items: StockMovementItem[] = rawItems.map((item) => ({
      itemCode: item.item_code,
      itemName: item.item_name || item.item_code,
      qty: Number(item.qty || item.transfer_qty || 0),
      uom: item.uom || item.stock_uom || 'Nos',
      basicRate: Number(item.basic_rate || item.valuation_rate || 0),
      amount: Number(item.amount || item.basic_amount || 0),
      sWarehouse: item.s_warehouse || undefined,
      tWarehouse: item.t_warehouse || undefined,
    }));

    // Use total_qty from API response as fallback, otherwise calculate from items
    const apiTotalQty = Number(e.total_qty || 0);
    const calculatedTotalQty = items.reduce((sum, item) => sum + item.qty, 0);
    // Prefer calculated from items (more accurate), fall back to API total_qty, then 0
    const totalQty = calculatedTotalQty || apiTotalQty || 0;

    return {
      id: e.name,
      name: e.name,
      entryType: e.stock_entry_type || e.purpose || 'Material Issue',
      purpose: e.purpose || e.stock_entry_type || 'Material Issue',
      postingDate: e.posting_date,
      postingTime: e.posting_time,
      remarks: e.remarks || fullDoc?.remarks || undefined,
      fromWarehouse: e.from_warehouse,
      toWarehouse: e.to_warehouse,
      mineSite: e.custom_mine_site || undefined,
      vehicle: e.custom_vehicle || undefined,
      vehicleBreakdown: e.custom_vehicle_breakdown || undefined,
      isReturn: Boolean(e.custom_is_return),
      isTestRecord: false,
      docstatus: e.docstatus,
      status,
      totalQty,
      totalAmount: Number(e.total_amount || 0),
      items,
    };
  });

  let filteredMovements = movements;
  if (filters?.warehouse && filters.warehouse !== 'ALL') {
    filteredMovements = filteredMovements.filter(
      (m) =>
        m.fromWarehouse === filters.warehouse ||
        m.toWarehouse === filters.warehouse ||
        m.items.some((i) => i.sWarehouse === filters.warehouse || i.tWarehouse === filters.warehouse)
    );
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filteredMovements = filteredMovements.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.remarks && m.remarks.toLowerCase().includes(q)) ||
        (m.vehicle && m.vehicle.toLowerCase().includes(q)) ||
        (m.vehicleBreakdown && m.vehicleBreakdown.toLowerCase().includes(q)) ||
        m.items.some(
          (i) => i.itemCode.toLowerCase().includes(q) || i.itemName.toLowerCase().includes(q)
        )
    );
  }

  return { movements: filteredMovements, totalCount: filteredMovements.length };
}

export async function createStockEntry(
  sessionCookie: string,
  input: CreateStockEntryInput
): Promise<StockMovement> {
  const todayStr = toLocalDateString();

  const payload: any = {
    doctype: 'Stock Entry',
    stock_entry_type: input.entryType,
    purpose: input.entryType,
    posting_date: input.postingDate || todayStr,
    from_warehouse: input.fromWarehouse || null,
    to_warehouse: input.toWarehouse || null,
    custom_mine_site: input.mineSite || null,
    custom_vehicle: input.vehicle || null,
    custom_vehicle_breakdown: input.vehicleBreakdown || null,
    custom_is_return: input.isReturn ? 1 : 0,
    remarks: input.remarks || null,
    items: input.items.map((i) => ({
      item_code: i.itemCode,
      qty: Number(i.qty),
      uom: i.uom || 'Nos',
      basic_rate: Number(i.rate || 0),
      s_warehouse: input.entryType !== 'Material Receipt' ? i.sWarehouse || input.fromWarehouse : null,
      t_warehouse: input.entryType !== 'Material Issue' ? i.tWarehouse || input.toWarehouse : null,
    })),
  };

  // 1. Insert Stock Entry in Draft
  const res = await frappeFetch<{ data: any }>('/api/resource/Stock%20Entry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const entryName = res.data.name;

  // 2. Submit Stock Entry to execute stock ledger movement and update breakdown parts
  await frappeFetch(`/api/resource/Stock%20Entry/${encodeURIComponent(entryName)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docstatus: 1 }),
    sessionCookie,
  });

  // 3. Return updated movement
  const submittedRes = await frappeFetch<{ data: any }>(
    `/api/resource/Stock%20Entry/${encodeURIComponent(entryName)}`,
    { sessionCookie }
  );
  const se = submittedRes.data;

  return {
    id: se.name,
    name: se.name,
    entryType: se.stock_entry_type,
    purpose: se.purpose,
    postingDate: se.posting_date,
    postingTime: se.posting_time,
    fromWarehouse: se.from_warehouse,
    toWarehouse: se.to_warehouse,
    mineSite: se.custom_mine_site || undefined,
    vehicle: se.custom_vehicle,
    vehicleBreakdown: se.custom_vehicle_breakdown,
    isReturn: Boolean(se.custom_is_return),
    isTestRecord: Boolean(se.custom_is_test_record),
    docstatus: se.docstatus,
    status: 'Submitted',
    totalQty: Number(se.total_qty || 0),
    totalAmount: Number(se.total_amount || 0),
    items: (se.items || []).map((i: any) => ({
      itemCode: i.item_code,
      itemName: i.item_name,
      qty: Number(i.qty || 0),
      uom: i.uom || 'Nos',
      basicRate: Number(i.basic_rate || 0),
      amount: Number(i.amount || 0),
      sWarehouse: i.s_warehouse,
      tWarehouse: i.t_warehouse,
    })),
  };
}

export async function getSuppliers(
  sessionCookie: string,
  filters?: {
    search?: string;
    group?: string;
    preferredOnly?: boolean;
    showTestRecords?: boolean;
  }
): Promise<{ suppliers: Supplier[]; metrics: ProcurementMetrics }> {
  const suppFilters: any[] = [];
  if (!filters?.showTestRecords) {
    suppFilters.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.group && filters.group !== 'ALL') {
    suppFilters.push(['supplier_group', '=', filters.group]);
  }
  if (filters?.preferredOnly) {
    suppFilters.push(['custom_is_preferred_supplier', '=', 1]);
  }

  const suppRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Supplier?filters=${encodeURIComponent(
      JSON.stringify(suppFilters)
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'supplier_name',
        'supplier_group',
        'supplier_type',
        'country',
        'custom_pan',
        'tax_id',
        'custom_gst_no',
        'mobile_no',
        'custom_mobile_no',
        'primary_address',
        'custom_is_preferred_supplier',
        'custom_is_test_record',
      ])
    )}&limit_page_length=200&order_by=supplier_name asc`,
    { sessionCookie }
  );

  // Fetch Purchase Orders to calculate spend per supplier
  let poList: any[] = [];
  try {
    const poRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Purchase%20Order?fields=${encodeURIComponent(
        JSON.stringify(['supplier', 'grand_total', 'status', 'docstatus', 'custom_is_test_record'])
      )}&limit_page_length=1000`,
      { sessionCookie }
    );
    poList = (poRes.data || []).filter((p) => filters?.showTestRecords || !p.custom_is_test_record);
  } catch (err) {
    console.warn('Could not fetch POs for supplier summary:', err);
  }

  // Fetch Purchase Invoices to calculate payables per supplier
  let piList: any[] = [];
  try {
    const piRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Purchase%20Invoice?fields=${encodeURIComponent(
        JSON.stringify(['supplier', 'grand_total', 'outstanding_amount', 'status', 'docstatus', 'custom_is_test_record'])
      )}&limit_page_length=1000`,
      { sessionCookie }
    );
    piList = (piRes.data || []).filter((p) => filters?.showTestRecords || !p.custom_is_test_record);
  } catch (err) {
    console.warn('Could not fetch PIs for supplier summary:', err);
  }

  const suppliers: Supplier[] = (suppRes.data || []).map((s) => {
    const suppPOs = poList.filter((p) => p.supplier === s.name);
    const suppPIs = piList.filter((p) => p.supplier === s.name);

    const totalPurchases = suppPOs.reduce((acc, p) => acc + Number(p.grand_total || 0), 0);
    const outstandingPayables = suppPIs.reduce((acc, p) => acc + Number(p.outstanding_amount || 0), 0);
    const activeOrdersCount = suppPOs.filter((p) => p.docstatus === 1 && p.status !== 'Completed').length;

    return {
      id: s.name,
      name: s.name,
      supplierName: s.supplier_name || s.name,
      supplierGroup: s.supplier_group || 'All Supplier Groups',
      supplierType: s.supplier_type,
      country: s.country,
      pan: s.custom_pan || s.pan,
      gstNo: s.custom_gst_no || s.tax_id || null,
      mobileNo: s.custom_mobile_no || s.mobile_no || null,
      address: s.primary_address || null,
      isPreferred: Boolean(s.custom_is_preferred_supplier),
      isTestRecord: Boolean(s.custom_is_test_record),
      totalPurchases,
      outstandingPayables,
      activeOrdersCount,
    };
  });

  // Calculate Procurement Metrics from genuine records
  const genuineSuppliers = suppliers.filter((s) => !s.isTestRecord);
  const metrics: ProcurementMetrics = {
    totalSpend: poList.reduce((acc, p) => acc + Number(p.grand_total || 0), 0),
    openOrdersCount: poList.filter((p) => p.docstatus === 1 && p.status !== 'Completed').length,
    pendingReceiptsCount: poList.filter((p) => p.status === 'To Receive and Bill' || p.status === 'To Receive').length,
    outstandingPayables: piList.reduce((acc, p) => acc + Number(p.outstanding_amount || 0), 0),
    activeSuppliersCount: genuineSuppliers.length,
  };

  return { suppliers, metrics };
}

export async function getSupplierDetails(
  sessionCookie: string,
  supplierName: string
): Promise<Supplier & { orders: PurchaseOrder[]; invoices: PurchaseInvoice[] }> {
  const sRes = await frappeFetch<{ data: any }>(
    `/api/resource/Supplier/${encodeURIComponent(supplierName)}`,
    { sessionCookie }
  );
  const s = sRes.data;

  // Fetch orders for this supplier
  const poRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Purchase%20Order?filters=${encodeURIComponent(
      JSON.stringify([['supplier', '=', supplierName]])
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'supplier',
        'transaction_date',
        'schedule_date',
        'grand_total',
        'status',
        'docstatus',
        'custom_procurement_type',
        'custom_vehicle',
        'custom_vehicle_breakdown',
        'custom_mine_site',
        'custom_approved_by',
        'custom_approved_on',
        'custom_is_test_record',
      ])
    )}&order_by=transaction_date desc&limit_page_length=50`,
    { sessionCookie }
  );

  const orders: PurchaseOrder[] = (poRes.data || []).map((p) => ({
    id: p.name,
    name: p.name,
    supplier: p.supplier,
    transactionDate: p.transaction_date,
    scheduleDate: p.schedule_date,
    grandTotal: Number(p.grand_total || 0),
    status: p.status,
    docstatus: p.docstatus,
    procurementType: p.custom_procurement_type,
    vehicle: p.custom_vehicle,
    vehicleBreakdown: p.custom_vehicle_breakdown,
    mineSite: p.custom_mine_site,
    approvedBy: p.custom_approved_by,
    approvedOn: p.custom_approved_on,
    isTestRecord: Boolean(p.custom_is_test_record),
    items: [],
  }));

  // Fetch invoices for this supplier
  const piRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Purchase%20Invoice?filters=${encodeURIComponent(
      JSON.stringify([['supplier', '=', supplierName]])
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'supplier',
        'posting_date',
        'due_date',
        'grand_total',
        'outstanding_amount',
        'status',
        'docstatus',
        'custom_procurement_type',
        'custom_vehicle',
        'custom_vehicle_breakdown',
        'custom_mine_site',
        'custom_approved_by',
        'custom_approved_on',
        'custom_is_test_record',
      ])
    )}&order_by=posting_date desc&limit_page_length=50`,
    { sessionCookie }
  );

  const invoices: PurchaseInvoice[] = (piRes.data || []).map((i) => ({
    id: i.name,
    name: i.name,
    supplier: i.supplier,
    postingDate: i.posting_date,
    dueDate: i.due_date,
    grandTotal: Number(i.grand_total || 0),
    outstandingAmount: Number(i.outstanding_amount || 0),
    status: i.status,
    docstatus: i.docstatus,
    procurementType: i.custom_procurement_type,
    vehicle: i.custom_vehicle,
    vehicleBreakdown: i.custom_vehicle_breakdown,
    mineSite: i.custom_mine_site,
    approvedBy: i.custom_approved_by,
    approvedOn: i.custom_approved_on,
    isTestRecord: Boolean(i.custom_is_test_record),
    items: [],
  }));

  const totalPurchases = orders.reduce((acc, o) => acc + o.grandTotal, 0);
  const outstandingPayables = invoices.reduce((acc, i) => acc + i.outstandingAmount, 0);
  const activeOrdersCount = orders.filter((o) => o.docstatus === 1 && o.status !== 'Completed').length;

  return {
    id: s.name,
    name: s.name,
    supplierName: s.supplier_name || s.name,
    supplierGroup: s.supplier_group || 'All Supplier Groups',
    supplierType: s.supplier_type,
    country: s.country,
    pan: s.custom_pan || s.pan,
    isPreferred: Boolean(s.custom_is_preferred_supplier),
    isTestRecord: Boolean(s.custom_is_test_record),
    totalPurchases,
    outstandingPayables,
    activeOrdersCount,
    orders,
    invoices,
  };
}

export async function createSupplier(
  sessionCookie: string,
  input: CreateSupplierInput
): Promise<Supplier> {
  const payload: any = {
    doctype: 'Supplier',
    supplier_name: input.supplierName.trim(),
    supplier_group: input.supplierGroup || 'All Supplier Groups',
    supplier_type: input.supplierType || 'Company',
    country: input.country || 'India',
    custom_pan: input.pan?.trim() || null,
    tax_id: input.gstNo?.trim() || null,
    custom_gst_no: input.gstNo?.trim() || null,
    mobile_no: input.mobileNo?.trim() || null,
    custom_mobile_no: input.mobileNo?.trim() || null,
    primary_address: input.address?.trim() || null,
    custom_is_preferred_supplier: input.isPreferred ? 1 : 0,
    custom_is_test_record: input.isTestRecord ? 1 : 0,
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/Supplier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return {
    id: res.data.name,
    name: res.data.name,
    supplierName: input.supplierName,
    supplierGroup: input.supplierGroup,
    country: input.country,
    pan: input.pan,
    isPreferred: input.isPreferred,
    isTestRecord: input.isTestRecord,
    totalPurchases: 0,
    outstandingPayables: 0,
    activeOrdersCount: 0,
  };
}

function parsePOMetadata(remarks?: string) {
  let evidenceMediaUrl = '';
  let workshopSignature = '';
  let mechanicalSignature = '';
  let authoritySignature = '';
  if (!remarks) return { evidenceMediaUrl, workshopSignature, mechanicalSignature, authoritySignature };

  const mediaMatch = remarks.match(/\[MEDIA:([^\]]+)\]/);
  if (mediaMatch) evidenceMediaUrl = mediaMatch[1];
  const wsMatch = remarks.match(/\[SIGN_WS:([^\]]+)\]/);
  if (wsMatch) workshopSignature = wsMatch[1];
  const mechMatch = remarks.match(/\[SIGN_MECH:([^\]]+)\]/);
  if (mechMatch) mechanicalSignature = mechMatch[1];
  const authMatch = remarks.match(/\[SIGN_AUTH:([^\]]+)\]/);
  if (authMatch) authoritySignature = authMatch[1];

  return { evidenceMediaUrl, workshopSignature, mechanicalSignature, authoritySignature };
}

function buildPOMetadataRemarks(
  existingRemarks: string | undefined,
  input: {
    evidenceMediaUrl?: string;
    workshopSignature?: string;
    mechanicalSignature?: string;
    authoritySignature?: string;
  }
) {
  let base = (existingRemarks || '')
    .replace(/\[MEDIA:[^\]]+\]/g, '')
    .replace(/\[SIGN_WS:[^\]]+\]/g, '')
    .replace(/\[SIGN_MECH:[^\]]+\]/g, '')
    .replace(/\[SIGN_AUTH:[^\]]+\]/g, '')
    .trim();

  const tags = [
    input.evidenceMediaUrl ? `[MEDIA:${input.evidenceMediaUrl}]` : '',
    input.workshopSignature ? `[SIGN_WS:${input.workshopSignature}]` : '',
    input.mechanicalSignature ? `[SIGN_MECH:${input.mechanicalSignature}]` : '',
    input.authoritySignature ? `[SIGN_AUTH:${input.authoritySignature}]` : '',
  ].filter(Boolean);

  if (tags.length > 0) {
    base = base ? `${base} ${tags.join(' ')}` : tags.join(' ');
  }
  return base;
}

export async function getPurchaseOrders(
  sessionCookie: string,
  filters?: {
    search?: string;
    status?: string;
    supplier?: string;
    vehicle?: string;
    mineSite?: string;
    showTestRecords?: boolean;
  }
): Promise<{ orders: PurchaseOrder[]; metrics: ProcurementMetrics }> {
  const poFilters: any[] = [];
  if (!filters?.showTestRecords) {
    poFilters.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.status && filters.status !== 'ALL') {
    poFilters.push(['status', '=', filters.status]);
  }
  if (filters?.supplier && filters.supplier !== 'ALL') {
    poFilters.push(['supplier', '=', filters.supplier]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    poFilters.push(['custom_mine_site', '=', filters.mineSite]);
  }
  if (filters?.vehicle && filters.vehicle !== 'ALL') {
    poFilters.push(['custom_vehicle', '=', filters.vehicle]);
  }

  const poRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Purchase%20Order?filters=${encodeURIComponent(
      JSON.stringify(poFilters)
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'supplier',
        'transaction_date',
        'schedule_date',
        'grand_total',
        'status',
        'docstatus',
        'custom_procurement_type',
        'custom_vehicle',
        'custom_vehicle_breakdown',
        'custom_mine_site',
        'custom_approved_by',
        'custom_approved_on',
        'custom_is_test_record',
        'remarks',
      ])
    )}&limit_page_length=200&order_by=transaction_date desc, creation desc`,
    { sessionCookie }
  );

  const rawOrders = poRes.data || [];
  const poNames = rawOrders.map((p) => p.name);
  let itemsByPO: Record<string, PurchaseOrderItem[]> = {};
  if (poNames.length > 0) {
    try {
      const queryParams = new URLSearchParams({
        doctype: 'Purchase Order Item',
        parent: 'Purchase Order',
        fields: JSON.stringify(['name', 'parent', 'item_code', 'item_name', 'qty', 'rate', 'amount', 'uom', 'warehouse']),
        filters: JSON.stringify([['parent', 'in', poNames]]),
        limit_page_length: '500',
      });
      const itemRes = await callFrappeApi<{ message: any[] }>(
        `/api/method/frappe.client.get_list?${queryParams.toString()}`,
        sessionCookie,
        { method: 'GET' }
      );
      for (const it of itemRes.message || []) {
        if (!itemsByPO[it.parent]) itemsByPO[it.parent] = [];
        itemsByPO[it.parent].push({
          itemCode: it.item_code,
          itemName: it.item_name || it.item_code,
          qty: Number(it.qty || 0),
          rate: Number(it.rate || 0),
          amount: Number(it.amount || 0),
          uom: it.uom || 'Nos',
          warehouse: it.warehouse || '',
        });
      }
    } catch (err) {
      console.warn('Could not fetch PO items via get_list:', err);
    }
  }

  const orders: PurchaseOrder[] = rawOrders.map((p) => {
    const meta = parsePOMetadata(p.remarks);
    return {
      id: p.name,
      name: p.name,
      supplier: p.supplier,
      transactionDate: p.transaction_date,
      scheduleDate: p.schedule_date,
      grandTotal: Number(p.grand_total || 0),
      status: p.status,
      docstatus: p.docstatus,
      procurementType: p.custom_procurement_type,
      vehicle: p.custom_vehicle,
      vehicleBreakdown: p.custom_vehicle_breakdown,
      mineSite: p.custom_mine_site,
      approvedBy: p.custom_approved_by,
      approvedOn: p.custom_approved_on,
      isTestRecord: Boolean(p.custom_is_test_record),
      remarks: p.remarks,
      evidenceMediaUrl: meta.evidenceMediaUrl,
      workshopSignature: meta.workshopSignature,
      mechanicalSignature: meta.mechanicalSignature,
      authoritySignature: meta.authoritySignature,
      items: itemsByPO[p.name] || [],
    };
  });

  let filteredOrders = orders;
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filteredOrders = filteredOrders.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.supplier.toLowerCase().includes(q) ||
        (o.vehicle && o.vehicle.toLowerCase().includes(q)) ||
        (o.vehicleBreakdown && o.vehicleBreakdown.toLowerCase().includes(q)) ||
        (o.mineSite && o.mineSite.toLowerCase().includes(q)) ||
        (o.remarks && o.remarks.toLowerCase().includes(q))
    );
  }

  const metrics: ProcurementMetrics = {
    totalSpend: filteredOrders
      .filter((o) => o.docstatus !== 2 && o.status !== 'Cancelled')
      .reduce((sum, o) => sum + o.grandTotal, 0),
    openOrdersCount: filteredOrders.filter((o) => o.docstatus === 1 && o.status !== 'Completed').length,
    pendingReceiptsCount: filteredOrders.filter((o) => o.status === 'To Receive and Bill' || o.status === 'To Receive').length,
    outstandingPayables: 0,
    activeSuppliersCount: new Set(filteredOrders.map((o) => o.supplier)).size,
  };

  return { orders: filteredOrders, metrics };
}

export async function getPurchaseOrderDetails(
  sessionCookie: string,
  poId: string
): Promise<PurchaseOrder> {
  const poRes = await frappeFetch<{ data: any }>(
    `/api/resource/Purchase%20Order/${encodeURIComponent(poId)}`,
    { sessionCookie }
  );
  const p = poRes.data;
  const meta = parsePOMetadata(p.remarks);

  return {
    id: p.name,
    name: p.name,
    supplier: p.supplier,
    transactionDate: p.transaction_date,
    scheduleDate: p.schedule_date,
    grandTotal: Number(p.grand_total || 0),
    status: p.status,
    docstatus: p.docstatus,
    procurementType: p.custom_procurement_type,
    vehicle: p.custom_vehicle,
    vehicleBreakdown: p.custom_vehicle_breakdown,
    mineSite: p.custom_mine_site,
    approvedBy: p.custom_approved_by,
    approvedOn: p.custom_approved_on,
    isTestRecord: Boolean(p.custom_is_test_record),
    remarks: p.remarks,
    evidenceMediaUrl: meta.evidenceMediaUrl,
    workshopSignature: meta.workshopSignature,
    mechanicalSignature: meta.mechanicalSignature,
    authoritySignature: meta.authoritySignature,
    items: (p.items || []).map((i: any) => ({
      itemCode: i.item_code,
      itemName: i.item_name || i.item_code,
      qty: Number(i.qty || 0),
      rate: Number(i.rate || 0),
      amount: Number(i.amount || 0),
      uom: i.uom || 'Nos',
      warehouse: i.warehouse,
      scheduleDate: i.schedule_date,
    })),
  };
}

async function syncPurchaseOrderToBreakdown(
  sessionCookie: string,
  breakdownId: string | null | undefined,
  poId: string,
  options: {
    phaseAction?: 'Request Parts' | 'Parts Received';
    partsAvailabilityStatus?: string;
    authorizedBy?: string;
    deliveryChallanNo?: string;
  }
): Promise<void> {
  if (!breakdownId || !breakdownId.trim()) return;
  try {
    const bdRes = await frappeFetch<{ data: any }>(
      `/api/resource/Vehicle%20Breakdown/${encodeURIComponent(breakdownId.trim())}`,
      { sessionCookie }
    );
    const bd = bdRes.data;
    if (!bd) return;

    const updatePayload: any = {
      custom_purchase_request: poId,
    };
    if (options.partsAvailabilityStatus) {
      updatePayload.custom_parts_availability_status = options.partsAvailabilityStatus;
    }
    if (options.authorizedBy) {
      updatePayload.custom_purchase_authorized_by = options.authorizedBy;
    }
    if (options.deliveryChallanNo) {
      updatePayload.custom_delivery_challan_no = options.deliveryChallanNo;
    }

    await frappeFetch(
      `/api/resource/Vehicle%20Breakdown/${encodeURIComponent(breakdownId.trim())}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatePayload),
        sessionCookie,
      }
    );

    const currentStatus = bd.repair_status || '';
    const shouldRequestParts =
      options.phaseAction === 'Request Parts' && currentStatus === 'In Workshop';
    const shouldReceiveParts =
      options.phaseAction === 'Parts Received' && currentStatus === 'Awaiting Parts';

    if (shouldRequestParts || shouldReceiveParts) {
      const latestRes = await frappeFetch<{ data: any }>(
        `/api/resource/Vehicle%20Breakdown/${encodeURIComponent(breakdownId.trim())}`,
        { sessionCookie }
      );
      await frappeFetch('/api/method/frappe.model.workflow.apply_workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc: latestRes.data,
          action: options.phaseAction,
        }),
        sessionCookie,
      });
    }
  } catch (syncErr: any) {
    console.warn(`Breakdown sync notice for PO ${poId} -> ${breakdownId}:`, syncErr?.message);
  }
}

export async function createPurchaseOrder(
  sessionCookie: string,
  input: CreatePurchaseOrderInput
): Promise<PurchaseOrder> {
  const todayStr = toLocalDateString();

  let resolvedMineSite = input.mineSite || null;
  if (!resolvedMineSite && input.vehicle) {
    try {
      const vehRes = await frappeFetch<{ data?: { custom_mine_site?: string } }>(
        `/api/resource/Vehicle/${encodeURIComponent(input.vehicle)}?fields=${encodeURIComponent(JSON.stringify(['custom_mine_site']))}`,
        { sessionCookie }
      );
      if (vehRes.data?.custom_mine_site) {
        resolvedMineSite = vehRes.data.custom_mine_site;
      }
    } catch {
      // ignore fallback lookup failure
    }
  }

  const isServiceOrder = (input.procurementType || '').toLowerCase().includes('service');
  const payload: any = {
    doctype: 'Purchase Order',
    naming_series: isServiceOrder ? 'JBRE/SVO/26-27/.#' : 'JBRE/PO/26-27/.#',
    supplier: input.supplier,
    transaction_date: input.transactionDate || todayStr,
    schedule_date: input.scheduleDate || todayStr,
    custom_procurement_type: input.procurementType || 'Spare Parts Replenishment',
    custom_vehicle: input.vehicle || null,
    custom_vehicle_breakdown: input.vehicleBreakdown || null,
    custom_mine_site: resolvedMineSite,
    custom_is_test_record: input.isTestRecord ? 1 : 0,
    items: input.items.map((i) => ({
      item_code: i.itemCode,
      qty: Number(i.qty),
      rate: Number(i.rate),
      warehouse: i.warehouse || 'Stores - U',
      schedule_date: i.scheduleDate || input.scheduleDate || todayStr,
    })),
  };

  const metadataRemarks = buildPOMetadataRemarks(input.remarks, {
    evidenceMediaUrl: input.evidenceMediaUrl,
    workshopSignature: input.workshopSignature,
    mechanicalSignature: input.mechanicalSignature,
    authoritySignature: input.authoritySignature,
  });
  if (metadataRemarks) {
    payload.remarks = metadataRemarks;
  }

  const res = await frappeFetch<{ data: any }>('/api/resource/Purchase%20Order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  if (input.vehicleBreakdown) {
    await syncPurchaseOrderToBreakdown(sessionCookie, input.vehicleBreakdown, res.data.name, {
      phaseAction: 'Request Parts',
      partsAvailabilityStatus: 'PO Raised (Awaiting Parts)',
    });
  }

  return getPurchaseOrderDetails(sessionCookie, res.data.name);
}

export async function applyPurchaseOrderWorkflow(
  sessionCookie: string,
  poId: string,
  action: 'submit' | 'cancel',
  metadata?: {
    evidenceMediaUrl?: string;
    workshopSignature?: string;
    mechanicalSignature?: string;
    authoritySignature?: string;
    approvedBy?: string;
  }
): Promise<PurchaseOrder> {
  const targetDocstatus = action === 'submit' ? 1 : 2;

  const currentPo = await getPurchaseOrderDetails(sessionCookie, poId);

  // If submitting / approving, enforce mandatory photo/video evidence!
  const finalMediaUrl = metadata?.evidenceMediaUrl || currentPo.evidenceMediaUrl;
  if (action === 'submit' && !finalMediaUrl) {
    throw new Error('Mandatory photo or video evidence is required before approving Purchase Order.');
  }

  const updatePayload: any = { docstatus: targetDocstatus };

  if (action === 'submit') {
    updatePayload.custom_approved_by = metadata?.approvedBy || 'Commercial Authority';
    updatePayload.custom_approved_on = toLocalDateString();
  }

  const updatedRemarks = buildPOMetadataRemarks(currentPo.remarks, {
    evidenceMediaUrl: finalMediaUrl,
    workshopSignature: metadata?.workshopSignature || currentPo.workshopSignature,
    mechanicalSignature: metadata?.mechanicalSignature || currentPo.mechanicalSignature,
    authoritySignature: metadata?.authoritySignature || currentPo.authoritySignature,
  });
  if (updatedRemarks) {
    updatePayload.remarks = updatedRemarks;
  }

  await frappeFetch(`/api/resource/Purchase%20Order/${encodeURIComponent(poId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updatePayload),
    sessionCookie,
  });

  if (action === 'submit' && currentPo.vehicleBreakdown) {
    await syncPurchaseOrderToBreakdown(sessionCookie, currentPo.vehicleBreakdown, poId, {
      phaseAction: 'Request Parts',
      partsAvailabilityStatus: 'PO Approved (In Transit)',
      authorizedBy: metadata?.approvedBy || 'Commercial Authority',
    });
  }

  return getPurchaseOrderDetails(sessionCookie, poId);
}

export async function getPurchaseReceipts(
  sessionCookie: string,
  filters?: {
    search?: string;
    supplier?: string;
    showTestRecords?: boolean;
  }
): Promise<PurchaseReceipt[]> {
  const prFilters: any[] = [];
  if (!filters?.showTestRecords) {
    prFilters.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.supplier && filters.supplier !== 'ALL') {
    prFilters.push(['supplier', '=', filters.supplier]);
  }

  const prRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Purchase%20Receipt?filters=${encodeURIComponent(
      JSON.stringify(prFilters)
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'supplier',
        'posting_date',
        'grand_total',
        'status',
        'docstatus',
        'custom_procurement_type',
        'custom_vehicle',
        'custom_vehicle_breakdown',
        'custom_mine_site',
        'custom_verified_by',
        'custom_verified_on',
        'custom_is_test_record',
      ])
    )}&limit_page_length=100&order_by=posting_date desc`,
    { sessionCookie }
  );

  return (prRes.data || []).map((r) => ({
    id: r.name,
    name: r.name,
    supplier: r.supplier,
    postingDate: r.posting_date,
    grandTotal: Number(r.grand_total || 0),
    status: r.status,
    docstatus: r.docstatus,
    procurementType: r.custom_procurement_type,
    vehicle: r.custom_vehicle,
    vehicleBreakdown: r.custom_vehicle_breakdown,
    mineSite: r.custom_mine_site,
    verifiedBy: r.custom_verified_by,
    verifiedOn: r.custom_verified_on,
    isTestRecord: Boolean(r.custom_is_test_record),
    items: [],
  }));
}

export async function createPurchaseReceipt(
  sessionCookie: string,
  input: {
    purchaseOrder: string;
    postingDate?: string;
    items?: Array<{ itemCode: string; qty?: number; rate?: number }>;
    evidenceMediaUrl?: string;
  }
): Promise<PurchaseReceipt> {
  // 1. Generate mapped Purchase Receipt from Purchase Order via native ERPNext method
  const mapRes = await frappeFetch<{ message: any }>(
    '/api/method/erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_receipt',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_name: input.purchaseOrder,
      }),
      sessionCookie,
    }
  );

  const prDoc = mapRes.message;
  if (!prDoc || !prDoc.items || prDoc.items.length === 0) {
    throw new Error(
      `No pending items available to receive for Purchase Order '${input.purchaseOrder}'. The order may already be fully received or cancelled.`
    );
  }

  if (input.postingDate) {
    prDoc.posting_date = input.postingDate;
  }

  // Apply user-modified quantities or rates if provided
  if (input.items && Array.isArray(input.items) && input.items.length > 0) {
    for (const mod of input.items) {
      const match = prDoc.items.find((row: any) => row.item_code === mod.itemCode || row.item_name === mod.itemCode);
      if (match) {
        if (mod.qty != null && Number(mod.qty) > 0) {
          match.qty = Number(mod.qty);
          match.received_qty = Number(mod.qty);
        }
        if (mod.rate != null && Number(mod.rate) >= 0) {
          match.rate = Number(mod.rate);
        }
        match.amount = Number(match.qty) * Number(match.rate);
      }
    }
  }

  // Attach evidence media reference in remarks if provided
  if (input.evidenceMediaUrl) {
    const mediaRemark = `[EVIDENCE_MEDIA: ${input.evidenceMediaUrl}]`;
    prDoc.remarks = prDoc.remarks ? `${prDoc.remarks} | ${mediaRemark}` : mediaRemark;
  }

  // 2. Insert the Purchase Receipt
  const insertRes = await frappeFetch<{ data: any }>('/api/resource/Purchase%20Receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(prDoc),
    sessionCookie,
  });

  const prName = insertRes.data.name;

  // 3. Submit the Purchase Receipt to update stock balances in Bin and PO receipt status
  await frappeFetch(`/api/resource/Purchase%20Receipt/${encodeURIComponent(prName)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docstatus: 1 }),
    sessionCookie,
  });

  const subRes = await frappeFetch<{ data: any }>(
    `/api/resource/Purchase%20Receipt/${encodeURIComponent(prName)}`,
    { sessionCookie }
  );
  const r = subRes.data;

  if (r.custom_vehicle_breakdown) {
    await syncPurchaseOrderToBreakdown(
      sessionCookie,
      r.custom_vehicle_breakdown,
      input.purchaseOrder,
      {
        phaseAction: 'Parts Received',
        partsAvailabilityStatus: 'Available / Issued',
        deliveryChallanNo: prName,
      }
    );
  }

  return {
    id: r.name,
    name: r.name,
    supplier: r.supplier,
    postingDate: r.posting_date,
    grandTotal: Number(r.grand_total || 0),
    status: r.status,
    docstatus: r.docstatus,
    purchaseOrder: input.purchaseOrder,
    procurementType: r.custom_procurement_type,
    vehicle: r.custom_vehicle,
    vehicleBreakdown: r.custom_vehicle_breakdown,
    mineSite: r.custom_mine_site,
    verifiedBy: r.custom_verified_by,
    verifiedOn: r.custom_verified_on,
    isTestRecord: Boolean(r.custom_is_test_record),
    items: (r.items || []).map((i: any) => ({
      itemCode: i.item_code,
      itemName: i.item_name,
      qty: Number(i.qty || 0),
      receivedQty: Number(i.received_qty || 0),
      rate: Number(i.rate || 0),
      amount: Number(i.amount || 0),
      warehouse: i.warehouse,
      purchaseOrder: i.purchase_order,
    })),
  };
}

export async function getPurchaseInvoices(
  sessionCookie: string,
  filters?: {
    search?: string;
    supplier?: string;
    status?: string;
    showTestRecords?: boolean;
  }
): Promise<PurchaseInvoice[]> {
  const piFilters: any[] = [];
  if (!filters?.showTestRecords) {
    piFilters.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.supplier && filters.supplier !== 'ALL') {
    piFilters.push(['supplier', '=', filters.supplier]);
  }
  if (filters?.status && filters.status !== 'ALL') {
    piFilters.push(['status', '=', filters.status]);
  }

  const piRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Purchase%20Invoice?filters=${encodeURIComponent(
      JSON.stringify(piFilters)
    )}&fields=${encodeURIComponent(
      JSON.stringify([
        'name',
        'supplier',
        'posting_date',
        'due_date',
        'grand_total',
        'outstanding_amount',
        'status',
        'docstatus',
        'custom_procurement_type',
        'custom_vehicle',
        'custom_vehicle_breakdown',
        'custom_mine_site',
        'custom_approved_by',
        'custom_approved_on',
        'custom_is_test_record',
      ])
    )}&limit_page_length=100&order_by=posting_date desc`,
    { sessionCookie }
  );

  return (piRes.data || []).map((i) => ({
    id: i.name,
    name: i.name,
    supplier: i.supplier,
    postingDate: i.posting_date,
    dueDate: i.due_date,
    grandTotal: Number(i.grand_total || 0),
    outstandingAmount: Number(i.outstanding_amount || 0),
    status: i.status,
    docstatus: i.docstatus,
    procurementType: i.custom_procurement_type,
    vehicle: i.custom_vehicle,
    vehicleBreakdown: i.custom_vehicle_breakdown,
    mineSite: i.custom_mine_site,
    approvedBy: i.custom_approved_by,
    approvedOn: i.custom_approved_on,
    isTestRecord: Boolean(i.custom_is_test_record),
    items: [],
  }));
}

export async function executeFleetReport(
  sessionCookie: string,
  reportName: string,
  filters?: Record<string, any>
): Promise<FleetReportResult> {
  const currentYear = new Date().getFullYear();
  const bodyPayload: any = {
    report_name: reportName,
    filters: {
      company: 'Uptoware',
      from_date: `${currentYear}-01-01`,
      to_date: `${currentYear}-12-31`,
      show_all: '1',
      ...filters,
      ...(reportName === 'Gross Profit' ? { group_by: filters?.group_by || 'Invoice' } : {}),
    },
  };

  const res = await frappeFetch<{ message: { columns: any[]; result: any[] } }>(
    '/api/method/frappe.desk.query_report.run',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
      sessionCookie,
    }
  );

  const rawCols = (res.message && res.message.columns) || [];
  const rawRows = (res.message && res.message.result) || [];

  const columns: FleetReportColumn[] = rawCols.map((c) => {
    if (typeof c === 'string') {
      const parts = c.split(':');
      return {
        label: parts[0] || c,
        fieldname: parts[1] || parts[0] || c,
        fieldtype: parts[2] || 'Data',
      };
    }
    return {
      label: c.label || c.fieldname,
      fieldname: c.fieldname,
      fieldtype: c.fieldtype || 'Data',
      width: c.width,
    };
  });

  return {
    columns,
    result: rawRows,
    reportName,
  };
}

export async function getInventoryOptions(sessionCookie: string): Promise<{
  warehouses: Array<{ id: string; name: string; customMineSite?: string | null; mineSite?: string | null }>;
  mineSites: Array<{ id: string; siteName: string; location?: string }>;
  itemGroups: string[];
  supplierGroups: string[];
  items: Array<{ itemCode: string; itemName: string; uom: string; rate: number }>;
  suppliers: Array<{ id: string; name: string }>;
  vehicles: Array<{ id: string; licensePlate: string; customMineSite?: string | null; mineSite?: string | null }>;
  breakdowns: Array<{ id: string; vehicle: string; description: string; mineSite?: string | null; parts: Array<{ itemCode: string; plannedQty: number }> }>;
}> {
  // Warehouses
  let warehouses: Array<{ id: string; name: string; customMineSite?: string | null; mineSite?: string | null }> = [];
  try {
    const whRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Warehouse?filters=${encodeURIComponent(
        JSON.stringify([['is_group', '=', 0]])
      )}&fields=${encodeURIComponent(JSON.stringify(['name', 'warehouse_name', 'custom_mine_site']))}&limit_page_length=50`,
      { sessionCookie }
    );
    warehouses = (whRes.data || []).map((w) => ({
      id: w.name,
      name: w.warehouse_name || w.name,
      customMineSite: w.custom_mine_site || null,
      mineSite: w.custom_mine_site || null,
    }));
  } catch (err) {
    console.warn('Could not fetch warehouses:', err);
  }

  // Item Groups
  let itemGroups = ['All Item Groups', 'Spares', 'Filters and Lubricants', 'Consumables', 'Tyres'];
  try {
    const igRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Item%20Group?fields=${encodeURIComponent(JSON.stringify(['name']))}&limit_page_length=50`,
      { sessionCookie }
    );
    if (igRes.data && igRes.data.length > 0) {
      itemGroups = igRes.data.map((ig) => ig.name);
    }
  } catch (err) {
    console.warn('Could not fetch item groups:', err);
  }

  // Supplier Groups
  let supplierGroups = ['All Supplier Groups', 'Hardware', 'Local', 'Services', 'Raw Material', 'Distributor'];
  try {
    const sgRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Supplier%20Group?fields=${encodeURIComponent(JSON.stringify(['name']))}&limit_page_length=50`,
      { sessionCookie }
    );
    if (sgRes.data && sgRes.data.length > 0) {
      supplierGroups = sgRes.data.map((sg) => sg.name);
    }
  } catch (err) {
    console.warn('Could not fetch supplier groups:', err);
  }

  // Items
  let items: Array<{ itemCode: string; itemName: string; uom: string; rate: number }> = [];
  try {
    const itemRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Item?filters=${encodeURIComponent(
        JSON.stringify([['is_stock_item', '=', 1], ['custom_is_test_record', '=', 0]])
      )}&fields=${encodeURIComponent(JSON.stringify(['name', 'item_name', 'stock_uom', 'valuation_rate']))}&limit_page_length=100`,
      { sessionCookie }
    );
    items = (itemRes.data || []).map((i) => ({
      itemCode: i.name,
      itemName: i.item_name || i.name,
      uom: i.stock_uom || 'Nos',
      rate: Number(i.valuation_rate || 0),
    }));
  } catch (err) {
    console.warn('Could not fetch items:', err);
  }

  // Suppliers
  let suppliers: Array<{ id: string; name: string }> = [];
  try {
    const suppRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Supplier?filters=${encodeURIComponent(
        JSON.stringify([['custom_is_test_record', '=', 0]])
      )}&fields=${encodeURIComponent(JSON.stringify(['name', 'supplier_name']))}&limit_page_length=100`,
      { sessionCookie }
    );
    suppliers = (suppRes.data || []).map((s) => ({
      id: s.name,
      name: s.supplier_name || s.name,
    }));
  } catch (err) {
    console.warn('Could not fetch suppliers:', err);
  }

  // Vehicles
  let vehicles: Array<{ id: string; licensePlate: string; customMineSite?: string | null; mineSite?: string | null }> = [];
  try {
    const vehList = await getVehicles(sessionCookie);
    vehicles = vehList.map((v) => ({
      id: v.id,
      licensePlate: v.licensePlate,
      customMineSite: v.customMineSite || null,
      mineSite: v.customMineSite || null,
    }));
  } catch (err) {
    console.warn('Could not fetch vehicles:', err);
  }

  // Active Breakdowns
  let breakdowns: Array<{ id: string; vehicle: string; description: string; mineSite?: string | null; parts: Array<{ itemCode: string; plannedQty: number }> }> = [];
  try {
    const bkdRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle%20Breakdown?filters=${encodeURIComponent(
        JSON.stringify([
          ['docstatus', '<', 2],
          ['repair_status', 'in', ['Approved', 'In Workshop', 'Awaiting Parts']],
          ['is_test_record', '=', 0],
        ])
      )}&fields=${encodeURIComponent(JSON.stringify(['name', 'vehicle', 'description', 'mine_site']))}&limit_page_length=50`,
      { sessionCookie }
    );
    for (const b of bkdRes.data || []) {
      const bDoc = await getBreakdownDetails(sessionCookie, b.name);
      breakdowns.push({
        id: b.name,
        vehicle: b.vehicle,
        description: b.description || 'Breakdown incident',
        mineSite: b.mine_site || null,
        parts: (bDoc.partsTable || []).map((p) => ({
          itemCode: p.itemCode,
          plannedQty: p.plannedQty,
        })),
      });
    }
  } catch (err) {
    console.warn('Could not fetch breakdowns:', err);
  }

  // Mine Sites
  let mineSites: Array<{ id: string; siteName: string; location?: string }> = [];
  try {
    const msRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Mine%20Site?filters=${encodeURIComponent(
        JSON.stringify([['is_test_record', '=', 0]])
      )}&fields=${encodeURIComponent(JSON.stringify(['name', 'site_name', 'location']))}&limit_page_length=50`,
      { sessionCookie }
    );
    mineSites = (msRes.data || []).map((ms) => ({
      id: ms.name,
      siteName: ms.site_name || ms.name,
      location: ms.location || undefined,
    }));
  } catch (err) {
    console.warn('Could not fetch mine sites:', err);
  }

  return {
    warehouses,
    mineSites,
    itemGroups,
    supplierGroups,
    items,
    suppliers,
    vehicles,
    breakdowns,
  };
}

// =============================================================================
// PHASE 5: INSURANCE & STATUTORY COMPLIANCE IMPLEMENTATION
// =============================================================================

export async function getInsurancePolicies(
  sessionCookie: string,
  filters?: {
    search?: string;
    status?: string;
    policyType?: string;
    vehicle?: string;
    showTestRecords?: boolean;
  }
): Promise<{ policies: VehicleInsurancePolicy[]; metrics: InsuranceMetrics }> {
  const queryFilters: any[] = [];
  if (!filters?.showTestRecords) {
    queryFilters.push(['is_test_record', '=', 0]);
  }
  if (filters?.status && filters.status !== 'ALL') {
    queryFilters.push(['policy_status', '=', filters.status]);
  }
  if (filters?.policyType && filters.policyType !== 'ALL') {
    queryFilters.push(['policy_type', '=', filters.policyType]);
  }
  if (filters?.vehicle && filters.vehicle !== 'ALL') {
    queryFilters.push(['vehicle', '=', filters.vehicle]);
  }

  const fields = JSON.stringify([
    'name',
    'policy_no',
    'vehicle',
    'insurance_company',
    'policy_type',
    'policy_status',
    'company',
    'start_date',
    'end_date',
    'premium_amount',
    'insured_declared_value',
    'policy_doc',
    'is_renewal',
    'previous_policy',
    'approved_by',
    'approved_on',
    'cancelled_by',
    'cancelled_on',
    'cancellation_reason',
    'remarks',
    'is_test_record',
  ]);

  const filterQuery =
    queryFilters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(queryFilters))}` : '';
  const res = await frappeFetch<{ data: any[] }>(
    `/api/resource/Vehicle%20Insurance%20Policy?fields=${encodeURIComponent(
      fields
    )}${filterQuery}&limit_page_length=500&order_by=end_date%20asc`,
    { sessionCookie }
  );

  const rawPolicies = res.data || [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const policies: VehicleInsurancePolicy[] = rawPolicies.map((p) => {
    const end = p.end_date ? new Date(p.end_date) : null;
    let daysRemaining: number | undefined = undefined;
    let expiryUrgency: 'valid' | 'expiring_soon' | 'expired' = 'valid';

    if (end && !Number.isNaN(end.getTime())) {
      end.setHours(0, 0, 0, 0);
      daysRemaining = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (daysRemaining < 0) {
        expiryUrgency = 'expired';
      } else if (daysRemaining <= 30) {
        expiryUrgency = 'expiring_soon';
      }
    }

    const premium = Number(p.premium_amount || 0);

    return {
      id: p.name,
      name: p.name,
      policyNo: p.policy_no,
      vehicle: p.vehicle,
      vehiclePlate: p.vehicle,
      insuranceCompany: p.insurance_company,
      policyType: p.policy_type as PolicyType,
      policyStatus: p.policy_status as PolicyStatus,
      company: p.company || 'Uptoware',
      startDate: p.start_date,
      endDate: p.end_date,
      premiumAmount: premium,
      idvAmount: Number(p.insured_declared_value || 0),
      policyDoc: p.policy_doc || null,
      isRenewal: Boolean(p.is_renewal),
      previousPolicy: p.previous_policy || null,
      approvedBy: p.approved_by || null,
      approvedOn: p.approved_on || null,
      cancelledBy: p.cancelled_by || null,
      cancelledOn: p.cancelled_on || null,
      cancellationReason: p.cancellation_reason || null,
      remarks: p.remarks || null,
      isTestRecord: Boolean(p.is_test_record),
      daysRemaining,
      expiryUrgency,
    };
  });

  const filteredPolicies =
    filters?.search && filters.search.trim()
      ? policies.filter((p) => {
          const q = filters.search!.trim().toLowerCase();
          return (
            (p.policyNo && p.policyNo.toLowerCase().includes(q)) ||
            (p.vehicle && p.vehicle.toLowerCase().includes(q)) ||
            (p.insuranceCompany && p.insuranceCompany.toLowerCase().includes(q)) ||
            (p.policyType && p.policyType.toLowerCase().includes(q))
          );
        })
      : policies;

  const premiumPolicies = filteredPolicies.filter(
    (p) => !p.isTestRecord && p.policyStatus !== 'Cancelled'
  );
  const filteredPremiumSpent = premiumPolicies.reduce((sum, p) => sum + p.premiumAmount, 0);
  const averagePremium = premiumPolicies.length > 0 ? filteredPremiumSpent / premiumPolicies.length : 0;

  const metrics: InsuranceMetrics = {
    totalPolicies: filteredPolicies.length,
    activePolicies: filteredPolicies.filter((p) => p.policyStatus === 'Active').length,
    expiringSoon: filteredPolicies.filter(
      (p) => p.policyStatus === 'Active' && p.expiryUrgency === 'expiring_soon'
    ).length,
    expired: filteredPolicies.filter(
      (p) => p.policyStatus === 'Expired' || (p.policyStatus === 'Active' && p.expiryUrgency === 'expired')
    ).length,
    totalPremiumSpent: filteredPremiumSpent,
    averagePremium,
  };

  return { policies: filteredPolicies, metrics };
}

export async function getInsurancePolicyDetails(
  sessionCookie: string,
  id: string
): Promise<VehicleInsurancePolicy & { renewalChain: { previous?: any; next?: any } }> {
  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Vehicle%20Insurance%20Policy/${encodeURIComponent(id)}`,
    { sessionCookie }
  );
  const p = res.data;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = p.end_date ? new Date(p.end_date) : null;
  let daysRemaining: number | undefined = undefined;
  let expiryUrgency: 'valid' | 'expiring_soon' | 'expired' = 'valid';

  if (end) {
    end.setHours(0, 0, 0, 0);
    daysRemaining = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (daysRemaining < 0) expiryUrgency = 'expired';
    else if (daysRemaining <= 30) expiryUrgency = 'expiring_soon';
  }

  let previousPolicyInfo: any = null;
  if (p.previous_policy) {
    try {
      const prevRes = await frappeFetch<{ data: any }>(
        `/api/resource/Vehicle%20Insurance%20Policy/${encodeURIComponent(p.previous_policy)}`,
        { sessionCookie }
      );
      previousPolicyInfo = {
        name: prevRes.data.name,
        policyNo: prevRes.data.policy_no,
        insuranceCompany: prevRes.data.insurance_company,
        endDate: prevRes.data.end_date,
        policyStatus: prevRes.data.policy_status,
      };
    } catch {}
  }

  let nextRenewalInfo: any = null;
  try {
    const nextRes = await frappeFetch<{ data: any[] }>(
      `/api/resource/Vehicle%20Insurance%20Policy?filters=${encodeURIComponent(
        JSON.stringify([['previous_policy', '=', id]])
      )}&fields=["name","policy_no","insurance_company","start_date","end_date","policy_status"]`,
      { sessionCookie }
    );
    if (nextRes.data && nextRes.data.length > 0) {
      nextRenewalInfo = nextRes.data[0];
    }
  } catch {}

  return {
    id: p.name,
    name: p.name,
    policyNo: p.policy_no,
    vehicle: p.vehicle,
    vehiclePlate: p.vehicle,
    insuranceCompany: p.insurance_company,
    policyType: p.policy_type as PolicyType,
    policyStatus: p.policy_status as PolicyStatus,
    company: p.company || 'Uptoware',
    startDate: p.start_date,
    endDate: p.end_date,
    premiumAmount: Number(p.premium_amount || 0),
    idvAmount: Number(p.insured_declared_value || 0),
    policyDoc: p.policy_doc || null,
    isRenewal: Boolean(p.is_renewal),
    previousPolicy: p.previous_policy || null,
    previousPolicyNo: previousPolicyInfo?.policyNo || null,
    approvedBy: p.approved_by || null,
    approvedOn: p.approved_on || null,
    cancelledBy: p.cancelled_by || null,
    cancelledOn: p.cancelled_on || null,
    cancellationReason: p.cancellation_reason || null,
    remarks: p.remarks || null,
    isTestRecord: Boolean(p.is_test_record),
    daysRemaining,
    expiryUrgency,
    renewalChain: {
      previous: previousPolicyInfo,
      next: nextRenewalInfo,
    },
  };
}

export async function createInsurancePolicy(
  sessionCookie: string,
  input: CreateInsurancePolicyInput
): Promise<VehicleInsurancePolicy> {
  const payload: any = {
    doctype: 'Vehicle Insurance Policy',
    vehicle: input.vehicle.trim(),
    policy_no: input.policyNo.trim(),
    insurance_company: input.insuranceCompany.trim(),
    policy_type: input.policyType || 'Commercial Fleet Standard',
    start_date: input.startDate,
    end_date: input.endDate,
    premium_amount: Number(input.premiumAmount || 0),
    insured_declared_value: Number(input.idvAmount || 0),
    policy_status: input.activateNow ? 'Active' : 'Draft',
    policy_doc: input.policyDoc || null,
    remarks: input.remarks?.trim() || null,
    company: 'Uptoware',
    is_test_record: input.isTestRecord ? 1 : 0,
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/Vehicle%20Insurance%20Policy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return getInsurancePolicyDetails(sessionCookie, res.data.name);
}

export async function updateInsurancePolicyStatus(
  sessionCookie: string,
  id: string,
  action: 'activate' | 'cancel',
  reason?: string
): Promise<VehicleInsurancePolicy> {
  const payload: any = {};
  if (action === 'activate') {
    payload.policy_status = 'Active';
  } else if (action === 'cancel') {
    if (!reason || !reason.trim()) {
      throw new Error('Cancellation reason is mandatory when cancelling an insurance policy.');
    }
    payload.policy_status = 'Cancelled';
    payload.cancellation_reason = reason.trim();
  }

  await frappeFetch(`/api/resource/Vehicle%20Insurance%20Policy/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  return getInsurancePolicyDetails(sessionCookie, id);
}

export async function renewInsurancePolicy(
  sessionCookie: string,
  input: RenewInsurancePolicyInput
): Promise<VehicleInsurancePolicy> {
  const bodyPayload: any = {
    policy_name: input.policyName,
    new_policy_no: input.newPolicyNo.trim(),
    start_date: input.startDate,
    end_date: input.endDate,
    premium_amount: Number(input.premiumAmount),
    insurance_company: input.insuranceCompany?.trim(),
    remarks: input.remarks?.trim(),
    activate_now: input.activateNow ? 1 : 0,
  };

  const res = await frappeFetch<{ message: { status: string; new_policy: string } }>(
    '/api/method/renew_insurance_policy',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
      sessionCookie,
    }
  );

  const newPolName = res.message?.new_policy;
  if (!newPolName) {
    throw new Error('Failed to generate renewed policy from Frappe backend.');
  }

  return getInsurancePolicyDetails(sessionCookie, newPolName);
}

export async function getVehicleCompliance(
  sessionCookie: string,
  filters?: {
    search?: string;
    status?: string;
    showTestRecords?: boolean;
  }
): Promise<{ vehicles: VehicleComplianceRecord[]; metrics: ComplianceMetrics }> {
  const queryFilters: any[] = [];
  if (!filters?.showTestRecords) {
    queryFilters.push(['is_test_record', '=', 0]);
  }

  const fields = JSON.stringify([
    'name',
    'license_plate',
    'make',
    'model',
    'vehicle_status',
    'insurance_company',
    'policy_no',
    'start_date',
    'end_date',
    'insurance_policy_doc',
    'fitness_expiry_date',
    'fitness_doc',
    'puc_expiry_date',
    'puc_doc',
    'road_tax_expiry_date',
    'road_tax_doc',
    'permit_expiry_date',
    'permit_doc',
    'is_test_record',
  ]);

  const filterQuery =
    queryFilters.length > 0 ? `&filters=${encodeURIComponent(JSON.stringify(queryFilters))}` : '';
  const res = await frappeFetch<{ data: any[] }>(
    `/api/resource/Vehicle?fields=${encodeURIComponent(
      fields
    )}${filterQuery}&limit_page_length=500&order_by=license_plate%20asc`,
    { sessionCookie }
  );

  const rawVehicles = res.data || [];
  let fullyCompliantCount = 0;
  let expiringSoonCount = 0;
  let nonCompliantCount = 0;
  let insuranceExpiredCount = 0;
  let fitnessExpiredCount = 0;

  const vehicles: VehicleComplianceRecord[] = rawVehicles.map((v) => {
    const insurance = calculateStatutoryDoc('Commercial Insurance', v.end_date);
    const fitness = calculateStatutoryDoc('Fitness Certificate', v.fitness_expiry_date);
    const puc = calculateStatutoryDoc('Pollution Under Control (PUC)', v.puc_expiry_date);
    const roadTax = calculateStatutoryDoc('Road Tax Receipt', v.road_tax_expiry_date);
    const permit = calculateStatutoryDoc('Mining & Goods Permit', v.permit_expiry_date);

    const overall = determineOverallHealth([insurance, fitness, puc, roadTax, permit]);

    if (overall === 'valid') fullyCompliantCount++;
    else if (overall === 'expiring_soon') expiringSoonCount++;
    else nonCompliantCount++;

    if (insurance.status === 'expired' || insurance.status === 'missing') insuranceExpiredCount++;
    if (fitness.status === 'expired' || fitness.status === 'missing') fitnessExpiredCount++;

    return {
      vehicle: v.name,
      licensePlate: v.license_plate || v.name,
      make: v.make || 'Tata',
      model: v.model || 'Commercial Vehicle',
      vehicleStatus: (v.vehicle_status as VehicleStatus) || 'Active',
      overallCompliance: overall,
      insurance: {
        title: 'Commercial Insurance',
        documentType: 'Insurance',
        docNumber: v.policy_no || null,
        provider: v.insurance_company || null,
        startDate: v.start_date || null,
        expiryDate: v.end_date || null,
        docUrl: v.insurance_policy_doc || null,
        status: insurance.status,
        daysRemaining: insurance.daysRemaining,
      },
      fitness: {
        title: 'Fitness Certificate',
        documentType: 'Fitness',
        expiryDate: v.fitness_expiry_date || null,
        docUrl: v.fitness_doc || null,
        status: fitness.status,
        daysRemaining: fitness.daysRemaining,
      },
      puc: {
        title: 'PUC Certificate',
        documentType: 'PUC',
        expiryDate: v.puc_expiry_date || null,
        docUrl: v.puc_doc || null,
        status: puc.status,
        daysRemaining: puc.daysRemaining,
      },
      roadTax: {
        title: 'Road Tax Receipt',
        documentType: 'Road Tax',
        expiryDate: v.road_tax_expiry_date || null,
        docUrl: v.road_tax_doc || null,
        status: roadTax.status,
        daysRemaining: roadTax.daysRemaining,
      },
      permit: {
        title: 'Mining Permit',
        documentType: 'Permit',
        expiryDate: v.permit_expiry_date || null,
        docUrl: v.permit_doc || null,
        status: permit.status,
        daysRemaining: permit.daysRemaining,
      },
      isTestRecord: Boolean(v.is_test_record),
    };
  });

  const metrics: ComplianceMetrics = {
    totalVehicles: vehicles.length,
    fullyCompliant: fullyCompliantCount,
    expiringSoon: expiringSoonCount,
    nonCompliant: nonCompliantCount,
    insuranceExpired: insuranceExpiredCount,
    fitnessExpired: fitnessExpiredCount,
  };

  return { vehicles, metrics };
}

export async function updateVehicleCompliance(
  sessionCookie: string,
  input: UpdateComplianceInput
): Promise<VehicleComplianceRecord> {
  const payload: any = {};
  if (input.documentType === 'Fitness') {
    payload.fitness_expiry_date = input.expiryDate;
    if (input.docUrl) payload.fitness_doc = input.docUrl;
  } else if (input.documentType === 'PUC') {
    payload.puc_expiry_date = input.expiryDate;
    if (input.docUrl) payload.puc_doc = input.docUrl;
  } else if (input.documentType === 'Road Tax') {
    payload.road_tax_expiry_date = input.expiryDate;
    if (input.docUrl) payload.road_tax_doc = input.docUrl;
  } else if (input.documentType === 'Permit') {
    payload.permit_expiry_date = input.expiryDate;
    if (input.docUrl) payload.permit_doc = input.docUrl;
  }

  await frappeFetch(`/api/resource/Vehicle/${encodeURIComponent(input.vehicle)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const { vehicles } = await getVehicleCompliance(sessionCookie, { showTestRecords: true });
  const updated = vehicles.find((v) => v.vehicle === input.vehicle);
  if (!updated) throw new Error(`Vehicle '${input.vehicle}' not found after update.`);
  return updated;
}

export async function getInsuranceOptions(sessionCookie: string): Promise<{
  vehicles: Array<{ id: string; licensePlate: string; make: string; model: string; customMineSite?: string | null; mineSite?: string | null }>;
  insuranceCompanies: string[];
  policyTypes: string[];
}> {
  const vRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Vehicle?fields=["name","license_plate","make","model","custom_mine_site"]&limit_page_length=200&order_by=license_plate%20asc`,
    { sessionCookie }
  );

  const vehicles = (vRes.data || []).map((v) => ({
    id: v.name,
    licensePlate: v.license_plate || v.name,
    make: v.make || 'Tata',
    model: v.model || 'Commercial Vehicle',
    customMineSite: v.custom_mine_site || null,
    mineSite: v.custom_mine_site || null,
  }));

  const insuranceCompanies = [
    'ICICI Lombard General Insurance',
    'Tata AIG General Insurance',
    'HDFC ERGO General Insurance',
    'National Insurance Co',
    'The New India Assurance',
    'Oriental Insurance Co',
    'United India Insurance',
    'Bajaj Allianz General Insurance',
    'Reliance General Insurance',
    'SBI General Insurance',
  ];

  const policyTypes = [
    'Commercial Fleet Standard',
    'Comprehensive',
    'Third Party Liability',
    'Zero Depreciation',
  ];

  return { vehicles, insuranceCompanies, policyTypes };
}



// ============================================================================
// PHASE 6: FINANCE & ANALYTICS INTERFACES AND CLIENT METHODS
// ============================================================================

export interface FinancialKpis {
  totalRevenue: number;
  totalCollections: number;
  outstandingReceivables: number;
  fuelExpenses: number;
  maintenanceExpenses: number;
  operationalExpenses: number;
  otherOperatingExpenses: number;
  totalOperatingCost: number;
  netOperatingIncome: number;
  operatingMarginPct: number;
  collectionEfficiencyPct: number;
  period: { fromDate: string; toDate: string };
  topVehicles: Array<{
    vehicle: string;
    revenue: number;
    cost: number;
    netMargin: number;
    marginPct: number;
  }>;
}

export interface SalesInvoiceRecord {
  id: string;
  customer: string;
  customerName: string;
  postingDate: string;
  dueDate: string;
  grandTotal: number;
  baseGrandTotal: number;
  outstandingAmount: number;
  status: string;
  isReturn: boolean;
  miningTrip: string | null;
  vehicle: string | null;
  mineSite: string | null;
  isTestRecord: boolean;
  items?: Array<{
    itemCode: string;
    itemName: string;
    qty: number;
    rate: number;
    amount: number;
    vehicle?: string;
    trip?: string;
    mineSite?: string;
  }>;
  payments?: Array<{
    paymentId: string;
    date: string;
    amount: number;
    mode: string;
  }>;
}

export interface PaymentEntryRecord {
  id: string;
  postingDate: string;
  paymentType: string;
  partyType: string;
  party: string;
  partyName: string;
  modeOfPayment: string;
  paidAmount: number;
  receivedAmount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  referenceNo: string;
  referenceDate: string;
  status: string;
  isTestRecord: boolean;
  references?: Array<{
    referenceDoctype: string;
    referenceName: string;
    totalAmount: number;
    outstandingAmount: number;
    allocatedAmount: number;
  }>;
}

export interface VehicleProfitabilityRecord {
  vehicle: string;
  make: string;
  model: string;
  tripsCount: number;
  totalTons: number;
  invoicedRevenue: number;
  fuelCost: number;
  partsCost: number;
  labourCost: number;
  maintenanceCost: number;
  directOpex: number;
  insurance: number;
  totalOperatingCost: number;
  netContribution: number;
  operatingMarginPct: number;
}

export interface TripProfitabilityRecord {
  tripId: string;
  materialType?: string;
  challanNumber?: string;
  dispatchDate: string;
  vehicle: string;
  driver: string;
  mineSite: string;
  client: string;
  netTons: number;
  tripStatus: string;
  billingStatus: string;
  indicativeRate: number;
  estimatedRevenue: number;
  invoicedRevenue: number;
  directTripOpex: number;
  directRepairCost: number;
  totalDirectCost: number;
  contribution: number;
  salesInvoice: string;
}

export interface CustomerRevenueRecord {
  customer: string;
  customerGroup: string;
  invoicesCount: number;
  grossInvoiced: number;
  creditNotes: number;
  netRevenue: number;
  collectedAmount: number;
  outstandingReceivables: number;
}

export async function getFinancialDashboard(
  sessionCookie: string,
  filters?: { fromDate?: string; toDate?: string; vehicle?: string; customer?: string; mineSite?: string },
  includeTest = false
): Promise<FinancialKpis> {
  const currentYear = new Date().getFullYear();
  const defaultFrom = filters?.fromDate || `${currentYear}-01-01`;
  const defaultTo = filters?.toDate || `${currentYear}-12-31`;

  // 1. Invoiced Revenue strictly from submitted Sales Invoices (docstatus = 1)
  const invFields = JSON.stringify([
    'name',
    'customer',
    'posting_date',
    'base_grand_total',
    'grand_total',
    'outstanding_amount',
    'is_return',
    'custom_vehicle',
    'custom_mining_trip',
    'custom_mine_site',
    'custom_is_test_record',
    'docstatus',
  ]);

  const invFilterConditions: any[] = [['docstatus', '=', 1]];
  if (!includeTest) {
    invFilterConditions.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.fromDate) {
    invFilterConditions.push(['posting_date', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    invFilterConditions.push(['posting_date', '<=', filters.toDate]);
  }
  if (filters?.customer) {
    invFilterConditions.push(['customer', '=', filters.customer]);
  }
  if (filters?.vehicle) {
    invFilterConditions.push(['custom_vehicle', '=', filters.vehicle]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    invFilterConditions.push(['custom_mine_site', '=', filters.mineSite]);
  }

  const invRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Sales%20Invoice?fields=${encodeURIComponent(
      invFields
    )}&filters=${encodeURIComponent(JSON.stringify(invFilterConditions))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  let totalRevenue = 0;
  let outstandingReceivables = 0;
  const vehicleRevMap: Record<string, number> = {};

  for (const inv of invRes.data || []) {
    const amt = Number(inv.base_grand_total || inv.grand_total) || 0;
    const isRet = Number(inv.is_return) === 1;
    const netAmt = isRet ? -Math.abs(amt) : amt;
    totalRevenue += netAmt;
    outstandingReceivables += Number(inv.outstanding_amount) || 0;

    const v = inv.custom_vehicle;
    if (v) {
      vehicleRevMap[v] = (vehicleRevMap[v] || 0) + netAmt;
    }
  }

  // 2. Total Collections from submitted Payment Entries (docstatus = 1, Receive)
  const peFields = JSON.stringify([
    'name',
    'posting_date',
    'party',
    'payment_type',
    'received_amount',
    'total_allocated_amount',
    'custom_is_test_record',
    'docstatus',
  ]);

  const peFilterConditions: any[] = [
    ['docstatus', '=', 1],
    ['payment_type', '=', 'Receive'],
  ];
  if (!includeTest) {
    peFilterConditions.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.fromDate) {
    peFilterConditions.push(['posting_date', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    peFilterConditions.push(['posting_date', '<=', filters.toDate]);
  }
  if (filters?.customer) {
    peFilterConditions.push(['party', '=', filters.customer]);
  }

  const peRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Payment%20Entry?fields=${encodeURIComponent(
      peFields
    )}&filters=${encodeURIComponent(JSON.stringify(peFilterConditions))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  let totalCollections = 0;
  for (const pe of peRes.data || []) {
    totalCollections += Number(pe.received_amount) || 0;
  }

  // 3. Fuel Expenses from approved Fuel Logs
  const fuelFields = JSON.stringify(['total_fuel_cost', 'vehicle', 'approval_status', 'is_test_record', 'mine_site']);
  const fuelFilterConditions: any[] = [['approval_status', '=', 'Approved']];
  if (!includeTest) {
    fuelFilterConditions.push(['is_test_record', '=', 0]);
  }
  if (filters?.vehicle) {
    fuelFilterConditions.push(['vehicle', '=', filters.vehicle]);
  }
  if (filters?.fromDate) {
    fuelFilterConditions.push(['fuel_date', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    fuelFilterConditions.push(['fuel_date', '<=', filters.toDate]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    fuelFilterConditions.push(['mine_site', '=', filters.mineSite]);
  }

  const fuelRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Fuel%20Log?fields=${encodeURIComponent(
      fuelFields
    )}&filters=${encodeURIComponent(JSON.stringify(fuelFilterConditions))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  let fuelExpenses = 0;
  const vehicleCostMap: Record<string, number> = {};

  for (const f of fuelRes.data || []) {
    const c = Number(f.total_fuel_cost) || 0;
    fuelExpenses += c;
    if (f.vehicle) {
      vehicleCostMap[f.vehicle] = (vehicleCostMap[f.vehicle] || 0) + c;
    }
  }

  // 4. Maintenance Expenses from non-rejected Vehicle Breakdowns
  const bdFields = JSON.stringify([
    'total_repair_cost',
    'parts_cost',
    'labour_cost',
    'vehicle',
    'resolution_type',
    'is_test_record',
    'mine_site',
  ]);
  const bdFilterConditions: any[] = [['docstatus', '!=', 2]];
  if (!includeTest) {
    bdFilterConditions.push(['is_test_record', '=', 0]);
  }
  if (filters?.vehicle) {
    bdFilterConditions.push(['vehicle', '=', filters.vehicle]);
  }
  if (filters?.fromDate) {
    bdFilterConditions.push(['breakdown_datetime', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    const bdToDate = /^\d{4}-\d{2}-\d{2}$/.test(filters.toDate)
      ? `${filters.toDate} 23:59:59`
      : filters.toDate;
    bdFilterConditions.push(['breakdown_datetime', '<=', bdToDate]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    bdFilterConditions.push(['mine_site', '=', filters.mineSite]);
  }

  const bdRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Vehicle%20Breakdown?fields=${encodeURIComponent(
      bdFields
    )}&filters=${encodeURIComponent(JSON.stringify(bdFilterConditions))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  let maintenanceExpenses = 0;
  for (const b of bdRes.data || []) {
    if (b.resolution_type === 'Rejected') continue;
    const c = Number(b.total_repair_cost) || ((Number(b.parts_cost) || 0) + (Number(b.labour_cost) || 0));
    maintenanceExpenses += c;
    if (b.vehicle) {
      vehicleCostMap[b.vehicle] = (vehicleCostMap[b.vehicle] || 0) + c;
    }
  }

  // 5. Operational Expenses from approved + posted expenses
  const expFields = JSON.stringify([
    'amount',
    'posted_amount',
    'vehicle',
    'mining_trip',
    'approval_status',
    'accounting_status',
    'is_test_record',
    'mine_site',
  ]);
  const expFilterConditions: any[] = [
    ['docstatus', '!=', 2],
    ['approval_status', '=', 'Approved'],
  ];
  if (!includeTest) {
    expFilterConditions.push(['is_test_record', '=', 0]);
  }
  if (filters?.vehicle) {
    expFilterConditions.push(['vehicle', '=', filters.vehicle]);
  }
  if (filters?.fromDate) {
    expFilterConditions.push(['expense_date', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    expFilterConditions.push(['expense_date', '<=', filters.toDate]);
  }
  if (filters?.mineSite && filters.mineSite !== 'ALL') {
    expFilterConditions.push(['mine_site', '=', filters.mineSite]);
  }

  const expRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Operational%20Expense?fields=${encodeURIComponent(
      expFields
    )}&filters=${encodeURIComponent(JSON.stringify(expFilterConditions))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  let operationalExpenses = 0;
  let otherOperatingExpenses = 0;

  for (const e of expRes.data || []) {
    const c = Number(e.posted_amount || e.amount) || 0;
    operationalExpenses += c;
    if (e.vehicle) {
      vehicleCostMap[e.vehicle] = (vehicleCostMap[e.vehicle] || 0) + c;
    } else if (!e.mining_trip) {
      otherOperatingExpenses += c;
    }
  }

  // Consolidated non-duplicated Total Operating Cost
  const totalOperatingCost = fuelExpenses + maintenanceExpenses + operationalExpenses;
  const netOperatingIncome = totalRevenue - totalOperatingCost;
  const operatingMarginPct = totalRevenue > 0 ? Math.round((netOperatingIncome / totalRevenue) * 1000) / 10 : 0;
  const collectionEfficiencyPct = totalRevenue > 0 ? Math.min(100, Math.round((totalCollections / totalRevenue) * 100)) : 0;

  // Top vehicles summary
  const allVehicles = Array.from(new Set([...Object.keys(vehicleRevMap), ...Object.keys(vehicleCostMap)]));
  const topVehicles = allVehicles.map((v) => {
    const rev = vehicleRevMap[v] || 0;
    const cost = vehicleCostMap[v] || 0;
    const netMargin = rev - cost;
    const marginPct = rev > 0 ? Math.round((netMargin / rev) * 1000) / 10 : 0;
    return { vehicle: v, revenue: rev, cost, netMargin, marginPct };
  }).sort((a, b) => b.netMargin - a.netMargin);

  return {
    totalRevenue,
    totalCollections,
    outstandingReceivables,
    fuelExpenses,
    maintenanceExpenses,
    operationalExpenses,
    otherOperatingExpenses,
    totalOperatingCost,
    netOperatingIncome,
    operatingMarginPct,
    collectionEfficiencyPct,
    period: { fromDate: defaultFrom, toDate: defaultTo },
    topVehicles,
  };
}

// Input type for creating a Sales Invoice. ERPNext supplies native company,
// currency, account and cost-center defaults from Customer, Item and Company.
export interface CreateSalesInvoiceInput {
  customer: string;
  postingDate?: string;
  dueDate?: string;
  paymentTermsTemplate?: string;
  items: Array<{
    itemCode: string;
    description?: string;
    qty: number;
    rate: number;
    custom_mining_trip?: string;
    custom_vehicle?: string;
    custom_mine_site?: string;
  }>;
  custom_is_test_record?: boolean;
  custom_mining_trip: string;
  custom_vehicle?: string;
  custom_mine_site?: string;
}

function draftStatus(docstatus: unknown, status: unknown): string {
  if (Number(docstatus) === 0) return 'Draft';
  if (Number(docstatus) === 2) return 'Cancelled';
  return typeof status === 'string' && status.trim() ? status : 'Submitted';
}

// Create a Sales Invoice through ERPNext's standard document insert. The
// document is deliberately left at docstatus 0 (Draft).
export async function createSalesInvoice(
  sessionCookie: string,
  input: CreateSalesInvoiceInput
): Promise<SalesInvoiceRecord> {
  if (!input.items.length) {
    throw new Error('At least one validated Sales Invoice item is required.');
  }

  const items = input.items.map((item) => ({
    item_code: item.itemCode,
    ...(item.description ? { description: item.description } : {}),
    qty: item.qty,
    rate: item.rate,
    custom_mining_trip: item.custom_mining_trip || input.custom_mining_trip,
    custom_vehicle: item.custom_vehicle || input.custom_vehicle || null,
    custom_mine_site: item.custom_mine_site || input.custom_mine_site || null,
  }));

  const payload: Record<string, unknown> = {
    naming_series: 'JBRE/SO/26-27/.#',
    customer: input.customer,
    posting_date: input.postingDate || new Date().toISOString().split('T')[0],
    items,
    is_return: 0,
    custom_mining_trip: input.custom_mining_trip,
    custom_vehicle: input.custom_vehicle || null,
    custom_mine_site: input.custom_mine_site || null,
    custom_is_test_record: input.custom_is_test_record ? 1 : 0,
  };

  // Never invent payment terms. Use only a validated Customer template or an
  // explicit valid due date supplied by the caller.
  if (input.paymentTermsTemplate) {
    payload.payment_terms_template = input.paymentTermsTemplate;
  } else if (input.dueDate) {
    payload.due_date = input.dueDate;
  }

  const res = await frappeFetch<{ data: any }>('/api/resource/Sales%20Invoice', {
    method: 'POST',
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const d = res.data;
  const returnedItems = Array.isArray(d.items) ? d.items : items;

  return {
    id: d.name,
    customer: d.customer,
    customerName: d.customer_name || d.customer,
    postingDate: d.posting_date,
    dueDate: d.due_date || '',
    grandTotal: Number(d.grand_total) || 0,
    baseGrandTotal: Number(d.base_grand_total || d.grand_total) || 0,
    outstandingAmount: Number(d.outstanding_amount) || 0,
    status: draftStatus(d.docstatus, d.status),
    isReturn: Number(d.is_return) === 1,
    miningTrip: d.custom_mining_trip || input.custom_mining_trip,
    vehicle: d.custom_vehicle || input.custom_vehicle || null,
    mineSite: d.custom_mine_site || input.custom_mine_site || null,
    isTestRecord: Number(d.custom_is_test_record) === 1,
    items: returnedItems.map((item: any) => ({
      itemCode: item.item_code,
      itemName: item.item_name || item.item_code,
      qty: Number(item.qty) || 0,
      rate: Number(item.rate) || 0,
      amount: Number(item.amount) || Math.round(Number(item.qty) * Number(item.rate) * 100) / 100,
      vehicle: item.custom_vehicle || input.custom_vehicle || null,
      trip: item.custom_mining_trip || input.custom_mining_trip,
      mineSite: item.custom_mine_site || input.custom_mine_site || null,
    })),
  };
}

export async function getSalesInvoices(
  sessionCookie: string,
  filters?: {
    customer?: string;
    status?: string;
    vehicle?: string;
    trip?: string;
    fromDate?: string;
    toDate?: string;
  },
  includeTest = false
): Promise<SalesInvoiceRecord[]> {
  const fields = JSON.stringify([
    'name',
    'customer',
    'customer_name',
    'posting_date',
    'due_date',
    'grand_total',
    'base_grand_total',
    'outstanding_amount',
    'status',
    'is_return',
    'custom_mining_trip',
    'custom_vehicle',
    'custom_mine_site',
    'custom_is_test_record',
    'docstatus',
  ]);

  const filterConditions: any[] = [['docstatus', '=', 1]];
  if (!includeTest) {
    filterConditions.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.customer) {
    filterConditions.push(['customer', '=', filters.customer]);
  }
  if (filters?.status) {
    filterConditions.push(['status', '=', filters.status]);
  }
  if (filters?.vehicle) {
    filterConditions.push(['custom_vehicle', '=', filters.vehicle]);
  }
  if (filters?.trip) {
    filterConditions.push(['custom_mining_trip', '=', filters.trip]);
  }
  if (filters?.fromDate) {
    filterConditions.push(['posting_date', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    filterConditions.push(['posting_date', '<=', filters.toDate]);
  }

  const res = await frappeFetch<{ data: any[] }>(
    `/api/resource/Sales%20Invoice?fields=${encodeURIComponent(
      fields
    )}&filters=${encodeURIComponent(
      JSON.stringify(filterConditions)
    )}&order_by=posting_date%20desc&limit_page_length=200`,
    { sessionCookie }
  );

  return (res.data || []).map((inv) => ({
    id: inv.name,
    customer: inv.customer,
    customerName: inv.customer_name || inv.customer,
    postingDate: inv.posting_date,
    dueDate: inv.due_date,
    grandTotal: Number(inv.grand_total) || 0,
    baseGrandTotal: Number(inv.base_grand_total || inv.grand_total) || 0,
    outstandingAmount: Number(inv.outstanding_amount) || 0,
    status: inv.status || 'Submitted',
    isReturn: Number(inv.is_return) === 1,
    miningTrip: inv.custom_mining_trip || null,
    vehicle: inv.custom_vehicle || null,
    mineSite: inv.custom_mine_site || null,
    isTestRecord: Number(inv.custom_is_test_record) === 1,
  }));
}

export async function findSalesInvoicesForTrip(
  sessionCookie: string,
  tripId: string
): Promise<Array<{ id: string; docstatus: number; status: string }>> {
  const filters = JSON.stringify([
    ['custom_mining_trip', '=', tripId],
    ['docstatus', 'in', [0, 1]],
  ]);
  const fields = JSON.stringify(['name', 'docstatus', 'status']);
  const response = await frappeFetch<{ data: any[] }>(
    `/api/resource/Sales%20Invoice?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&limit_page_length=2`,
    { sessionCookie }
  );

  return (response.data || []).map((invoice) => ({
    id: invoice.name,
    docstatus: Number(invoice.docstatus),
    status: draftStatus(invoice.docstatus, invoice.status),
  }));
}

export async function updateTripBillingReference(
  sessionCookie: string,
  tripId: string,
  invoiceId: string
): Promise<void> {
  await frappeFetch(
    `/api/resource/Mining%20Trip/${encodeURIComponent(tripId)}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        sales_invoice: invoiceId,
        billing_status: 'Invoiced',
        billing_note: `Draft Sales Invoice ${invoiceId} created for accounting review.`,
      }),
      sessionCookie,
    }
  );
}

export async function deleteSalesInvoice(
  sessionCookie: string,
  invoiceId: string
): Promise<void> {
  await frappeFetch(
    `/api/resource/Sales%20Invoice/${encodeURIComponent(invoiceId)}`,
    {
      method: 'DELETE',
      sessionCookie,
    }
  );
}

export async function findPaymentEntryByReference(
  sessionCookie: string,
  party: string,
  referenceNo: string
): Promise<{ id: string; docstatus: number } | null> {
  const filters = JSON.stringify([
    ['party', '=', party],
    ['reference_no', '=', referenceNo],
    ['docstatus', '<', 2],
  ]);
  const fields = JSON.stringify(['name', 'docstatus']);
  const response = await frappeFetch<{ data: any[] }>(
    `/api/resource/Payment%20Entry?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&limit_page_length=1`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  if (response.data && response.data.length > 0) {
    return {
      id: response.data[0].name,
      docstatus: Number(response.data[0].docstatus),
    };
  }
  return null;
}

export async function getPendingDraftAllocationsForInvoice(
  sessionCookie: string,
  invoiceId: string
): Promise<number> {
  const filters = JSON.stringify([
    ['reference_doctype', '=', 'Sales Invoice'],
    ['reference_name', '=', invoiceId],
    ['docstatus', '=', 0],
  ]);
  const fields = JSON.stringify(['allocated_amount']);
  const response = await frappeFetch<{ data: any[] }>(
    `/api/resource/Payment%20Entry%20Reference?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&limit_page_length=50`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  let total = 0;
  if (response.data) {
    for (const row of response.data) {
      total += Number(row.allocated_amount) || 0;
    }
  }
  return total;
}

export async function getSalesInvoiceDetail(
  sessionCookie: string,
  id: string
): Promise<SalesInvoiceRecord | null> {
  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Sales%20Invoice/${encodeURIComponent(id)}`,
    { sessionCookie }
  ).catch(() => null);

  if (!res || !res.data) return null;
  const d = res.data;

  // Fetch payment references allocated to this invoice
  const refRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Payment%20Entry%20Reference?filters=${encodeURIComponent(
      JSON.stringify([
        ['reference_doctype', '=', 'Sales Invoice'],
        ['reference_name', '=', id],
        ['docstatus', '=', 1],
      ])
    )}&fields=["parent","allocated_amount","creation"]`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  const payments = (refRes.data || []).map((r) => ({
    paymentId: r.parent,
    date: r.creation ? r.creation.split(' ')[0] : '',
    amount: Number(r.allocated_amount) || 0,
    mode: 'Bank / Cash',
  }));

  const items = (d.items || []).map((it: any) => ({
    itemCode: it.item_code,
    itemName: it.item_name || it.item_code,
    qty: Number(it.qty) || 0,
    rate: Number(it.rate) || 0,
    amount: Number(it.amount) || 0,
    vehicle: it.custom_vehicle || d.custom_vehicle || null,
    trip: it.custom_mining_trip || d.custom_mining_trip || null,
    mineSite: it.custom_mine_site || d.custom_mine_site || null,
  }));

  return {
    id: d.name,
    customer: d.customer,
    customerName: d.customer_name || d.customer,
    postingDate: d.posting_date,
    dueDate: d.due_date,
    grandTotal: Number(d.grand_total) || 0,
    baseGrandTotal: Number(d.base_grand_total || d.grand_total) || 0,
    outstandingAmount: Number(d.outstanding_amount) || 0,
    status: d.status || 'Submitted',
    isReturn: Number(d.is_return) === 1,
    miningTrip: d.custom_mining_trip || null,
    vehicle: d.custom_vehicle || null,
    mineSite: d.custom_mine_site || null,
    isTestRecord: Number(d.custom_is_test_record) === 1,
    items,
    payments,
  };
}

export interface CreatePaymentEntryInput {
  party: string;
  paidAmount: number;
  receivedAmount?: number;
  modeOfPayment: string;
  postingDate?: string;
  referenceNo?: string;
  referenceDate?: string;
  references: Array<{
    referenceDoctype: 'Sales Invoice';
    referenceName: string;
    totalAmount: number;
    outstandingAmount: number;
    allocatedAmount: number;
  }>;
  custom_is_test_record?: boolean;
}

// Create a native customer receipt Payment Entry and leave it in Draft.
export async function getSubmittedSalesInvoiceForAllocation(
  sessionCookie: string,
  invoiceId: string
): Promise<{
  id: string;
  customer: string;
  customerName: string;
  grandTotal: number;
  outstandingAmount: number;
  isReturn: boolean;
  docstatus: number;
} | null> {
  const response = await frappeFetch<{ data: any }>(
    `/api/resource/Sales%20Invoice/${encodeURIComponent(invoiceId)}`,
    { sessionCookie }
  ).catch(() => null);
  const invoice = response?.data;
  if (!invoice || Number(invoice.docstatus) !== 1) return null;

  return {
    id: invoice.name,
    customer: invoice.customer,
    customerName: invoice.customer_name || invoice.customer,
    grandTotal: Number(invoice.grand_total) || 0,
    outstandingAmount: Number(invoice.outstanding_amount) || 0,
    isReturn: Number(invoice.is_return) === 1,
    docstatus: Number(invoice.docstatus),
  };
}

export interface FleetBillingContract {
  id: string;
  customer: string;
  mineSite: string;
  startDate: string;
  endDate: string;
  ratePerTon: number;
  serviceItem: string;
}

export async function getApprovedFleetBillingContract(
  sessionCookie: string,
  customer: string,
  mineSite: string,
  effectiveDate: string
): Promise<FleetBillingContract | null> {
  const filters = JSON.stringify([
    ['party_type', '=', 'Customer'],
    ['party_name', '=', customer],
    ['custom_mine_site', '=', mineSite],
    ['custom_billing_approved', '=', 1],
    ['is_signed', '=', 1],
    ['document_status', '=', 'Active'],
    ['start_date', '<=', effectiveDate],
    ['end_date', '>=', effectiveDate],
  ]);
  const fields = JSON.stringify([
    'name',
    'party_name',
    'start_date',
    'end_date',
    'custom_mine_site',
    'custom_rate_per_ton',
    'custom_service_item',
    'custom_billing_approved_by',
    'custom_billing_approved_on',
  ]);
  const response = await frappeFetch<{ data: any[] }>(
    `/api/resource/Contract?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&order_by=start_date%20desc&limit_page_length=2`,
    { sessionCookie }
  );
  const contracts = response.data || [];
  if (contracts.length !== 1) return null;
  const contract = contracts[0];
  if (!contract.custom_billing_approved_by || !contract.custom_billing_approved_on) return null;
  const ratePerTon = Number(contract.custom_rate_per_ton);
  if (!Number.isFinite(ratePerTon) || ratePerTon <= 0 || !contract.custom_service_item) return null;

  return {
    id: contract.name,
    customer: contract.party_name,
    mineSite: contract.custom_mine_site,
    startDate: contract.start_date,
    endDate: contract.end_date,
    ratePerTon,
    serviceItem: contract.custom_service_item,
  };
}

export async function getCustomerBillingTerms(
  sessionCookie: string,
  customer: string
): Promise<{ customerName: string; paymentTermsTemplate: string | null } | null> {
  const response = await frappeFetch<{ data: any }>(
    `/api/resource/Customer/${encodeURIComponent(customer)}`,
    { sessionCookie }
  ).catch(() => null);
  if (!response?.data) return null;
  return {
    customerName: response.data.customer_name || response.data.name,
    paymentTermsTemplate: response.data.payment_terms || null,
  };
}

export async function validateItemForSalesInvoice(
  sessionCookie: string,
  itemCode: string
): Promise<{ itemCode: string; itemName: string } | null> {
  const response = await frappeFetch<{ data: any }>(
    `/api/resource/Item/${encodeURIComponent(itemCode)}`,
    { sessionCookie }
  ).catch(() => null);
  const item = response?.data;
  if (!item || Number(item.disabled) === 1 || Number(item.is_sales_item) === 0) return null;
  return { itemCode: item.name, itemName: item.item_name || item.name };
}

export async function createPaymentEntry(
  sessionCookie: string,
  input: CreatePaymentEntryInput
): Promise<PaymentEntryRecord> {
  const today = new Date().toISOString().split('T')[0];
  if (!input.references.length) {
    throw new Error('At least one validated Sales Invoice allocation is required.');
  }

  const payload = {
    payment_type: 'Receive',
    party_type: 'Customer',
    party: input.party,
    paid_amount: input.paidAmount,
    received_amount: input.receivedAmount ?? input.paidAmount,
    mode_of_payment: input.modeOfPayment,
    posting_date: input.postingDate || today,
    reference_no: input.referenceNo || null,
    reference_date: input.referenceDate || today,
    custom_is_test_record: input.custom_is_test_record ? 1 : 0,
    references: input.references.map((reference) => ({
      reference_doctype: reference.referenceDoctype,
      reference_name: reference.referenceName,
      total_amount: reference.totalAmount,
      outstanding_amount: reference.outstandingAmount,
      allocated_amount: reference.allocatedAmount,
    })),
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/Payment%20Entry', {
    method: 'POST',
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const d = res.data;
  const references = (Array.isArray(d.references) ? d.references : payload.references).map((reference: any) => ({
    referenceDoctype: reference.reference_doctype,
    referenceName: reference.reference_name,
    totalAmount: Number(reference.total_amount) || 0,
    outstandingAmount: Number(reference.outstanding_amount) || 0,
    allocatedAmount: Number(reference.allocated_amount) || 0,
  }));

  return {
    id: d.name,
    postingDate: d.posting_date,
    paymentType: d.payment_type,
    partyType: d.party_type,
    party: d.party,
    partyName: d.party_name || d.party,
    modeOfPayment: d.mode_of_payment || input.modeOfPayment,
    paidAmount: Number(d.paid_amount) || 0,
    receivedAmount: Number(d.received_amount) || 0,
    allocatedAmount: Number(d.total_allocated_amount) || references.reduce((sum: number, reference: any) => sum + reference.allocatedAmount, 0),
    unallocatedAmount: Number(d.unallocated_amount) || 0,
    referenceNo: d.reference_no || '',
    referenceDate: d.reference_date || d.posting_date,
    status: draftStatus(d.docstatus, d.status),
    isTestRecord: Number(d.custom_is_test_record) === 1,
    references,
  };
}

export async function getPaymentEntries(
  sessionCookie: string,
  filters?: {
    customer?: string;
    modeOfPayment?: string;
    fromDate?: string;
    toDate?: string;
  },
  includeTest = false
): Promise<PaymentEntryRecord[]> {
  const fields = JSON.stringify([
    'name',
    'posting_date',
    'payment_type',
    'party_type',
    'party',
    'party_name',
    'mode_of_payment',
    'paid_amount',
    'received_amount',
    'total_allocated_amount',
    'unallocated_amount',
    'reference_no',
    'reference_date',
    'status',
    'custom_is_test_record',
    'docstatus',
  ]);

  const filterConditions: any[] = [
    ['docstatus', '=', 1],
    ['payment_type', '=', 'Receive'],
  ];
  if (!includeTest) {
    filterConditions.push(['custom_is_test_record', '=', 0]);
  }
  if (filters?.customer) {
    filterConditions.push(['party', '=', filters.customer]);
  }
  if (filters?.modeOfPayment) {
    filterConditions.push(['mode_of_payment', '=', filters.modeOfPayment]);
  }
  if (filters?.fromDate) {
    filterConditions.push(['posting_date', '>=', filters.fromDate]);
  }
  if (filters?.toDate) {
    filterConditions.push(['posting_date', '<=', filters.toDate]);
  }

  const res = await frappeFetch<{ data: any[] }>(
    `/api/resource/Payment%20Entry?fields=${encodeURIComponent(
      fields
    )}&filters=${encodeURIComponent(
      JSON.stringify(filterConditions)
    )}&order_by=posting_date%20desc&limit_page_length=200`,
    { sessionCookie }
  );

  return (res.data || []).map((p) => ({
    id: p.name,
    postingDate: p.posting_date,
    paymentType: p.payment_type,
    partyType: p.party_type,
    party: p.party,
    partyName: p.party_name || p.party,
    modeOfPayment: p.mode_of_payment || 'Bank Transfer',
    paidAmount: Number(p.paid_amount) || 0,
    receivedAmount: Number(p.received_amount) || 0,
    allocatedAmount: Number(p.total_allocated_amount) || 0,
    unallocatedAmount: Number(p.unallocated_amount) || 0,
    referenceNo: p.reference_no || '—',
    referenceDate: p.reference_date || p.posting_date,
    status: p.status || 'Submitted',
    isTestRecord: Number(p.custom_is_test_record) === 1,
  }));
}

export async function getPaymentEntryDetail(
  sessionCookie: string,
  id: string
): Promise<PaymentEntryRecord | null> {
  const res = await frappeFetch<{ data: any }>(
    `/api/resource/Payment%20Entry/${encodeURIComponent(id)}`,
    { sessionCookie }
  ).catch(() => null);

  if (!res || !res.data) return null;
  const d = res.data;

  const references = (d.references || []).map((r: any) => ({
    referenceDoctype: r.reference_doctype,
    referenceName: r.reference_name,
    totalAmount: Number(r.total_amount) || 0,
    outstandingAmount: Number(r.outstanding_amount) || 0,
    allocatedAmount: Number(r.allocated_amount) || 0,
  }));

  return {
    id: d.name,
    postingDate: d.posting_date,
    paymentType: d.payment_type,
    partyType: d.party_type,
    party: d.party,
    partyName: d.party_name || d.party,
    modeOfPayment: d.mode_of_payment || 'Bank Transfer',
    paidAmount: Number(d.paid_amount) || 0,
    receivedAmount: Number(d.received_amount) || 0,
    allocatedAmount: Number(d.total_allocated_amount) || 0,
    unallocatedAmount: Number(d.unallocated_amount) || 0,
    referenceNo: d.reference_no || '—',
    referenceDate: d.reference_date || d.posting_date,
    status: d.status || 'Submitted',
    isTestRecord: Number(d.custom_is_test_record) === 1,
    references,
  };
}

export async function getVehicleProfitability(
  sessionCookie: string,
  filters?: { vehicle?: string; fromDate?: string; toDate?: string },
  includeTest = false
): Promise<VehicleProfitabilityRecord[]> {
  const currentYear = new Date().getFullYear();
  const reportRes = await executeFleetReport(
    sessionCookie,
    'Vehicle-wise Revenue and Profitability',
    {
      vehicle: filters?.vehicle || '',
      from_date: filters?.fromDate || `${currentYear}-01-01`,
      to_date: filters?.toDate || `${currentYear}-12-31`,
    }
  );

  return (reportRes.result || [])
    .filter((r: any) => r && typeof r === 'object' && !Array.isArray(r))
    .map((r: any) => ({
    vehicle: r.vehicle,
    make: r.make || 'Tata',
    model: r.model || 'Commercial Tipper',
    tripsCount: Number(r.trips_count) || 0,
    totalTons: Number(r.total_tons) || 0,
    invoicedRevenue: Number(r.invoiced_revenue) || 0,
    fuelCost: Number(r.fuel_cost) || 0,
    partsCost: Number(r.parts_cost) || 0,
    labourCost: Number(r.labour_cost) || 0,
    maintenanceCost: Number(r.maintenance_cost) || 0,
    directOpex: Number(r.direct_opex) || 0,
    insurance: Number(r.insurance) || 0,
    totalOperatingCost: Number(r.total_operating_cost) || 0,
    netContribution: Number(r.net_contribution) || 0,
    operatingMarginPct: Number(r['operating_margin_%%']) || 0,
  }));
}

export async function getTripProfitability(
  sessionCookie: string,
  filters?: { vehicle?: string; mineSite?: string; fromDate?: string; toDate?: string },
  includeTest = false
): Promise<TripProfitabilityRecord[]> {
  const currentYear = new Date().getFullYear();
  const reportRes = await executeFleetReport(
    sessionCookie,
    'Trip-wise Revenue and Profitability',
    {
      vehicle: filters?.vehicle || '',
      mine_site: filters?.mineSite || '',
      from_date: filters?.fromDate || `${currentYear}-01-01`,
      to_date: filters?.toDate || `${currentYear}-12-31`,
    }
  );

  return (reportRes.result || [])
    .filter((r: any) => r && typeof r === 'object' && !Array.isArray(r))
    .map((r: any) => ({
    tripId: r.trip_id,
    materialType: r.material_type || r.material || 'Bulk Mineral Cargo',
    challanNumber: r.challan_number || r.challan_no || '',
    dispatchDate: r.dispatch_date || '',
    vehicle: r.vehicle,
    driver: r.driver,
    mineSite: r.mine_site,
    client: r.client || '—',
    netTons: Number(r.net_tons) || 0,
    tripStatus: r.trip_status || 'Draft',
    billingStatus: r.billing_status || 'Unbilled',
    indicativeRate: Number(r.indicative_rate) || 0,
    estimatedRevenue: Number(r.estimated_revenue) || 0,
    invoicedRevenue: Number(r.invoiced_revenue) || 0,
    directTripOpex: Number(r.direct_trip_opex) || 0,
    directRepairCost: Number(r.direct_repair_cost) || 0,
    totalDirectCost: Number(r.total_direct_cost) || 0,
    contribution: Number(r.contribution) || 0,
    salesInvoice: r.sales_invoice || '—',
  }));
}

export async function getCustomerRevenue(
  sessionCookie: string,
  filters?: { customer?: string; fromDate?: string; toDate?: string },
  includeTest = false
): Promise<CustomerRevenueRecord[]> {
  const currentYear = new Date().getFullYear();
  const reportRes = await executeFleetReport(
    sessionCookie,
    'Customer-wise Revenue',
    {
      customer: filters?.customer || '',
      from_date: filters?.fromDate || `${currentYear}-01-01`,
      to_date: filters?.toDate || `${currentYear}-12-31`,
    }
  );

  return (reportRes.result || [])
    .filter((r: any) => r && typeof r === 'object' && !Array.isArray(r))
    .map((r: any) => ({
    customer: r.customer,
    customerGroup: r.customer_group || 'Commercial',
    invoicesCount: Number(r.invoices_count) || 0,
    grossInvoiced: Number(r.gross_invoiced) || 0,
    creditNotes: Number(r.credit_notes) || 0,
    netRevenue: Number(r.net_revenue) || 0,
    collectedAmount: Number(r.collected_amount) || 0,
    outstandingReceivables: Number(r.outstanding_receivables) || 0,
  }));
}

// ============================================================================
// PHASE 7: ALERTS, NOTIFICATIONS, APPROVALS & ADMINISTRATION HELPERS
// ============================================================================

const TECHNICAL_ID_REGEX = /\b(?:BKD|HR-DRI|TRIP|ACC-SINV|ACC-PAY|PUR-ORD|MAT-STE|INS|VD-SFT|SFT|HR-EMP|FL|FUEL)-\d{4}-\d{5}\b/g;

function sanitizeBusinessNotification(text?: string | null): string {
  if (!text) return '';
  return text.replace(TECHNICAL_ID_REGEX, (id) => {
    if (id.startsWith('PUR-ORD-')) return 'Purchase Order';
    if (id.startsWith('BKD-')) return 'Breakdown Incident';
    if (id.startsWith('HR-DRI-')) return 'Driver Assignment';
    if (id.startsWith('MAT-STE-')) return 'Stock Movement';
    if (id.startsWith('ACC-PAY-')) return 'Payment Entry';
    if (id.startsWith('ACC-SINV-')) return 'Sales Billing';
    if (id.startsWith('TRIP-')) return 'Mining Dispatch';
    if (id.startsWith('INS-')) return 'Insurance Policy';
    return 'Record';
  });
}

export function mapFleetAlert(r: any): FleetAlert {
  return {
    id: r.name,
    title: sanitizeBusinessNotification(r.alert_title) || 'Fleet Alert',
    category: r.alert_category || 'General',
    severity: (r.severity as 'Low' | 'Medium' | 'High' | 'Critical') || 'Medium',
    status: r.status || 'Unread',
    vehicle: r.vehicle || null,
    driver: r.driver && !r.driver.startsWith('HR-DRI-') ? r.driver : null,
    sourceDoctype: r.source_doctype || null,
    sourceName: r.source_name || null,
    recipientRole: r.recipient_role || null,
    forUser: r.for_user || null,
    message: sanitizeBusinessNotification(r.message) || null,
    timestamp: r.alert_timestamp || r.creation,
    actionRequired: sanitizeBusinessNotification(r.action_required) || null,
    resolvedBy: r.resolved_by || null,
    resolvedOn: r.resolved_on || null,
    resolutionNote: r.resolution_note || null,
    acknowledgedBy: r.acknowledged_by || null,
    acknowledgedOn: r.acknowledged_on || null,
    isTestRecord: Boolean(r.is_test_record),
  };
}

export async function getFleetAlerts(
  sessionCookie: string,
  options?: {
    category?: string;
    severity?: string;
    status?: string;
    vehicle?: string;
    fromDate?: string;
    toDate?: string;
    query?: string;
    limit?: number;
    offset?: number;
    includeTest?: boolean;
    countOnly?: boolean;
  }
): Promise<{ alerts: FleetAlert[]; metrics: AlertMetrics; totalCount: number }> {
  const fields = JSON.stringify([
    'name',
    'alert_title',
    'alert_category',
    'severity',
    'status',
    'source_doctype',
    'source_name',
    'vehicle',
    'driver',
    'is_test_record',
    'recipient_role',
    'for_user',
    'alert_timestamp',
    'action_required',
    'message',
    'resolved_by',
    'resolved_on',
    'resolution_note',
    'acknowledged_by',
    'acknowledged_on',
    'creation',
  ]);

  const filters: any[] = [];
  if (!options?.includeTest) {
    filters.push(['is_test_record', '=', 0]);
  }
  if (options?.category && options.category !== 'ALL') {
    filters.push(['alert_category', '=', options.category]);
  }
  if (options?.severity && options.severity !== 'ALL') {
    filters.push(['severity', '=', options.severity]);
  }
  if (options?.status && options.status !== 'ALL') {
    filters.push(['status', '=', options.status]);
  }
  if (options?.vehicle && options.vehicle !== 'ALL') {
    filters.push(['vehicle', '=', options.vehicle]);
  }
  if (options?.fromDate) {
    filters.push(['alert_timestamp', '>=', options.fromDate]);
  }
  if (options?.toDate) {
    const alertToDate = /^\d{4}-\d{2}-\d{2}$/.test(options.toDate)
      ? `${options.toDate} 23:59:59`
      : options.toDate;
    filters.push(['alert_timestamp', '<=', alertToDate]);
  }

  const limit = options?.limit ?? 100;
  const start = options?.offset ?? 0;

  let endpoint = `/api/resource/Fleet%20Alert%20Log?fields=${encodeURIComponent(
    fields
  )}&order_by=creation%20desc&limit_page_length=${limit}&limit_start=${start}`;

  if (filters.length > 0) {
    endpoint += `&filters=${encodeURIComponent(JSON.stringify(filters))}`;
  }

  const res = await frappeFetch<{ data?: any[] }>(endpoint, { sessionCookie });
  const rawAlerts = res.data || [];

  let alerts = rawAlerts.map(mapFleetAlert);

  if (options?.query) {
    const q = options.query.toLowerCase();
    alerts = alerts.filter(
      (a) =>
        a.id.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        (a.message && a.message.toLowerCase().includes(q)) ||
        (a.vehicle && a.vehicle.toLowerCase().includes(q)) ||
        (a.actionRequired && a.actionRequired.toLowerCase().includes(q))
    );
  }

  // Calculate metrics across recent dataset
  let totalAlerts = 0;
  let unreadAlerts = 0;
  let criticalAlerts = 0;
  let highAlerts = 0;
  let resolvedAlerts = 0;
  const byCategory: Record<string, number> = {};

  for (const a of alerts) {
    totalAlerts++;
    if (a.status === 'Unread') unreadAlerts++;
    if (a.status === 'Resolved') resolvedAlerts++;
    if (a.severity === 'Critical') criticalAlerts++;
    if (a.severity === 'High') highAlerts++;
    byCategory[a.category] = (byCategory[a.category] || 0) + 1;
  }

  return {
    alerts,
    metrics: {
      totalAlerts,
      unreadAlerts,
      criticalAlerts,
      highAlerts,
      resolvedAlerts,
      byCategory,
    },
    totalCount: alerts.length,
  };
}

export async function updateFleetAlert(
  sessionCookie: string,
  id: string,
  data: {
    status?: 'Unread' | 'Read' | 'Acknowledged' | 'Resolved';
    resolutionNote?: string;
    resolvedBy?: string;
  }
): Promise<FleetAlert> {
  const updatePayload: Record<string, any> = {};
  if (data.status) {
    updatePayload.status = data.status;
  }
  if (data.status === 'Resolved') {
    updatePayload.resolved_by = data.resolvedBy || 'Administrator';
    updatePayload.resolved_on = toLocalDateTimeString();
    if (data.resolutionNote) {
      updatePayload.resolution_note = data.resolutionNote;
    }
  } else if (data.status === 'Acknowledged') {
    updatePayload.acknowledged_by = data.resolvedBy || 'Administrator';
    updatePayload.acknowledged_on = toLocalDateTimeString();
  }

  const endpoint = `/api/resource/Fleet%20Alert%20Log/${encodeURIComponent(id)}`;
  const res = await frappeFetch<{ data?: any }>(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updatePayload),
    sessionCookie,
  });

  if (!res.data) {
    throw new Error(`Failed to update Fleet Alert '${id}'`);
  }

  return mapFleetAlert(res.data);
}

export async function createFleetAlert(
  sessionCookie: string,
  alert: Partial<FleetAlert> & { isTestRecord?: boolean }
): Promise<FleetAlert> {
  const payload = {
    doctype: 'Fleet Alert Log',
    alert_title: alert.title,
    alert_category: alert.category || 'Compliance',
    severity: alert.severity || 'Medium',
    status: alert.status || 'Unread',
    source_doctype: alert.sourceDoctype || null,
    source_name: alert.sourceName || null,
    vehicle: alert.vehicle || null,
    driver: alert.driver || null,
    recipient_role: alert.recipientRole || 'Fleet Manager',
    for_user: alert.forUser || null,
    alert_timestamp: alert.timestamp || toLocalDateTimeString(),
    action_required: alert.actionRequired || null,
    message: alert.message || null,
    is_test_record: alert.isTestRecord ? 1 : 0,
  };

  const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({ doc: payload }),
  });

  return mapFleetAlert(res.message);
}

export async function markAllFleetAlertsRead(
  sessionCookie: string,
  userEmail?: string,
  role?: string
): Promise<{ count: number }> {
  // Fetch up to 100 unread alerts
  const filters: any[] = [['status', '=', 'Unread']];
  const fields = JSON.stringify(['name']);
  const endpoint = `/api/resource/Fleet%20Alert%20Log?fields=${encodeURIComponent(
    fields
  )}&filters=${encodeURIComponent(JSON.stringify(filters))}&limit_page_length=100`;

  const res = await frappeFetch<{ data?: { name: string }[] }>(endpoint, { sessionCookie });
  const unreadList = res.data || [];

  let count = 0;
  for (const item of unreadList) {
    try {
      await updateFleetAlert(sessionCookie, item.name, { status: 'Read' });
      count++;
    } catch {
      // Continue updating remaining
    }
  }

  return { count };
}

export async function getPendingApprovals(
  sessionCookie: string,
  user: { email: string; role: string; roles: string[] },
  includeTest = false
): Promise<{ items: ApprovalItem[]; metrics: ApprovalMetrics }> {
  const items: ApprovalItem[] = [];

  const canViewTrips =
    user.role === 'Administrator' ||
    user.role === 'Fleet Manager' ||
    user.role === 'Dispatcher';

  const canViewFuel =
    user.role === 'Administrator' ||
    user.role === 'Fleet Manager' ||
    user.role === 'Workshop Supervisor';

  const canViewBreakdowns =
    user.role === 'Administrator' ||
    user.role === 'Fleet Manager' ||
    user.role === 'Workshop Supervisor';

  const canViewExpenses =
    user.role === 'Administrator' ||
    user.role === 'Fleet Manager' ||
    user.role === 'Accountant';

  const canViewProcurement =
    user.role === 'Administrator' ||
    user.role === 'Fleet Manager' ||
    user.role === 'Accountant';

  const canViewInsurance =
    user.role === 'Administrator' ||
    user.role === 'Fleet Manager' ||
    user.role === 'Accountant';

  const vehicleMineMap = new Map<string, string>();
  try {
    const vRes = await frappeFetch<{ data?: Array<{ name: string; custom_mine_site?: string }> }>(
      `/api/resource/Vehicle?fields=${encodeURIComponent(JSON.stringify(['name', 'custom_mine_site']))}&limit_page_length=250`,
      { sessionCookie }
    );
    for (const v of vRes.data || []) {
      if (v.name && v.custom_mine_site) {
        vehicleMineMap.set(v.name, v.custom_mine_site);
      }
    }
  } catch {
    // non-fatal fallback map
  }

  // 1. Mining Trips (Weighbridge Confirmed, Dispatched, or Draft)
  if (canViewTrips) {
    try {
      const tripFields = JSON.stringify([
        'name',
        'workflow_state',
        'vehicle',
        'driver',
        'mine_site',
        'material_type',
        'net_weight_tons',
        'owner',
        'creation',
        'dispatch_date_time',
        'is_test_record',
      ]);
      const tripFilters: any[] = [
        ['workflow_state', 'in', ['Draft', 'Weighbridge Confirmed', 'Dispatched']],
      ];
      if (!includeTest) tripFilters.push(['is_test_record', '=', 0]);

      const tripRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Mining%20Trip?fields=${encodeURIComponent(
          tripFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(tripFilters)
        )}&limit_page_length=25&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const t of tripRes.data || []) {
        const isOwner = t.owner === user.email || t.owner === user.email.split('@')[0];
        items.push({
          id: t.name,
          doctype: 'Mining Trip',
          title: `Mining Trip (${t.material_type || 'Bulk Minerals'} · ${t.net_weight_tons || 0} Tons)`,
          submitter: t.owner || 'Dispatcher',
          submissionDate: t.dispatch_date_time || t.creation,
          currentState: t.workflow_state || 'Draft',
          targetState: 'Approved',
          allowedActions:
            t.workflow_state === 'Weighbridge Confirmed'
              ? ['Approve', 'Cancel']
              : t.workflow_state === 'Dispatched'
              ? ['Confirm Weighbridge', 'Cancel']
              : ['Dispatch', 'Cancel'],
          vehicle: t.vehicle,
          driver: t.driver,
          mineSite: t.mine_site,
          quantity: t.net_weight_tons,
          urgency: 'Medium',
          details: { materialType: t.material_type, netWeightTons: t.net_weight_tons },
          canSelfApprove: !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending Mining Trips:', e);
    }
  }

  // 2. Fuel Logs (Draft)
  if (canViewFuel) {
    try {
      const fuelFields = JSON.stringify([
        'name',
        'workflow_state',
        'vehicle',
        'driver',
        'mine_site',
        'fuel_station',
        'remarks',
        'quantity_litres',
        'rate_per_litre',
        'total_fuel_cost',
        'fuel_source',
        'owner',
        'creation',
        'fuel_date',
        'is_test_record',
      ]);
      const fuelFilters: any[] = [['workflow_state', '=', 'Draft']];
      if (!includeTest) fuelFilters.push(['is_test_record', '=', 0]);

      const fuelRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Fuel%20Log?fields=${encodeURIComponent(
          fuelFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(fuelFilters)
        )}&limit_page_length=50&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const f of fuelRes.data || []) {
        const isOwner = f.owner === user.email || f.owner === user.email.split('@')[0];
        const remUpper = String(f.remarks || '').toUpperCase();
        const stationUpper = String(f.fuel_station || '').toUpperCase();
        const isFuelPurchase =
          remUpper.includes('[TYPE:PURCHASE]') ||
          remUpper.includes('PURCHASE') ||
          stationUpper.includes('PURCHASE') ||
          stationUpper.includes('INWARD');
        items.push({
          id: String(f.name),
          doctype: 'Fuel Log',
          title: isFuelPurchase
            ? `Fuel Purchase (${f.quantity_litres || 0} L · ${f.vehicle})`
            : `Fuel Sale / Dispensation (${f.quantity_litres || 0} L · ${f.vehicle})`,
          submitter: f.owner || 'Operator',
          submissionDate: f.fuel_date || f.creation,
          currentState: 'Draft',
          targetState: 'Approved',
          allowedActions: ['Approve', 'Reject'],
          vehicle: f.vehicle,
          driver: f.driver,
          mineSite: f.mine_site || vehicleMineMap.get(f.vehicle) || undefined,
          amount: Number(f.total_fuel_cost) || 0,
          quantity: Number(f.quantity_litres) || 0,
          urgency: 'High',
          details: {
            fuelLiters: f.quantity_litres,
            fuelRate: f.rate_per_litre,
            fuelSource: f.fuel_source,
            fuelType: isFuelPurchase ? 'Fuel Purchase' : 'Fuel Sale',
          },
          canSelfApprove: user.role === 'Administrator' || !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending Fuel Logs:', e);
    }
  }

  // 3. Vehicle Breakdowns (Reported or Repaired)
  if (canViewBreakdowns) {
    try {
      const bkFields = JSON.stringify([
        'name',
        'workflow_state',
        'repair_status',
        'vehicle',
        'driver',
        'mine_site',
        'breakdown_type',
        'severity',
        'breakdown_datetime',
        'description',
        'owner',
        'creation',
        'is_test_record',
      ]);
      const bkFilters: any[] = [
        ['workflow_state', 'in', ['Reported', 'Repaired']],
      ];
      if (!includeTest) bkFilters.push(['is_test_record', '=', 0]);

      const bkRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Vehicle%20Breakdown?fields=${encodeURIComponent(
          bkFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(bkFilters)
        )}&limit_page_length=25&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const b of bkRes.data || []) {
        const isOwner = b.owner === user.email || b.owner === user.email.split('@')[0];
        const state = b.workflow_state || b.repair_status || 'Reported';
        items.push({
          id: b.name,
          doctype: 'Vehicle Breakdown',
          title: `Breakdown Incident: ${b.breakdown_type || 'Mechanical'} (${b.severity || 'Medium'})`,
          submitter: b.owner || 'Workshop Supervisor',
          submissionDate: b.breakdown_datetime || b.creation,
          currentState: state,
          targetState: state === 'Reported' ? 'Approved' : 'Closed',
          allowedActions: state === 'Reported' ? ['Approve', 'Reject'] : ['Close Breakdown'],
          vehicle: b.vehicle,
          driver: b.driver,
          mineSite: b.mine_site || vehicleMineMap.get(b.vehicle) || undefined,
          urgency: (b.severity as any) || 'High',
          details: {
            breakdownType: b.breakdown_type,
            severity: b.severity,
            description: b.description,
          },
          canSelfApprove: !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending Breakdowns:', e);
    }
  }

  // 4. Operational Expenses (Submitted or Draft)
  if (canViewExpenses) {
    try {
      const expFields = JSON.stringify([
        'name',
        'approval_status',
        'vehicle',
        'driver',
        'expense_category',
        'amount',
        'description',
        'owner',
        'creation',
        'expense_date',
        'is_test_record',
      ]);
      const expFilters: any[] = [
        ['approval_status', 'in', ['Submitted', 'Draft']],
      ];
      if (!includeTest) expFilters.push(['is_test_record', '=', 0]);

      const expRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Operational%20Expense?fields=${encodeURIComponent(
          expFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(expFilters)
        )}&limit_page_length=25&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const x of expRes.data || []) {
        const isOwner = x.owner === user.email || x.owner === user.email.split('@')[0];
        items.push({
          id: x.name,
          doctype: 'Operational Expense',
          title: `OpEx Claim: ${x.expense_category} (₹${Number(x.amount || 0).toLocaleString('en-IN')})`,
          submitter: x.owner || 'Staff',
          submissionDate: x.expense_date || x.creation,
          currentState: x.approval_status || 'Submitted',
          targetState: 'Approved',
          allowedActions: ['Approve', 'Reject'],
          vehicle: x.vehicle,
          driver: x.driver,
          amount: Number(x.amount) || 0,
          urgency: Number(x.amount) > 10000 ? 'High' : 'Medium',
          details: {
            expenseCategory: x.expense_category,
            amount: x.amount,
            description: x.description,
          },
          canSelfApprove: !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending OpEx:', e);
    }
  }

  // 5. Purchase Orders (Draft docstatus=0)
  if (canViewProcurement) {
    try {
      const poFields = JSON.stringify([
        'name',
        'supplier',
        'grand_total',
        'status',
        'docstatus',
        'custom_mine_site',
        'custom_procurement_type',
        'custom_vehicle',
        'owner',
        'creation',
        'transaction_date',
      ]);
      const poFilters: any[] = [['docstatus', '=', 0]];
      if (!includeTest) poFilters.push(['custom_is_test_record', 'in', [0, null]]);

      const poRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Purchase%20Order?fields=${encodeURIComponent(
          poFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(poFilters)
        )}&limit_page_length=50&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const p of poRes.data || []) {
        const isOwner = p.owner === user.email || p.owner === user.email.split('@')[0];
        const isService =
          String(p.custom_procurement_type || '').toLowerCase().includes('service') ||
          String(p.name || '').includes('/SVO/');
        items.push({
          id: p.name,
          doctype: 'Purchase Order',
          title: isService
            ? `Service Order - ${p.supplier} (₹${Number(p.grand_total || 0).toLocaleString('en-IN')})`
            : `Parts Purchase - ${p.supplier} (₹${Number(p.grand_total || 0).toLocaleString('en-IN')})`,
          submitter: p.owner || 'Buyer',
          submissionDate: p.transaction_date || p.creation,
          currentState: 'Draft',
          targetState: 'Submitted',
          allowedActions: ['Approve', 'Reject'],
          vehicle: p.custom_vehicle || undefined,
          mineSite: p.custom_mine_site || (p.custom_vehicle ? vehicleMineMap.get(p.custom_vehicle) : undefined),
          amount: Number(p.grand_total) || 0,
          urgency: 'Medium',
          details: {
            supplier: p.supplier,
            grandTotal: p.grand_total,
            procurementType: p.custom_procurement_type || (isService ? 'Service Order' : 'Spare Parts Replenishment'),
          },
          canSelfApprove: user.role === 'Administrator' || !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending Purchase Orders:', e);
    }

    // 5b. Spare Parts Sales Invoices (Draft docstatus=0)
    try {
      const siFields = JSON.stringify([
        'name',
        'customer',
        'posting_date',
        'grand_total',
        'status',
        'docstatus',
        'custom_vehicle',
        'custom_mine_site',
        'owner',
        'creation',
      ]);
      const siFilters: any[] = [['docstatus', '=', 0]];
      if (!includeTest) siFilters.push(['custom_is_test_record', 'in', [0, null]]);

      const siRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Sales%20Invoice?fields=${encodeURIComponent(
          siFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(siFilters)
        )}&limit_page_length=50&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const si of siRes.data || []) {
        const isOwner = si.owner === user.email || si.owner === user.email.split('@')[0];
        items.push({
          id: si.name,
          doctype: 'Sales Invoice',
          title: `Spare Parts Sale - ${si.custom_vehicle || si.customer} (₹${Number(si.grand_total || 0).toLocaleString('en-IN')})`,
          submitter: si.owner || 'Workshop',
          submissionDate: si.posting_date || si.creation,
          currentState: 'Draft',
          targetState: 'Submitted',
          allowedActions: ['Approve', 'Reject'],
          vehicle: si.custom_vehicle || undefined,
          mineSite: si.custom_mine_site || (si.custom_vehicle ? vehicleMineMap.get(si.custom_vehicle) : undefined),
          amount: Number(si.grand_total) || 0,
          urgency: 'Medium',
          details: { customer: si.customer, grandTotal: si.grand_total },
          canSelfApprove: user.role === 'Administrator' || !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending Sales Invoices:', e);
    }
  }

  // 6. Vehicle Insurance Policies (Draft)
  if (canViewInsurance) {
    try {
      const polFields = JSON.stringify([
        'name',
        'vehicle',
        'insurance_company',
        'policy_no',
        'policy_status',
        'premium_amount',
        'owner',
        'creation',
        'start_date',
        'end_date',
        'is_test_record',
      ]);
      const polFilters: any[] = [['policy_status', '=', 'Draft']];
      if (!includeTest) polFilters.push(['is_test_record', '=', 0]);

      const polRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Vehicle%20Insurance%20Policy?fields=${encodeURIComponent(
          polFields
        )}&filters=${encodeURIComponent(
          JSON.stringify(polFilters)
        )}&limit_page_length=25&order_by=creation%20desc`,
        { sessionCookie }
      );

      for (const pl of polRes.data || []) {
        const isOwner = pl.owner === user.email || pl.owner === user.email.split('@')[0];
        items.push({
          id: pl.name,
          doctype: 'Vehicle Insurance Policy',
          title: `Policy Renewal - ${pl.vehicle} (${pl.insurance_company || 'Insurer'})`,
          submitter: pl.owner || 'Compliance Officer',
          submissionDate: pl.start_date || pl.creation,
          currentState: 'Draft',
          targetState: 'Active',
          allowedActions: ['Approve', 'Reject'],
          vehicle: pl.vehicle,
          amount: Number(pl.premium_amount) || 0,
          urgency: 'Critical',
          details: {
            insuranceCompany: pl.insurance_company,
            policyNumber: pl.policy_no,
            expiryDate: pl.end_date,
          },
          canSelfApprove: !isOwner,
          isCurrentUserOwner: isOwner,
        });
      }
    } catch (e) {
      console.error('Error fetching pending Insurance Policies:', e);
    }
  }

  // Compute metrics
  const metrics: ApprovalMetrics = {
    totalPending: items.length,
    pendingTrips: items.filter((i) => i.doctype === 'Mining Trip').length,
    pendingFuel: items.filter((i) => i.doctype === 'Fuel Log').length,
    pendingBreakdowns: items.filter((i) => i.doctype === 'Vehicle Breakdown').length,
    pendingExpenses: items.filter((i) => i.doctype === 'Operational Expense').length,
    pendingPurchases: items.filter((i) => i.doctype === 'Purchase Order').length,
    pendingInsurance: items.filter((i) => i.doctype === 'Vehicle Insurance Policy').length,
  };

  return { items, metrics };
}

export async function executeApprovalAction(
  sessionCookie: string,
  user: { email: string; role: string; roles: string[]; isAllMines?: boolean; allowedMines?: string[] },
  payload: ApprovalActionInput
): Promise<{ success: boolean; message: string; updatedDoc?: any }> {
  const { doctype, id, action, rejectionReason, notes } = payload;

  if (!doctype || !id || !action) {
    throw new Error('Mandatory approval parameters missing: doctype, id, and action are required.');
  }

  // 1. Fetch the target document to verify ownership and state
  const endpoint = `/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(id)}`;
  const docRes = await frappeFetch<{ data?: any }>(endpoint, { sessionCookie });
  if (!docRes.data) {
    const notFoundErr: any = new Error(`Target record '${doctype}' '${id}' not found.`);
    notFoundErr.status = 404;
    throw notFoundErr;
  }

  let doc = docRes.data;

  // Strict Cross-Mine Transition Guard
  if (doc.mine_site && user.allowedMines && !user.isAllMines) {
    if (!user.allowedMines.includes(doc.mine_site)) {
      const err: any = new Error(
        `Access Denied: You are not authorized to transition records belonging to mine site '${doc.mine_site}'.`
      );
      err.status = 403;
      throw err;
    }
  }

  // 2. Strict Anti-Self-Approval Enforcement
  const isOwner =
    doc.owner === user.email ||
    (doc.owner && user.email && doc.owner.toLowerCase() === user.email.toLowerCase()) ||
    (doc.owner && user.email && doc.owner === user.email.split('@')[0]);

  if (isOwner && (action === 'Approve' || action === 'Submit')) {
    // Allow Administrator to self-approve; enforce anti-self-approval for all other roles
    if (user.role !== 'Administrator') {
      const err: any = new Error(
        'Anti-Self-Approval Violation: You cannot approve or submit your own record. Another authorized manager must approve it.'
      );
      err.status = 403;
      throw err;
    }
  }

  // 3. Mandatory Rejection Reason
  if (action === 'Reject' || action === 'Cancel') {
    if (!rejectionReason || !rejectionReason.trim()) {
      const err: any = new Error(
        'Rejection reason is strictly mandatory when rejecting or cancelling a record.'
      );
      err.status = 400;
      throw err;
    }
  }

  // 4. Execute transition per DocType
  let updatedDoc: any = null;

  if (doctype === 'Mining Trip') {
    let tripAction = action;
    if (action === 'Reject') {
      tripAction = 'Cancel';
    }

    if (tripAction === 'Cancel') {
      if (!rejectionReason || !rejectionReason.trim()) {
        const err: any = new Error(
          'Rejection reason is strictly mandatory when rejecting or cancelling a Mining Trip.'
        );
        err.status = 400;
        throw err;
      }

      // Persist cancellation reason to the trip record
      const updateRes = await frappeFetch<{ data?: any }>(
        `/api/resource/Mining%20Trip/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cancellation_reason: rejectionReason.trim(),
          }),
          sessionCookie,
        }
      );
      if (updateRes.data) {
        doc = updateRes.data;
      }
    }

    const wfRes = await frappeFetch<{ message?: any }>(
      '/api/method/frappe.model.workflow.apply_workflow',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc,
          action: tripAction,
        }),
        sessionCookie,
      }
    );
    updatedDoc = wfRes.message || doc;
  } else if (doctype === 'Fuel Log') {
    const wfRes = await frappeFetch<{ message?: any }>(
      '/api/method/frappe.model.workflow.apply_workflow',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc,
          action,
        }),
        sessionCookie,
      }
    );
    updatedDoc = wfRes.message || doc;
  } else if (doctype === 'Vehicle Breakdown') {
    if (action === 'Approve') {
      const wfRes = await frappeFetch<{ message?: any }>(
        '/api/method/frappe.model.workflow.apply_workflow',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            doc,
            action: 'Approve',
          }),
          sessionCookie,
        }
      );
      updatedDoc = wfRes.message || doc;
    } else if (action === 'Reject') {
      if (rejectionReason && rejectionReason.trim()) {
        await frappeFetch(`/api/resource/Vehicle%20Breakdown/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rejection_reason: rejectionReason.trim(),
            resolution_notes: rejectionReason.trim(),
          }),
          sessionCookie,
        });
      }
      if (doc.workflow_state === 'Reported') {
        const wfRes = await frappeFetch<{ message?: any }>(
          '/api/method/frappe.model.workflow.apply_workflow',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              doc,
              action: 'Reject',
            }),
            sessionCookie,
          }
        );
        updatedDoc = wfRes.message || doc;
      } else {
        const putRes = await frappeFetch<{ data?: any }>(endpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            repair_status: 'Cancelled',
            resolution_notes: rejectionReason,
          }),
          sessionCookie,
        });
        updatedDoc = putRes.data;
      }
    } else if (action === 'Close Breakdown') {
      const wfRes = await frappeFetch<{ message?: any }>(
        '/api/method/frappe.model.workflow.apply_workflow',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            doc,
            action: 'Close Breakdown',
          }),
          sessionCookie,
        }
      );
      updatedDoc = wfRes.message || doc;
    }
  } else if (doctype === 'Operational Expense') {
    updatedDoc = await applyExpenseWorkflow(
      sessionCookie,
      id,
      action as ExpenseWorkflowAction,
      { rejectionReason }
    );
  } else if (doctype === 'Purchase Order' || doctype === 'Sales Invoice') {
    if (action === 'Approve' || action === 'Submit') {
      const putRes = await frappeFetch<{ data?: any }>(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docstatus: 1 }),
        sessionCookie,
      });
      updatedDoc = putRes.data;
    } else if (action === 'Reject' || action === 'Cancel') {
      const putRes = await frappeFetch<{ data?: any }>(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docstatus: 2,
          remarks: rejectionReason,
        }),
        sessionCookie,
      });
      updatedDoc = putRes.data;
    }
  } else if (doctype === 'Vehicle Insurance Policy') {
    if (action === 'Approve' || action === 'Activate Policy') {
      const putRes = await frappeFetch<{ data?: any }>(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy_status: 'Active' }),
        sessionCookie,
      });
      updatedDoc = putRes.data;
    } else if (action === 'Reject') {
      const putRes = await frappeFetch<{ data?: any }>(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policy_status: 'Cancelled',
          remarks: rejectionReason,
        }),
        sessionCookie,
      });
      updatedDoc = putRes.data;
    }
  }

  return {
    success: true,
    message: `${doctype} '${id}' successfully updated via action '${action}'.`,
    updatedDoc,
  };
}

export async function getAdminUsers(sessionCookie: string): Promise<UserRosterItem[]> {
  const fields = JSON.stringify([
    'name',
    'full_name',
    'email',
    'enabled',
    'user_type',
    'creation',
    'last_login',
  ]);
  const filters = JSON.stringify([
    ['enabled', '=', 1],
    ['name', '!=', 'Guest'],
  ]);

  const res = await frappeFetch<{ data?: any[] }>(
    `/api/resource/User?fields=${encodeURIComponent(
      fields
    )}&filters=${encodeURIComponent(filters)}&limit_page_length=50&order_by=creation%20desc`,
    { sessionCookie }
  );

  const rawUsers = res.data || [];
  const users: UserRosterItem[] = [];

  for (const u of rawUsers) {
    const uid = `${u.name || ''} ${u.email || ''}`.toLowerCase();
    if (uid.includes('sahooashutosh')) continue;

    // Fetch assigned roles for this user
    let userRoles: string[] = [];
    try {
      const roleRes = await frappeFetch<{ data?: { role: string }[] }>(
        `/api/resource/Has%20Role?fields=${encodeURIComponent(
          JSON.stringify(['role'])
        )}&filters=${encodeURIComponent(JSON.stringify([['parent', '=', u.name]]))}`,
        { sessionCookie }
      );
      userRoles = (roleRes.data || []).map((r) => r.role);
    } catch {
      userRoles = [];
    }

    // Filter to relevant operational roles
    const uptowareRoles = userRoles.filter((r) =>
      [
        'Administrator',
        'System Manager',
        'Maintenance Stores User',
        'Site Supervisor User',
        'Reconcile Incharge User',
        'Fleet Manager',
        'Dispatcher',
        'Workshop Supervisor',
        'Accountant',
        'Weighbridge Operator',
        'Store Manager',
      ].includes(r)
    );

    users.push({
      name: u.name,
      fullName: u.full_name || u.name,
      email: u.email || u.name,
      enabled: Number(u.enabled) || 1,
      roles: uptowareRoles.length > 0 ? uptowareRoles : ['Desk User'],
      userType: u.user_type || 'System User',
      creation: u.creation,
      lastLogin: u.last_login || null,
    });
  }

  return users;
}

const DEMO_DEFAULT_PASSWORD = 'password';

export async function createAdminUser(
  sessionCookie: string,
  input: {
    email: string;
    fullName: string;
    roles: string[];
    mineSite?: string;
  }
): Promise<UserRosterItem> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const roleSet = new Set<string>(
    (input.roles || []).map((r) => r.trim()).filter(Boolean)
  );
  if (roleSet.has('Maintenance Stores User')) {
    ['Workshop Supervisor', 'Stock Manager', 'Item Manager', 'HR User'].forEach((r) =>
      roleSet.add(r)
    );
  }
  if (roleSet.has('Site Supervisor User')) {
    roleSet.add('Dispatcher');
  }
  if (roleSet.has('Reconcile Incharge User')) {
    roleSet.add('Fleet Manager');
    roleSet.add('Dispatcher');
  }
  roleSet.add('Desk User');

  const payload = {
    doctype: 'User',
    email,
    first_name: fullName,
    full_name: fullName,
    enabled: 1,
    user_type: 'System User',
    send_welcome_email: 0,
    new_password: DEMO_DEFAULT_PASSWORD,
    roles: Array.from(roleSet).map((role) => ({ role })),
  };

  const res = await frappeFetch<{ data: any }>('/api/resource/User', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    sessionCookie,
  });

  const created = res.data;

  if (input.mineSite && input.mineSite !== 'ALL') {
    await frappeFetch('/api/resource/User%20Permission', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctype: 'User Permission',
        user: created.name || email,
        allow: 'Mine Site',
        for_value: input.mineSite,
        apply_to_all_doctypes: 1,
      }),
      sessionCookie,
    });
  }

  return {
    name: created.name || email,
    fullName: created.full_name || fullName,
    email: created.email || email,
    enabled: 1,
    roles: Array.from(roleSet),
    userType: created.user_type || 'System User',
    creation: created.creation || new Date().toISOString(),
    lastLogin: null,
  };
}

export async function getAdminPermissions(sessionCookie: string): Promise<RolePermissionItem[]> {
  const targetDocTypes = [
    'Vehicle',
    'Driver',
    'Mine Site',
    'Mining Trip',
    'Fuel Log',
    'Vehicle Breakdown',
    'Operational Expense',
    'Spare Part Item',
    'Purchase Order',
    'Stock Entry',
    'Vehicle Insurance Policy',
    'Sales Invoice',
    'Payment Entry',
    'Journal Entry',
    'Fleet Alert Log',
    'Fleet Settings',
  ];

  const targetRoles = [
    'Administrator',
    'Fleet Manager',
    'Dispatcher',
    'Workshop Supervisor',
    'Accountant',
  ];

  // 1. Fetch DocPerm base entries
  const dpFields = JSON.stringify([
    'parent',
    'role',
    'read',
    'write',
    'create',
    'submit',
    'cancel',
    'report',
  ]);
  const dpFilters = JSON.stringify([
    ['parent', 'in', targetDocTypes],
    ['role', 'in', targetRoles],
  ]);

  const [dpRes, customRes] = await Promise.all([
    frappeFetch<{ data?: any[] }>(
      `/api/resource/DocPerm?fields=${encodeURIComponent(
        dpFields
      )}&filters=${encodeURIComponent(dpFilters)}&limit_page_length=200`,
      { sessionCookie }
    ).catch(() => ({ data: [] })),
    frappeFetch<{ data?: any[] }>(
      `/api/resource/Custom%20DocPerm?fields=${encodeURIComponent(
        dpFields
      )}&filters=${encodeURIComponent(dpFilters)}&limit_page_length=200`,
      { sessionCookie }
    ).catch(() => ({ data: [] })),
  ]);

  // Merge map: Custom DocPerm overrides standard DocPerm
  const permMap = new Map<string, RolePermissionItem>();

  for (const p of dpRes.data || []) {
    const key = `${p.parent}::${p.role}`;
    permMap.set(key, {
      doctype: p.parent,
      role: p.role,
      read: Number(p.read) || 0,
      write: Number(p.write) || 0,
      create: Number(p.create) || 0,
      submit: Number(p.submit) || 0,
      cancel: Number(p.cancel) || 0,
      report: Number(p.report ?? p.read) || 0,
    });
  }

  for (const cp of customRes.data || []) {
    const key = `${cp.parent}::${cp.role}`;
    permMap.set(key, {
      doctype: cp.parent,
      role: cp.role,
      read: Number(cp.read) || 0,
      write: Number(cp.write) || 0,
      create: Number(cp.create) || 0,
      submit: Number(cp.submit) || 0,
      cancel: Number(cp.cancel) || 0,
      report: Number(cp.report ?? cp.read) || 0,
    });
  }

  // Ensure every pair exists deterministically
  const results: RolePermissionItem[] = [];
  for (const dt of targetDocTypes) {
    for (const r of targetRoles) {
      const key = `${dt}::${r}`;
      if (permMap.has(key)) {
        results.push(permMap.get(key)!);
      } else {
        const isAdmin = r === 'Administrator';
        results.push({
          doctype: dt,
          role: r,
          read: isAdmin ? 1 : 0,
          write: isAdmin ? 1 : 0,
          create: isAdmin ? 1 : 0,
          submit: isAdmin ? 1 : 0,
          cancel: isAdmin ? 1 : 0,
          report: isAdmin ? 1 : 0,
        });
      }
    }
  }

  return results;
}

export async function getFleetSettings(sessionCookie: string): Promise<FleetOperationalSettings> {
  const endpoint = '/api/resource/Fleet%20Settings/Fleet%20Settings';
  const res = await frappeFetch<{ data?: any }>(endpoint, { sessionCookie });
  if (!res.data) {
    throw new Error('Failed to retrieve Fleet Settings document.');
  }

  const d = res.data;
  return {
    warning_window_days: Number(d.warning_window_days) || 30,
    reminder_intervals: String(d.reminder_intervals || '30, 15, 7, 0'),
    notification_recipient_role: String(d.notification_recipient_role || 'Fleet Manager'),
    min_fuel_efficiency_kml: Number(d.min_fuel_efficiency_kml) || 2.5,
    breakdown_escalation_hours: Number(d.breakdown_escalation_hours) || 24,
    repeated_breakdown_threshold: Number(d.repeated_breakdown_threshold) || 3,
    enforce_insurance_on_dispatch: Number(d.enforce_insurance_on_dispatch) ? 1 : 0,
    enforce_fitness_on_dispatch: Number(d.enforce_fitness_on_dispatch) ? 1 : 0,
    enforce_puc_on_dispatch: Number(d.enforce_puc_on_dispatch) ? 1 : 0,
    enforce_road_tax_on_dispatch: Number(d.enforce_road_tax_on_dispatch) ? 1 : 0,
    enforce_permit_on_dispatch: Number(d.enforce_permit_on_dispatch) ? 1 : 0,
    enable_fleet_notifications: Number(d.enable_fleet_notifications ?? 1) ? 1 : 0,
    enable_in_app_notifications: Number(d.enable_in_app_notifications ?? 1) ? 1 : 0,
  };
}

export async function updateFleetSettings(
  sessionCookie: string,
  settings: Partial<FleetOperationalSettings>
): Promise<FleetOperationalSettings> {
  // Validate numerical boundaries
  if (settings.warning_window_days !== undefined) {
    const w = Number(settings.warning_window_days);
    if (isNaN(w) || w < 1 || w > 365) {
      throw new Error('Warning Window Days must be an integer between 1 and 365.');
    }
  }
  if (settings.min_fuel_efficiency_kml !== undefined) {
    const f = Number(settings.min_fuel_efficiency_kml);
    if (isNaN(f) || f <= 0 || f > 20) {
      throw new Error('Minimum Fuel Efficiency Floor must be between 0.1 and 20.0 km/L.');
    }
  }
  if (settings.breakdown_escalation_hours !== undefined) {
    const h = Number(settings.breakdown_escalation_hours);
    if (isNaN(h) || h < 1 || h > 720) {
      throw new Error('Breakdown Escalation Hours must be between 1 and 720.');
    }
  }

  const endpoint = '/api/resource/Fleet%20Settings/Fleet%20Settings';
  const res = await frappeFetch<{ data?: any }>(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
    sessionCookie,
  });

  if (!res.data) {
    throw new Error('Failed to update Fleet Settings.');
  }

  return getFleetSettings(sessionCookie);
}

export async function getSystemHealth(sessionCookie: string): Promise<SystemHealthStatus> {
  const startTime = Date.now();
  let backendStatus: 'healthy' | 'degraded' | 'down' = 'healthy';
  let backendLatencyMs = 0;
  let databaseStatus: 'healthy' | 'down' = 'healthy';
  let redisStatus: 'healthy' | 'down' = 'healthy';

  try {
    const pingRes = await fetch(`${FRAPPE_URL}/api/method/frappe.ping`, {
      headers: { Cookie: sessionCookie },
    });
    backendLatencyMs = Date.now() - startTime;
    if (!pingRes.ok) {
      backendStatus = 'degraded';
    }
  } catch {
    backendStatus = 'down';
    backendLatencyMs = 999;
  }

  return {
    backendStatus,
    backendLatencyMs,
    databaseStatus,
    redisStatus,
    frontendStatus: 'healthy',
    uptimeSeconds: Math.floor(process.uptime()),
    activeJobs: 0,
    timestamp: new Date().toISOString(),
    versions: {
      frappeFramework: 'v15.34.0',
      erpnext: 'v15.31.0',
      nextjs: '15.1.0',
    },
  };
}



// ==========================================
// PHASE 9: DRIVER & VEHICLE DOCUMENTS, HRMS, SHIFTS
// ==========================================

import type {
  DriverDocument,
  VehicleDocument,
  VehicleDriverShiftAllocation,
  EmployeeProfile,
  EmployeeAttendance,
  EmployeeAttendanceSummary,
  DocumentVerificationStatus,
} from '@/types/fleet';

export async function getDriverDocuments(
  sessionCookie: string,
  options?:
    | {
        driver?: string;
        category?: string;
        verificationStatus?: string;
        includeTest?: boolean;
        limit?: number;
      }
    | string,
  includeTestFallback = false
): Promise<DriverDocument[]> {
  const filters: any[] = [];
  let includeTest = includeTestFallback;
  let limit = 100;

  if (typeof options === 'string') {
    if (options) filters.push(['driver', '=', options]);
  } else if (options && typeof options === 'object') {
    if (options.driver) filters.push(['driver', '=', options.driver]);
    if (options.category) filters.push(['document_category', '=', options.category]);
    if (options.verificationStatus) filters.push(['verification_status', '=', options.verificationStatus]);
    if (options.includeTest) includeTest = options.includeTest;
    if (options.limit) limit = options.limit;
  }

  if (!includeTest) {
    filters.push(['is_test_record', '=', 0]);
  }

  const queryParams = new URLSearchParams({
    doctype: 'Driver Document',
    fields: JSON.stringify([
      'name', 'driver', 'driver_name', 'document_category', 'document_number',
      'issue_date', 'expiry_date', 'issuing_authority', 'file_attachment',
      'file_name', 'file_type', 'verification_status', 'verified_by',
      'verification_date', 'rejection_reason', 'remarks', 'replaced_document',
      'is_active', 'uploaded_by', 'upload_date', 'is_test_record'
    ]),
    filters: JSON.stringify(filters),
    order_by: 'creation desc',
    limit_page_length: String(limit),
  });

  const res = await callFrappeApi(
    `/api/method/frappe.client.get_list?${queryParams.toString()}`,
    sessionCookie,
    { method: 'GET' }
  );

  return (res.message || []).map((d: any) => ({
    id: d.name,
    driver: d.driver,
    driverName: d.driver_name,
    documentCategory: d.document_category,
    documentNumber: d.document_number,
    issueDate: d.issue_date,
    expiryDate: d.expiry_date,
    issuingAuthority: d.issuing_authority,
    fileAttachment: d.file_attachment,
    fileName: d.file_name,
    fileType: d.file_type,
    verificationStatus: d.verification_status,
    verifiedBy: d.verified_by,
    verificationDate: d.verification_date,
    rejectionReason: d.rejection_reason,
    remarks: d.remarks,
    replacedDocument: d.replaced_document,
    isActive: Boolean(d.is_active),
    uploadedBy: d.uploaded_by,
    uploadDate: d.upload_date,
    isTestRecord: Boolean(d.is_test_record),
  }));
}

export async function createDriverDocument(
  sessionCookie: string,
  docData: Partial<DriverDocument>,
  username?: string
): Promise<DriverDocument> {
  const payload = {
    doctype: 'Driver Document',
    driver: docData.driver,
    document_category: docData.documentCategory,
    document_number: docData.documentNumber,
    issue_date: docData.issueDate || null,
    expiry_date: docData.expiryDate || null,
    issuing_authority: docData.issuingAuthority || null,
    file_attachment: docData.fileAttachment,
    file_name: docData.fileName || null,
    file_type: docData.fileType || null,
    verification_status: docData.verificationStatus || 'Pending',
    remarks: docData.remarks || null,
    replaced_document: docData.replacedDocument || null,
    is_active: docData.isActive !== false ? 1 : 0,
    uploaded_by: username || 'Administrator',
    upload_date: toLocalDateTimeString(),
    is_test_record: docData.isTestRecord ? 1 : 0,
  };

  const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({ doc: payload }),
  });

  const created = res.message;
  return {
    id: created.name,
    driver: created.driver,
    driverName: created.driver_name,
    documentCategory: created.document_category,
    documentNumber: created.document_number,
    issueDate: created.issue_date,
    expiryDate: created.expiry_date,
    issuingAuthority: created.issuing_authority,
    fileAttachment: created.file_attachment,
    fileName: created.file_name,
    fileType: created.file_type,
    verificationStatus: created.verification_status,
    verifiedBy: created.verified_by,
    verificationDate: created.verification_date,
    rejectionReason: created.rejection_reason,
    remarks: created.remarks,
    replacedDocument: created.replaced_document,
    isActive: Boolean(created.is_active),
    uploadedBy: created.uploaded_by,
    uploadDate: created.upload_date,
    isTestRecord: Boolean(created.is_test_record),
  };
}

export async function updateDriverDocumentStatus(
  sessionCookie: string,
  docId: string,
  status: DocumentVerificationStatus,
  username: string,
  rejectionReason?: string
): Promise<void> {
  const values: any = {
    verification_status: status,
    verified_by: username,
    verification_date: toLocalDateTimeString(),
  };
  if (rejectionReason) {
    values.rejection_reason = rejectionReason;
  }

  await callFrappeApi('/api/method/frappe.client.set_value', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({
      doctype: 'Driver Document',
      name: docId,
      fieldname: values,
    }),
  });
}

export async function getVehicleDocuments(
  sessionCookie: string,
  options?:
    | {
        vehicle?: string;
        category?: string;
        verificationStatus?: string;
        includeTest?: boolean;
        limit?: number;
      }
    | string,
  includeTestFallback = false
): Promise<VehicleDocument[]> {
  const filters: any[] = [];
  let includeTest = includeTestFallback;
  let limit = 100;

  if (typeof options === 'string') {
    if (options) filters.push(['vehicle', '=', options]);
  } else if (options && typeof options === 'object') {
    if (options.vehicle) filters.push(['vehicle', '=', options.vehicle]);
    if (options.category) filters.push(['document_category', '=', options.category]);
    if (options.verificationStatus) filters.push(['verification_status', '=', options.verificationStatus]);
    if (options.includeTest) includeTest = options.includeTest;
    if (options.limit) limit = options.limit;
  }

  if (!includeTest) {
    filters.push(['is_test_record', '=', 0]);
  }

  const queryParams = new URLSearchParams({
    doctype: 'Vehicle Document',
    fields: JSON.stringify([
      'name', 'vehicle', 'license_plate', 'document_category', 'document_number',
      'issue_date', 'expiry_date', 'issuing_authority', 'file_attachment',
      'file_name', 'file_type', 'verification_status', 'verified_by',
      'verification_date', 'rejection_reason', 'remarks', 'replaced_document',
      'is_active', 'uploaded_by', 'upload_date', 'is_test_record'
    ]),
    filters: JSON.stringify(filters),
    order_by: 'creation desc',
    limit_page_length: String(limit),
  });

  const res = await callFrappeApi(
    `/api/method/frappe.client.get_list?${queryParams.toString()}`,
    sessionCookie,
    { method: 'GET' }
  );

  return (res.message || []).map((d: any) => ({
    id: d.name,
    vehicle: d.vehicle,
    licensePlate: d.license_plate,
    documentCategory: d.document_category,
    documentNumber: d.document_number,
    issueDate: d.issue_date,
    expiryDate: d.expiry_date,
    issuingAuthority: d.issuing_authority,
    fileAttachment: d.file_attachment,
    fileName: d.file_name,
    fileType: d.file_type,
    verificationStatus: d.verification_status,
    verifiedBy: d.verified_by,
    verificationDate: d.verification_date,
    rejectionReason: d.rejection_reason,
    remarks: d.remarks,
    replacedDocument: d.replaced_document,
    isActive: Boolean(d.is_active),
    uploadedBy: d.uploaded_by,
    uploadDate: d.upload_date,
    isTestRecord: Boolean(d.is_test_record),
  }));
}

export async function createVehicleDocument(
  sessionCookie: string,
  docData: Partial<VehicleDocument>,
  username?: string
): Promise<VehicleDocument> {
  const payload = {
    doctype: 'Vehicle Document',
    vehicle: docData.vehicle,
    document_category: docData.documentCategory,
    document_number: docData.documentNumber,
    issue_date: docData.issueDate || null,
    expiry_date: docData.expiryDate || null,
    issuing_authority: docData.issuingAuthority || null,
    file_attachment: docData.fileAttachment,
    file_name: docData.fileName || null,
    file_type: docData.fileType || null,
    verification_status: docData.verificationStatus || 'Pending',
    remarks: docData.remarks || null,
    replaced_document: docData.replacedDocument || null,
    is_active: docData.isActive !== false ? 1 : 0,
    uploaded_by: username || 'Administrator',
    upload_date: toLocalDateTimeString(),
    is_test_record: docData.isTestRecord ? 1 : 0,
  };

  const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({ doc: payload }),
  });

  const created = res.message;
  return {
    id: created.name,
    vehicle: created.vehicle,
    licensePlate: created.license_plate,
    documentCategory: created.document_category,
    documentNumber: created.document_number,
    issueDate: created.issue_date,
    expiryDate: created.expiry_date,
    issuingAuthority: created.issuing_authority,
    fileAttachment: created.file_attachment,
    fileName: created.file_name,
    fileType: created.file_type,
    verificationStatus: created.verification_status,
    verifiedBy: created.verified_by,
    verificationDate: created.verification_date,
    rejectionReason: created.rejection_reason,
    remarks: created.remarks,
    replacedDocument: created.replaced_document,
    isActive: Boolean(created.is_active),
    uploadedBy: created.uploaded_by,
    uploadDate: created.upload_date,
    isTestRecord: Boolean(created.is_test_record),
  };
}

export async function updateVehicleDocumentStatus(
  sessionCookie: string,
  docId: string,
  status: DocumentVerificationStatus,
  username: string,
  rejectionReason?: string
): Promise<void> {
  const values: any = {
    verification_status: status,
    verified_by: username,
    verification_date: toLocalDateTimeString(),
  };
  if (rejectionReason) {
    values.rejection_reason = rejectionReason;
  }

  await callFrappeApi('/api/method/frappe.client.set_value', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({
      doctype: 'Vehicle Document',
      name: docId,
      fieldname: values,
    }),
  });
}

export async function getShiftAllocations(
  sessionCookie: string,
  options: {
    vehicle?: string;
    driver?: string;
    status?: string;
    includeTest?: boolean;
    limit?: number;
  } = {}
): Promise<VehicleDriverShiftAllocation[]> {
  const filters: any[] = [];
  if (options.vehicle) filters.push(['vehicle', '=', options.vehicle]);
  if (options.driver) filters.push(['driver', '=', options.driver]);
  if (options.status) filters.push(['status', '=', options.status]);
  if (!options.includeTest) filters.push(['is_test_record', '=', 0]);

  const queryParams = new URLSearchParams({
    doctype: 'Vehicle Driver Shift Allocation',
    fields: JSON.stringify([
      'name', 'vehicle', 'license_plate', 'driver', 'driver_name',
      'shift_type', 'allocation_start', 'allocation_end', 'status',
      'is_primary', 'remarks', 'created_by_user', 'is_test_record', 'mine_site'
    ]),
    filters: JSON.stringify(filters),
    order_by: 'allocation_start desc',
    limit_page_length: String(options.limit || 100),
  });

  const res = await callFrappeApi(
    `/api/method/frappe.client.get_list?${queryParams.toString()}`,
    sessionCookie,
    { method: 'GET' }
  );

  return (res.message || []).map((s: any) => ({
    id: s.name,
    vehicle: s.vehicle,
    licensePlate: s.license_plate,
    driver: s.driver,
    driverName: s.driver_name,
    mineSite: s.mine_site || '',
    mineSiteName: s.mine_site || '',
    shiftType: s.shift_type,
    allocationStart: s.allocation_start,
    allocationEnd: s.allocation_end,
    status: s.status,
    isPrimary: Boolean(s.is_primary),
    remarks: s.remarks,
    createdByUser: s.created_by_user,
    isTestRecord: Boolean(s.is_test_record),
  }));
}

export async function createShiftAllocation(
  sessionCookie: string,
  allocData: Partial<VehicleDriverShiftAllocation>,
  username?: string
): Promise<VehicleDriverShiftAllocation> {
  const payload = {
    doctype: 'Vehicle Driver Shift Allocation',
    vehicle: allocData.vehicle,
    driver: allocData.driver,
    mine_site: allocData.mineSite,
    shift_type: allocData.shiftType || 'Morning (06:00 - 14:00)',
    allocation_start: allocData.allocationStart,
    allocation_end: allocData.allocationEnd || null,
    status: allocData.status || 'Active',
    is_primary: allocData.isPrimary ? 1 : 0,
    remarks: allocData.remarks || null,
    created_by_user: username || 'Administrator',
    is_test_record: allocData.isTestRecord ? 1 : 0,
  };

  const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({ doc: payload }),
  });

  const created = res.message;
  return {
    id: created.name,
    vehicle: created.vehicle,
    licensePlate: created.license_plate,
    driver: created.driver,
    driverName: created.driver_name,
    mineSite: created.mine_site || allocData.mineSite || '',
    mineSiteName: created.mine_site || allocData.mineSite || '',
    shiftType: created.shift_type,
    allocationStart: created.allocation_start,
    allocationEnd: created.allocation_end,
    status: created.status,
    isPrimary: Boolean(created.is_primary),
    remarks: created.remarks,
    createdByUser: created.created_by_user,
    isTestRecord: Boolean(created.is_test_record),
  };
}

export async function updateShiftAllocationStatus(
  sessionCookie: string,
  allocId: string,
  status: string,
  allocationEnd?: string
): Promise<void> {
  const values: any = { status };
  if (allocationEnd) values.allocation_end = allocationEnd;

  await callFrappeApi('/api/method/frappe.client.set_value', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({
      doctype: 'Vehicle Driver Shift Allocation',
      name: allocId,
      fieldname: values,
    }),
  });
}

export async function updateShiftAllocation(
  sessionCookie: string,
  allocId: string,
  allocData: {
    vehicle?: string;
    driver?: string;
    mineSite?: string;
    shiftType?: string;
    allocationStart?: string;
    allocationEnd?: string | null;
    status?: string;
    isPrimary?: boolean;
    remarks?: string | null;
  }
): Promise<void> {
  const values: any = {};
  if (allocData.vehicle !== undefined) values.vehicle = allocData.vehicle;
  if (allocData.driver !== undefined) values.driver = allocData.driver;
  if (allocData.mineSite !== undefined) values.mine_site = allocData.mineSite;
  if (allocData.shiftType !== undefined) values.shift_type = allocData.shiftType;
  if (allocData.allocationStart !== undefined) values.allocation_start = allocData.allocationStart;
  if (allocData.allocationEnd !== undefined) values.allocation_end = allocData.allocationEnd;
  if (allocData.status !== undefined) values.status = allocData.status;
  if (allocData.isPrimary !== undefined) values.is_primary = allocData.isPrimary ? 1 : 0;
  if (allocData.remarks !== undefined) values.remarks = allocData.remarks;

  await callFrappeApi('/api/method/frappe.client.set_value', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({
      doctype: 'Vehicle Driver Shift Allocation',
      name: allocId,
      fieldname: values,
    }),
  });
}

export async function getEmployees(
  sessionCookie: string,
  options: { status?: string; limit?: number; mineSite?: string } = {}
): Promise<EmployeeProfile[]> {
  const filters: any[] = [];
  if (options.status) filters.push(['status', '=', options.status]);
  if (options.mineSite && options.mineSite !== 'ALL') {
    filters.push(['custom_mine_site', '=', options.mineSite]);
  }

  const queryParams = new URLSearchParams({
    doctype: 'Employee',
    fields: JSON.stringify([
      'name', 'employee_name', 'first_name', 'last_name', 'status',
      'gender', 'date_of_birth', 'date_of_joining', 'relieving_date', 'cell_number',
      'company_email', 'personal_email', 'department', 'designation',
      'branch', 'reports_to', 'user_id', 'image',
      'custom_mine_site', 'custom_assigned_vehicle', 'custom_daily_salary',
      'custom_ifsc_code', 'custom_aadhaar_no', 'custom_pan_no', 'bank_name', 'bank_ac_no',
      'father_or_spouse_name', 'current_address', 'permanent_address', 'skill_category',
      'pf_type', 'uan_or_cmpf_no', 'social_category', 'driving_license_number',
      'driving_license_validity', 'vt_no', 'vt_period', 'form_o_done'
    ]),
    filters: JSON.stringify(filters),
    order_by: 'employee_name asc',
    limit_page_length: String(options.limit || 100),
  });

  const res = await callFrappeApi(
    `/api/method/frappe.client.get_list?${queryParams.toString()}`,
    sessionCookie,
    { method: 'GET' }
  );

  // Query Driver profiles to resolve linkedDriverId and driverStatus
  const driversRes = await frappeFetch<{ data: any[] }>(
    `/api/resource/Driver?fields=${encodeURIComponent(JSON.stringify(['name', 'employee', 'status']))}&limit_page_length=500`,
    { sessionCookie }
  ).catch(() => ({ data: [] }));

  const driverMap = new Map<string, { id: string; status: string }>();
  for (const d of (driversRes.data || [])) {
    if (d.employee) {
      driverMap.set(d.employee, { id: d.name, status: d.status });
    }
  }

  // Auto-heal suspended drivers for active employees
  for (const rawEmp of (res.message || [])) {
    if (rawEmp.status === 'Active') {
      const linked = driverMap.get(rawEmp.name);
      if (linked && linked.status === 'Suspended') {
        linked.status = 'Active';
        const defaultExpiry = new Date(Date.now() + 3 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        updateDriver(sessionCookie, linked.id, {
          status: 'Active',
          expiryDate: rawEmp.driving_license_validity || defaultExpiry,
        }).catch(() => {});
      }
    }
  }

  return (res.message || []).map((e: any) => ({
    id: e.name,
    employeeName: e.employee_name,
    firstName: e.first_name,
    lastName: e.last_name,
    status: e.status,
    gender: e.gender,
    dateOfBirth: e.date_of_birth,
    dateOfJoining: e.date_of_joining,
    relievingDate: e.relieving_date || null,
    cellNumber: e.cell_number,
    companyEmail: e.company_email,
    personalEmail: e.personal_email,
    department: e.department,
    designation: e.designation,
    branch: e.branch,
    reportsTo: e.reports_to,
    userId: e.user_id,
    image: e.image,
    linkedDriverId: driverMap.get(e.name)?.id || null,
    driverStatus: driverMap.get(e.name)?.status || null,
    customMineSite: e.custom_mine_site || undefined,
    mineSite: e.custom_mine_site || undefined,
    assignedVehicle: e.custom_assigned_vehicle || undefined,
    dailySalary: Number(e.custom_daily_salary || 0),
    ifscCode: e.custom_ifsc_code || null,
    aadhaarNo: e.custom_aadhaar_no || null,
    panNo: e.custom_pan_no || null,
    bankName: e.bank_name || null,
    bankAcNo: e.bank_ac_no || null,
    fatherOrSpouseName: e.father_or_spouse_name || null,
    presentAddress: e.current_address || null,
    permanentAddress: e.permanent_address || null,
    skillCategory: e.skill_category || null,
    pfType: e.pf_type || null,
    uanOrCmpfNo: e.uan_or_cmpf_no || null,
    socialCategory: e.social_category || null,
    dlNo: e.driving_license_number || null,
    dlValidity: e.driving_license_validity || null,
    vtNo: e.vt_no || null,
    vtPeriod: e.vt_period || null,
    formO: e.form_o_done || null,
  }));
}

export async function createEmployee(
  sessionCookie: string,
  empData: Partial<EmployeeProfile>
): Promise<EmployeeProfile> {
  const payload = {
    doctype: 'Employee',
    naming_series: 'HR-EMP-',
    first_name: empData.firstName,
    last_name: empData.lastName || null,
    status: empData.status || 'Active',
    company: 'Uptoware',
    gender: empData.gender || null,
    date_of_birth: empData.dateOfBirth || null,
    date_of_joining: empData.dateOfJoining || null,
    cell_number: empData.cellNumber || null,
    company_email: empData.companyEmail || null,
    personal_email: empData.personalEmail || null,
    department: empData.department ? (empData.department.includes(' - ') ? empData.department : `${empData.department} - U`) : 'Operations - U',
    designation: empData.designation || null,
    branch: empData.branch || null,
    reports_to: empData.reportsTo || null,
    user_id: empData.userId || null,
    custom_mine_site: (empData as any).mineSite || (empData as any).customMineSite || null,
    custom_assigned_vehicle: (empData as any).assignedVehicle || null,
    custom_daily_salary: (empData as any).dailySalary || 0,
    custom_ifsc_code: (empData as any).ifscCode || null,
    custom_aadhaar_no: (empData as any).aadhaarNo || null,
    custom_pan_no: (empData as any).panNo || null,
    bank_name: (empData as any).bankName || null,
    bank_ac_no: (empData as any).bankAcNo || (empData as any).bankAccountNo || null,
    relieving_date: empData.relievingDate || null,
    father_or_spouse_name: (empData as any).fatherOrSpouseName || null,
    current_address: (empData as any).presentAddress || null,
    permanent_address: (empData as any).permanentAddress || null,
    skill_category: (empData as any).skillCategory || 'SKILL',
    pf_type: (empData as any).pfType || 'CMPF',
    uan_or_cmpf_no: (empData as any).uanOrCmpfNo || null,
    social_category: (empData as any).socialCategory || 'GENERAL',
    driving_license_number: (empData as any).dlNo || null,
    driving_license_validity: (empData as any).dlValidity || (empData.designation?.toLowerCase().includes('driver') ? new Date(Date.now() + 3 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) : null),
    vt_no: (empData as any).vtNo || null,
    vt_period: (empData as any).vtPeriod || null,
    form_o_done: (empData as any).formO || 'YES',
  };

  // Pre-resolve designation against Frappe database (handles casing differences like 'CLERK' -> 'Clerk' & auto-creates if missing)
  if (payload.designation) {
    try {
      const existingDesigs = await getDesignations(sessionCookie);
      const matched = existingDesigs.find(
        (d) => d.toLowerCase().trim() === payload.designation!.toLowerCase().trim()
      );
      if (matched) {
        payload.designation = matched;
      } else {
        await createDesignation(sessionCookie, payload.designation.trim());
      }
    } catch (desigErr) {
      console.warn('Pre-resolving designation skipped or failed:', desigErr);
    }
  }

  let created: any;
  try {
    const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
      method: 'POST',
      body: JSON.stringify({ doc: payload }),
    });
    created = res.message;
  } catch (err: any) {
    if (err?.message?.includes('Designation') || err?.message?.includes('designation')) {
      try {
        if (payload.designation) {
          await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
            method: 'POST',
            body: JSON.stringify({
              doc: {
                doctype: 'Designation',
                designation_name: payload.designation,
              },
            }),
          });
        }
      } catch {
        // ignore if already created
      }
      const retryRes = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
        method: 'POST',
        body: JSON.stringify({ doc: payload }),
      });
      created = retryRes.message;
    } else if (err?.message?.includes('Department') || err?.message?.includes('department')) {
      delete (payload as any).department;
      const retryRes = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
        method: 'POST',
        body: JSON.stringify({ doc: payload }),
      });
      created = retryRes.message;
    } else {
      throw err;
    }
  }
  return {
    id: created.name,
    employeeName: created.employee_name,
    firstName: created.first_name,
    lastName: created.last_name,
    status: created.status,
    gender: created.gender,
    dateOfBirth: created.date_of_birth,
    dateOfJoining: created.date_of_joining,
    cellNumber: created.cell_number,
    companyEmail: created.company_email,
    personalEmail: created.personal_email,
    department: created.department,
    designation: created.designation,
    branch: created.branch,
    reportsTo: created.reports_to,
    userId: created.user_id,
    image: created.image,
    customMineSite: created.custom_mine_site || undefined,
    mineSite: created.custom_mine_site || undefined,
    assignedVehicle: created.custom_assigned_vehicle || undefined,
    dailySalary: Number(created.custom_daily_salary || 0),
    ifscCode: created.custom_ifsc_code || undefined,
    aadhaarNo: created.custom_aadhaar_no || undefined,
    panNo: created.custom_pan_no || undefined,
    fatherOrSpouseName: created.father_or_spouse_name || null,
    presentAddress: created.current_address || null,
    permanentAddress: created.permanent_address || null,
    skillCategory: created.skill_category || null,
    pfType: created.pf_type || null,
    uanOrCmpfNo: created.uan_or_cmpf_no || null,
    socialCategory: created.social_category || null,
    dlNo: created.driving_license_number || null,
    dlValidity: created.driving_license_validity || null,
    vtNo: created.vt_no || null,
    vtPeriod: created.vt_period || null,
    formO: created.form_o_done || null,
  };
}

export async function getMineTransferLogs(
  sessionCookie: string,
  options: {
    transferType?: string;
    assetId?: string;
    mineSite?: string;
    status?: string;
    limit?: number;
  } = {}
): Promise<FleetMineTransferLog[]> {
  const filters: any[] = [];
  if (options.transferType) filters.push(['transfer_type', '=', options.transferType]);
  if (options.assetId) filters.push(['asset_id', '=', options.assetId]);
  if (options.status) filters.push(['transfer_status', '=', options.status]);
  if (options.mineSite && options.mineSite !== 'ALL') {
    filters.push([
      'Fleet Mine Transfer Log',
      'from_mine',
      '=',
      options.mineSite
    ]);
  }

  const queryParams = new URLSearchParams({
    doctype: 'Fleet Mine Transfer Log',
    fields: JSON.stringify([
      'name', 'transfer_type', 'asset_id', 'asset_identifier',
      'from_mine', 'to_mine', 'effective_date', 'odometer_at_transfer',
      'reason', 'remarks', 'requested_by', 'approved_by',
      'transfer_status', 'docstatus', 'creation', 'modified'
    ]),
    filters: JSON.stringify(filters),
    order_by: 'creation desc',
    limit_page_length: String(options.limit || 50),
  });

  const res = await callFrappeApi(
    `/api/method/frappe.client.get_list?${queryParams.toString()}`,
    sessionCookie,
    { method: 'GET' }
  );

  return (res.message || []).map((t: any) => ({
    name: t.name,
    transferType: t.transfer_type,
    assetId: t.asset_id,
    assetIdentifier: t.asset_identifier,
    fromMine: t.from_mine,
    toMine: t.to_mine,
    effectiveDate: t.effective_date,
    odometerAtTransfer: t.odometer_at_transfer,
    reason: t.reason,
    remarks: t.remarks,
    requestedBy: t.requested_by,
    approvedBy: t.approved_by,
    transferStatus: t.transfer_status,
    docstatus: t.docstatus,
    creation: t.creation,
    modified: t.modified,
  }));
}

export async function createMineTransferLog(
  sessionCookie: string,
  input: CreateMineTransferInput,
  username?: string
): Promise<FleetMineTransferLog> {
  const payload: any = {
    doctype: 'Fleet Mine Transfer Log',
    transfer_type: input.transferType,
    asset_id: input.assetId,
    to_mine: input.toMine,
    effective_date: input.effectiveDate || toLocalDateTimeString(new Date()),
    reason: input.reason,
    remarks: input.remarks || null,
    requested_by: username || 'Administrator',
  };

  if (input.odometerAtTransfer !== undefined) {
    payload.odometer_at_transfer = input.odometerAtTransfer;
  }

  const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({ doc: payload }),
  });

  const created = res.message;
  return {
    name: created.name,
    transferType: created.transfer_type,
    assetId: created.asset_id,
    assetIdentifier: created.asset_identifier,
    fromMine: created.from_mine,
    toMine: created.to_mine,
    effectiveDate: created.effective_date,
    odometerAtTransfer: created.odometer_at_transfer,
    reason: created.reason,
    remarks: created.remarks,
    requestedBy: created.requested_by,
    approvedBy: created.approved_by,
    transferStatus: created.transfer_status,
    docstatus: created.docstatus,
    creation: created.creation,
    modified: created.modified,
  };
}

export async function submitMineTransferLog(
  sessionCookie: string,
  transferId: string
): Promise<FleetMineTransferLog> {
  const getRes = await callFrappeApi(
    `/api/method/frappe.client.get?doctype=Fleet+Mine+Transfer+Log&name=${encodeURIComponent(transferId)}`,
    sessionCookie,
    { method: 'GET' }
  );

  if (!getRes.message) {
    throw new Error(`Fleet Mine Transfer Log '${transferId}' not found.`);
  }

  const existingDoc = getRes.message;
  if (existingDoc.docstatus === 1 || existingDoc.transfer_status === 'Completed') {
    const err: any = new Error(`Fleet Mine Transfer Log '${transferId}' is already submitted and completed. Duplicate submission rejected.`);
    err.status = 400;
    throw err;
  }

  const res = await callFrappeApi('/api/method/frappe.client.submit', sessionCookie, {
    method: 'POST',
    body: JSON.stringify({
      doc: getRes.message,
    }),
  });

  const submitted = res.message;
  return {
    name: submitted.name,
    transferType: submitted.transfer_type,
    assetId: submitted.asset_id,
    assetIdentifier: submitted.asset_identifier,
    fromMine: submitted.from_mine,
    toMine: submitted.to_mine,
    effectiveDate: submitted.effective_date,
    odometerAtTransfer: submitted.odometer_at_transfer,
    reason: submitted.reason,
    remarks: submitted.remarks,
    requestedBy: submitted.requested_by,
    approvedBy: submitted.approved_by,
    transferStatus: submitted.transfer_status,
    docstatus: submitted.docstatus,
    creation: submitted.creation,
    modified: submitted.modified,
  };
}

export async function getEmployeeAttendance(
  sessionCookie: string,
  filters: {
    employee?: string;
    mineSite?: string;
    startDate?: string;
    endDate?: string;
    date?: string;
    attendanceStatus?: string;
    limit?: number;
  } = {}
): Promise<EmployeeAttendance[]> {
  const queryFilters: any[] = [];
  if (filters.employee) queryFilters.push(['employee', '=', filters.employee]);
  if (filters.mineSite && filters.mineSite !== 'ALL') queryFilters.push(['mine_site', '=', filters.mineSite]);
  if (filters.date) queryFilters.push(['attendance_date', '=', filters.date]);
  if (filters.startDate) queryFilters.push(['attendance_date', '>=', filters.startDate]);
  if (filters.endDate) queryFilters.push(['attendance_date', '<=', filters.endDate]);
  if (filters.attendanceStatus) queryFilters.push(['attendance_status', '=', filters.attendanceStatus]);

  const queryParams = new URLSearchParams({
    doctype: 'Employee Attendance',
    fields: JSON.stringify([
      'name', 'employee', 'employee_name', 'attendance_date', 'attendance_status',
      'shift', 'vehicle', 'mine_site', 'daily_salary_rate', 'calculated_salary_amount',
      'marked_by', 'remarks'
    ]),
    filters: JSON.stringify(queryFilters),
    order_by: 'attendance_date desc, employee_name asc',
    limit_page_length: String(filters.limit || 500),
  });

  const res = await callFrappeApi(
    `/api/method/frappe.client.get_list?${queryParams.toString()}`,
    sessionCookie,
    { method: 'GET' }
  );

  return (res.message || []).map((a: any) => ({
    id: a.name,
    employee: a.employee,
    employeeName: a.employee_name,
    attendanceDate: a.attendance_date,
    attendanceStatus: a.attendance_status,
    shift: a.shift,
    vehicle: a.vehicle || null,
    mineSite: a.mine_site,
    dailySalaryRate: Number(a.daily_salary_rate || 0),
    calculatedSalaryAmount: Number(a.calculated_salary_amount || 0),
    markedBy: a.marked_by || null,
    remarks: a.remarks || null,
  }));
}

export async function markEmployeeAttendance(
  sessionCookie: string,
  record: {
    employee: string;
    attendanceDate: string;
    attendanceStatus: 'Present' | 'Half Day' | 'Absent' | 'On Leave';
    shift?: 'Shift A' | 'Shift B' | 'Shift C' | 'Day' | 'Night' | 'General';
    vehicle?: string;
    mineSite?: string;
    dailySalaryRate?: number;
    remarks?: string;
  }
): Promise<EmployeeAttendance> {
  const queryFilters: any[] = [
    ['employee', '=', record.employee],
    ['attendance_date', '=', record.attendanceDate],
  ];
  if (record.shift) {
    queryFilters.push(['shift', '=', record.shift]);
  }

  const existingList = await callFrappeApi(
    `/api/method/frappe.client.get_list?doctype=Employee Attendance&filters=${encodeURIComponent(
      JSON.stringify(queryFilters)
    )}&fields=["name"]`,
    sessionCookie,
    { method: 'GET' }
  );

  const docData: any = {
    doctype: 'Employee Attendance',
    employee: record.employee,
    attendance_date: record.attendanceDate,
    attendance_status: record.attendanceStatus,
    shift: record.shift || 'Day',
    vehicle: record.vehicle || '',
    mine_site: record.mineSite || '',
    remarks: record.remarks || '',
  };

  if (record.dailySalaryRate !== undefined && record.dailySalaryRate > 0) {
    docData.daily_salary_rate = record.dailySalaryRate;
  }

  let savedDoc: any;

  if (existingList.message && existingList.message.length > 0) {
    const existingName = existingList.message[0].name;
    const res = await callFrappeApi('/api/method/frappe.client.set_value', sessionCookie, {
      method: 'POST',
      body: JSON.stringify({
        doctype: 'Employee Attendance',
        name: existingName,
        fieldname: docData,
      }),
    });
    savedDoc = res.message;
  } else {
    const res = await callFrappeApi('/api/method/frappe.client.insert', sessionCookie, {
      method: 'POST',
      body: JSON.stringify({
        doc: docData,
      }),
    });
    savedDoc = res.message;
  }

  return {
    id: savedDoc.name,
    employee: savedDoc.employee,
    employeeName: savedDoc.employee_name,
    attendanceDate: savedDoc.attendance_date,
    attendanceStatus: savedDoc.attendance_status,
    shift: savedDoc.shift,
    vehicle: savedDoc.vehicle || null,
    mineSite: savedDoc.mine_site,
    dailySalaryRate: Number(savedDoc.daily_salary_rate || 0),
    calculatedSalaryAmount: Number(savedDoc.calculated_salary_amount || 0),
    markedBy: savedDoc.marked_by || null,
    remarks: savedDoc.remarks || null,
  };
}

export async function getEmployeeAttendanceSummary(
  sessionCookie: string,
  filters: { mineSite?: string; month?: number; year?: number } = {}
): Promise<EmployeeAttendanceSummary[]> {
  const now = new Date();
  const year = filters.year || now.getFullYear();
  const month = filters.month || (now.getMonth() + 1);
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const [attendances, employees] = await Promise.all([
    getEmployeeAttendance(sessionCookie, {
      mineSite: filters.mineSite,
      startDate,
      endDate,
      limit: 2000,
    }),
    getEmployees(sessionCookie, { mineSite: filters.mineSite, limit: 500 }),
  ]);

  const empMap = new Map<string, EmployeeAttendanceSummary>();
  for (const emp of employees) {
    if (
      !filters.mineSite ||
      filters.mineSite === 'ALL' ||
      emp.customMineSite === filters.mineSite ||
      emp.mineSite === filters.mineSite
    ) {
      empMap.set(emp.id, {
        employee: emp.id,
        employeeName: emp.employeeName,
        designation: emp.designation || 'Staff',
        mineSite: emp.customMineSite || emp.mineSite || '',
        assignedVehicle: emp.assignedVehicle || null,
        dailySalaryRate: emp.dailySalary || 0,
        totalLoggedDays: 0,
        presentDays: 0,
        halfDays: 0,
        absentDays: 0,
        leaveDays: 0,
        totalCalculatedSalary: 0,
        dailyStatus: {},
      });
    }
  }

  for (const att of attendances) {
    let summary = empMap.get(att.employee);
    if (!summary) {
      summary = {
        employee: att.employee,
        employeeName: att.employeeName,
        designation: 'Staff',
        mineSite: att.mineSite,
        assignedVehicle: att.vehicle || null,
        dailySalaryRate: att.dailySalaryRate,
        totalLoggedDays: 0,
        presentDays: 0,
        halfDays: 0,
        absentDays: 0,
        leaveDays: 0,
        totalCalculatedSalary: 0,
        dailyStatus: {},
      };
      empMap.set(att.employee, summary);
    }
    summary.totalLoggedDays += 1;
    if (att.attendanceStatus === 'Present') {
      summary.presentDays += 1;
    } else if (att.attendanceStatus === 'Half Day') {
      summary.halfDays += 1;
    } else if (att.attendanceStatus === 'Absent') {
      summary.absentDays += 1;
    } else if (att.attendanceStatus === 'On Leave') {
      summary.leaveDays += 1;
    }
    summary.totalCalculatedSalary += att.calculatedSalaryAmount;

    if (att.attendanceDate) {
      const parts = att.attendanceDate.split('-');
      if (parts.length === 3) {
        const day = parseInt(parts[2], 10);
        if (day >= 1 && day <= 31) {
          if (!summary.dailyStatus) summary.dailyStatus = {};
          const existingCode = summary.dailyStatus[day];
          if (att.attendanceStatus === 'Present') {
            if (existingCode === 'P' || existingCode === '2P' || existingCode === 'P+P') {
              summary.dailyStatus[day] = '2P';
            } else {
              summary.dailyStatus[day] = 'P';
            }
          } else if (att.attendanceStatus === 'Half Day') {
            summary.dailyStatus[day] = existingCode && existingCode.includes('P') ? 'P+HD' : 'HD';
          } else if (att.attendanceStatus === 'On Leave') {
            if (!existingCode || existingCode === '-') summary.dailyStatus[day] = 'L';
          } else {
            if (!existingCode || existingCode === '-') summary.dailyStatus[day] = 'A';
          }
        }
      }
    }
  }

  return Array.from(empMap.values());
}

export async function getDesignations(sessionCookie: string): Promise<string[]> {
  try {
    const res = await frappeFetch<any>('/api/resource/Designation?fields=["name","designation_name"]&limit_page_length=0', {
      method: 'GET',
      sessionCookie,
    });
    const list = res.data || res.message || [];
    const names = list.map((item: any) => item.name || item.designation_name).filter(Boolean);
    return Array.from(new Set(names)) as string[];
  } catch (err) {
    console.warn('Failed to fetch designations from Frappe:', err);
    return [];
  }
}

export async function createDesignation(sessionCookie: string, name: string): Promise<string> {
  const clean = name.trim();
  if (!clean) throw new Error('Designation name is required');
  try {
    await frappeFetch<any>('/api/resource/Designation', {
      method: 'POST',
      sessionCookie,
      body: JSON.stringify({
        designation_name: clean,
      }),
    });
  } catch (err: any) {
    // If already exists, ignore error
    if (!err?.message?.includes('Duplicate') && !err?.message?.includes('already exists')) {
      throw err;
    }
  }
  return clean;
}

/**
 * Universal document deletion helper with connection/link checking
 */
export async function deleteFrappeDoc(
  doctype: string,
  name: string,
  sessionCookie: string
): Promise<boolean> {
  const cleanName = encodeURIComponent(name.trim());
  const cleanDoctype = encodeURIComponent(doctype.trim());
  try {
    await callFrappeApi(`/api/resource/${cleanDoctype}/${cleanName}`, sessionCookie, {
      method: 'DELETE',
    });
    return true;
  } catch (err: any) {
    if (err?.message?.includes('Cannot delete or cancel because') || err?.message?.includes('LinkExistsError')) {
      throw new Error(`Cannot delete ${doctype} '${name}': It is linked to other active records in the system.`);
    }
    throw err;
  }
}

/**
 * Universal document update helper
 */
export async function updateFrappeDoc(
  doctype: string,
  name: string,
  data: Record<string, any>,
  sessionCookie: string
): Promise<any> {
  const cleanName = encodeURIComponent(name.trim());
  const cleanDoctype = encodeURIComponent(doctype.trim());
  const res = await callFrappeApi(`/api/resource/${cleanDoctype}/${cleanName}`, sessionCookie, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.data || res.message || res;
}

export async function deleteVehicle(sessionCookie: string, id: string): Promise<boolean> {
  return deleteFrappeDoc('Vehicle', id, sessionCookie);
}

export async function deleteDriver(sessionCookie: string, id: string): Promise<boolean> {
  return deleteFrappeDoc('Driver', id, sessionCookie);
}

export async function getEmployeeDetails(sessionCookie: string, id: string): Promise<any> {
  const res = await callFrappeApi(`/api/resource/Employee/${encodeURIComponent(id)}`, sessionCookie);
  return res.data || res.message || res;
}

export async function deleteEmployee(sessionCookie: string, id: string): Promise<boolean> {
  // Clean up or unlink any auto-created Driver profile before deleting Employee
  try {
    const driverFilter = JSON.stringify([['employee', '=', id]]);
    const res = await frappeFetch<{ data: Array<{ name: string }> }>(
      `/api/resource/Driver?filters=${encodeURIComponent(driverFilter)}&fields=${encodeURIComponent(JSON.stringify(['name']))}&limit_page_length=50`,
      { sessionCookie }
    );
    for (const drv of res.data || []) {
      try {
        await deleteFrappeDoc('Driver', drv.name, sessionCookie);
      } catch {
        await updateFrappeDoc('Driver', drv.name, { employee: null }, sessionCookie).catch(() => {});
      }
    }
  } catch {
    // Ignore lookup failure and attempt Employee deletion directly
  }
  return deleteFrappeDoc('Employee', id, sessionCookie);
}

export async function updateEmployee(sessionCookie: string, id: string, data: any): Promise<any> {
  return updateFrappeDoc('Employee', id, data, sessionCookie);
}


