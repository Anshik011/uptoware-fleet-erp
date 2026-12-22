import { NextRequest, NextResponse } from 'next/server';
import { getPurchaseOrders, createPurchaseOrder } from '@/lib/frappe';
import { getAuthenticatedUser, checkPermission, isAuthorizedForTestRecords } from '@/lib/auth';
import { validateAndResolveMineFilter, MineAuthorizationError } from '@/lib/mineAuth';
import { CreatePurchaseOrderInput } from '@/types/fleet';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!checkPermission(auth.user, 'purchaseOrders', 'view')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient role permissions.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('q') || undefined;
    const status = searchParams.get('status') || undefined;
    const supplier = searchParams.get('supplier') || undefined;
    const vehicle = searchParams.get('vehicle') || undefined;
    const requestedMine = searchParams.get('mine_site') || searchParams.get('mineSite');
    const showTestRecords = isAuthorizedForTestRecords(auth.user) && searchParams.get('include_test') === 'true';

    let mineFilter;
    try {
      mineFilter = validateAndResolveMineFilter(auth.user, requestedMine);
    } catch (err: any) {
      if (err instanceof MineAuthorizationError) {
        return NextResponse.json({ success: false, error: err.message }, { status: 403 });
      }
      throw err;
    }

    const { orders, metrics } = await getPurchaseOrders(auth.sid, {
      search,
      status,
      supplier,
      vehicle,
      mineSite: mineFilter.filterType === 'single' ? mineFilter.targetMine : undefined,
      showTestRecords,
    });

    let filtered = orders;
    if (mineFilter.filterType === 'list' && mineFilter.targetMines) {
      const allowedSet = new Set(mineFilter.targetMines);
      filtered = filtered.filter((o) => Boolean(o.mineSite && allowedSet.has(o.mineSite)));
    }
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          o.supplier.toLowerCase().includes(q) ||
          (o.vehicle && o.vehicle.toLowerCase().includes(q)) ||
          (o.vehicleBreakdown && o.vehicleBreakdown.toLowerCase().includes(q))
      );
    }

    return NextResponse.json({
      success: true,
      orders: filtered,
      metrics,
      totalCount: filtered.length,
    });
  } catch (error: any) {
    console.error('Error fetching purchase orders:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error while fetching purchase orders' },
      { status: error.status || 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!checkPermission(auth.user, 'purchaseOrders', 'manage')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You do not have permission to create purchase orders.' },
        { status: 403 }
      );
    }

    const body: CreatePurchaseOrderInput = await request.json();

    if (!body.supplier || !body.supplier.trim()) {
      return NextResponse.json(
        { success: false, error: 'Supplier is mandatory.' },
        { status: 400 }
      );
    }

    if (!body.items || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one item line is required for purchase orders.' },
        { status: 400 }
      );
    }

    let mineFilter;
    try {
      mineFilter = validateAndResolveMineFilter(auth.user, body.mineSite);
    } catch (err: any) {
      if (err instanceof MineAuthorizationError) {
        return NextResponse.json({ success: false, error: err.message }, { status: 403 });
      }
      throw err;
    }

    if (!body.mineSite && mineFilter.filterType === 'single') {
      body.mineSite = mineFilter.targetMine;
    } else if (!body.mineSite && mineFilter.filterType === 'list') {
      return NextResponse.json(
        { success: false, error: 'Mine site is required when creating a Purchase Order under multi-mine scope.' },
        { status: 400 }
      );
    }

    const order = await createPurchaseOrder(auth.sid, body);

    return NextResponse.json(
      { success: true, order, message: 'Purchase Order created successfully in Draft.' },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Error creating purchase order:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error while creating purchase order' },
      { status: error.status || 500 }
    );
  }
}

