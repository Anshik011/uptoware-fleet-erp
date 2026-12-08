import { NextRequest, NextResponse } from 'next/server';
import { getVehicleCompliance, getVehicles } from '@/lib/frappe';
import { getAuthenticatedUser, checkPermission, isAuthorizedForTestRecords } from '@/lib/auth';
import { validateAndResolveMineFilter, MineAuthorizationError } from '@/lib/mineAuth';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!checkPermission(auth.user, 'compliance', 'view')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient role permissions for compliance records.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('q') || undefined;
    const status = searchParams.get('status') || undefined;
    const requestedMine = searchParams.get('mine_site') || searchParams.get('mineSite');
    const showTestRecords =
      isAuthorizedForTestRecords(auth.user) && searchParams.get('include_test') === 'true';

    let mineFilter;
    try {
      mineFilter = validateAndResolveMineFilter(auth.user, requestedMine);
    } catch (err: any) {
      if (err instanceof MineAuthorizationError) {
        return NextResponse.json({ success: false, error: err.message }, { status: 403 });
      }
      throw err;
    }

    const [{ vehicles, metrics }, allVehicles] = await Promise.all([
      getVehicleCompliance(auth.sid, {
        search,
        status,
        showTestRecords,
      }),
      mineFilter.filterType !== 'all' ? getVehicles(auth.sid, showTestRecords) : Promise.resolve([]),
    ]);

    let filtered = vehicles;
    if (mineFilter.filterType === 'single' && mineFilter.targetMine) {
      const allowedIds = new Set(
        allVehicles.filter((v) => v.customMineSite === mineFilter.targetMine).map((v) => v.id)
      );
      filtered = filtered.filter((v) => allowedIds.has(v.vehicle));
    } else if (mineFilter.filterType === 'list' && mineFilter.targetMines) {
      const targetSet = new Set(mineFilter.targetMines);
      const allowedIds = new Set(
        allVehicles.filter((v) => v.customMineSite && targetSet.has(v.customMineSite)).map((v) => v.id)
      );
      filtered = filtered.filter((v) => allowedIds.has(v.vehicle));
    }
    if (status && status !== 'ALL') {
      filtered = filtered.filter((v) => v.overallCompliance === status);
    }
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (v) =>
          v.vehicle.toLowerCase().includes(q) ||
          v.licensePlate.toLowerCase().includes(q) ||
          v.make.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q)
      );
    }

    return NextResponse.json({
      success: true,
      vehicles: filtered,
      metrics,
      totalCount: filtered.length,
    });
  } catch (error: any) {
    console.error('Error fetching vehicle compliance records:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error while fetching compliance records' },
      { status: error.status || 500 }
    );
  }
}

