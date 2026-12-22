import { NextRequest, NextResponse } from 'next/server';
import { getAdminPermissions } from '@/lib/frappe';
import {
  getAuthenticatedUser,
  getEffectivePermissionMatrix,
  savePermissionOverrides,
  resetPermissionOverrides,
  validatePermissionMatrix,
  ALL_MANAGED_ROLES,
} from '@/lib/auth';

function isAdminUser(auth: NonNullable<Awaited<ReturnType<typeof getAuthenticatedUser>>>) {
  return (
    auth.user.role === 'Administrator' ||
    auth.user.roles.includes('System Manager') ||
    auth.user.roles.includes('Administrator')
  );
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!isAdminUser(auth)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Administrator privileges required to inspect role permission matrices.' },
        { status: 403 }
      );
    }

    const permissions = await getAdminPermissions(auth.sid);
    const matrix = getEffectivePermissionMatrix();

    return NextResponse.json({
      success: true,
      permissions,
      matrix,
      roles: ALL_MANAGED_ROLES,
      modules: Object.keys(matrix),
      totalCount: permissions.length,
    });
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number };
    console.error('API /admin/permissions GET error:', err?.message || 'Error');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve permission matrix.' },
      { status: err?.status || 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!isAdminUser(auth)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Administrator privileges required to update role permissions.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    if (body?.reset === true) {
      resetPermissionOverrides();
      const matrix = getEffectivePermissionMatrix();
      return NextResponse.json({
        success: true,
        matrix,
        message: 'Role permissions reset to default matrix.',
      });
    }

    if (!body?.matrix || typeof body.matrix !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid permissions matrix payload.' },
        { status: 400 }
      );
    }

    let cleanMatrix;
    try {
      cleanMatrix = validatePermissionMatrix(body.matrix);
    } catch (validationErr: unknown) {
      const msg = validationErr instanceof Error ? validationErr.message : 'Invalid permissions matrix payload.';
      return NextResponse.json({ success: false, error: msg }, { status: 400 });
    }

    savePermissionOverrides(cleanMatrix);
    const updated = getEffectivePermissionMatrix();

    return NextResponse.json({
      success: true,
      matrix: updated,
      message: 'Role permissions updated and applied immediately.',
    });
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number };
    console.error('API /admin/permissions PUT error:', err?.message || 'Error');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update permission matrix.' },
      { status: err?.status || 500 }
    );
  }
}
