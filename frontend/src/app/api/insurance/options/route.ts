import { NextRequest, NextResponse } from 'next/server';
import { getInsuranceOptions } from '@/lib/frappe';
import { getAuthenticatedUser, checkPermission } from '@/lib/auth';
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

    if (!checkPermission(auth.user, 'insurance', 'view')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient role permissions.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedMine = searchParams.get('mine_site') || searchParams.get('mineSite');
    let mineFilter;
    try {
      mineFilter = validateAndResolveMineFilter(auth.user, requestedMine);
    } catch (err: any) {
      if (err instanceof MineAuthorizationError) {
        return NextResponse.json({ success: false, error: err.message }, { status: 403 });
      }
      throw err;
    }

    const options = await getInsuranceOptions(auth.sid);
    if (mineFilter.filterType === 'single' && mineFilter.targetMine) {
      options.vehicles = options.vehicles.filter((v) => v.customMineSite === mineFilter.targetMine);
    } else if (mineFilter.filterType === 'list' && mineFilter.targetMines) {
      const targetSet = new Set(mineFilter.targetMines);
      options.vehicles = options.vehicles.filter((v) => v.customMineSite && targetSet.has(v.customMineSite));
    }

    return NextResponse.json({
      success: true,
      ...options,
    });
  } catch (error: any) {
    console.error('Error fetching insurance options:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error while fetching options' },
      { status: error.status || 500 }
    );
  }
}

