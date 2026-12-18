import { NextRequest, NextResponse } from 'next/server';
import { getMiningTripById, updateMiningTrip } from '@/lib/frappe';
import { getAuthenticatedUser, checkPermission, isAuthorizedForTestRecords } from '@/lib/auth';
import { resolveUserMineScope, validateDocumentMineOwnership, MineAuthorizationError } from '@/lib/mineAuth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Valid operational session required.' },
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
            Pragma: 'no-cache',
          },
        }
      );
    }

    if (!checkPermission(auth.user, 'trips', 'view')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient operational role permissions.' },
        {
          status: 403,
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
            Pragma: 'no-cache',
          },
        }
      );
    }

    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Invalid trip identifier parameter.' },
        { status: 400 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    if (searchParams.get('include_test') === 'true' && !isAuthorizedForTestRecords(auth.user)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Access to test records requires Administrator or System Manager privileges.' },
        { status: 403 }
      );
    }
    const includeTest = isAuthorizedForTestRecords(auth.user) && searchParams.get('include_test') === 'true';

    const details = await getMiningTripById(auth.sid, id, includeTest);
    if (!details || !details.trip) {
      return NextResponse.json(
        { success: false, error: `Mining trip '${id}' not found.` },
        { status: 404 }
      );
    }

    const mineScope = await resolveUserMineScope(request);
    validateDocumentMineOwnership(mineScope, details.trip.mineSite);

    return NextResponse.json(
      { success: true, data: details },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
          Pragma: 'no-cache',
        },
      }
    );
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }
    console.error('API /trips/[id] GET error:', error?.message || 'Error');
    const status = error.status || 500;
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch mining trip details.' },
      { status }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Valid operational session required.' },
        { status: 401 }
      );
    }

    if (!checkPermission(auth.user, 'trips', 'manage')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient permissions to reconcile or update trips.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Invalid trip identifier parameter.' },
        { status: 400 }
      );
    }

    const existing = await getMiningTripById(auth.sid, id, true);
    if (!existing || !existing.trip) {
      return NextResponse.json(
        { success: false, error: `Mining trip '${id}' not found.` },
        { status: 404 }
      );
    }
    const mineScope = await resolveUserMineScope(request);
    validateDocumentMineOwnership(mineScope, existing.trip.mineSite);

    const body = await request.json();
    const updated = await updateMiningTrip(auth.sid, id, body);

    return NextResponse.json({
      success: true,
      data: updated,
      message: body.finalize ? 'Trip reconciled and finalized successfully.' : 'Trip updated successfully.',
    });
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }
    console.error('API /trips/[id] PATCH error:', error?.message || 'Error');
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update or reconcile trip.' },
      { status: error.status || 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return PATCH(request, context);
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Valid operational session required.' },
        { status: 401 }
      );
    }

    if (auth.user.role !== 'Fleet Manager' && auth.user.role !== 'Administrator') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only Fleet Manager or Administrator can delete trip records.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id || typeof id !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Invalid trip identifier parameter.' },
        { status: 400 }
      );
    }

    const existing = await getMiningTripById(auth.sid, id, true);
    if (!existing || !existing.trip) {
      return NextResponse.json(
        { success: false, error: `Mining trip '${id}' not found.` },
        { status: 404 }
      );
    }
    const mineScope = await resolveUserMineScope(request);
    validateDocumentMineOwnership(mineScope, existing.trip.mineSite);

    const { deleteFrappeDoc } = await import('@/lib/frappe');
    await deleteFrappeDoc('Mining Trip', id, auth.sid);

    return NextResponse.json({
      success: true,
      message: `Mining trip '${id}' deleted successfully.`,
    });
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }
    console.error('API /trips/[id] DELETE error:', error?.message || 'Error');
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete trip record.' },
      { status: error.status || 500 }
    );
  }
}

export async function POST() {
  return NextResponse.json(
    { success: false, error: 'Method Not Allowed' },
    { status: 405, headers: { Allow: 'GET, PATCH' } }
  );
}

