import { NextRequest, NextResponse } from 'next/server';
import { getAdminUsers, createAdminUser } from '@/lib/frappe';
import { getAuthenticatedUser } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    // Strict Admin-Only Access: Dispatcher, Workshop, Accountant, and Fleet Manager denied
    const isSuperAdmin =
      auth.user.role === 'Administrator' ||
      auth.user.roles.includes('System Manager') ||
      auth.user.roles.includes('Administrator');

    if (!isSuperAdmin) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Administrator privileges required to access user rosters.' },
        { status: 403 }
      );
    }

    const users = await getAdminUsers(auth.sid);

    return NextResponse.json({
      success: true,
      users,
      totalCount: users.length,
    });
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number };
    console.error('API /admin/users GET error:', err?.message || 'Error');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve user rosters.' },
      { status: err?.status || 500 }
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

    const isSuperAdmin =
      auth.user.role === 'Administrator' ||
      auth.user.roles.includes('System Manager') ||
      auth.user.roles.includes('Administrator');

    if (!isSuperAdmin) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Administrator privileges required to create users.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON payload.' },
        { status: 400 }
      );
    }

    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const roles = Array.isArray(body.roles)
      ? body.roles.filter((r: unknown): r is string => typeof r === 'string' && r.trim().length > 0)
      : [];
    const mineSite = typeof body.mineSite === 'string' ? body.mineSite.trim() : undefined;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { success: false, error: 'A valid email address (User ID) is required.' },
        { status: 400 }
      );
    }
    if (!fullName) {
      return NextResponse.json(
        { success: false, error: 'Full Name is required.' },
        { status: 400 }
      );
    }
    if (roles.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Select at least one operational role.' },
        { status: 400 }
      );
    }

    const user = await createAdminUser(auth.sid, {
      email,
      fullName,
      roles,
      mineSite: mineSite && mineSite !== 'ALL' ? mineSite : undefined,
    });

    return NextResponse.json(
      {
        success: true,
        user,
        message: `User '${user.email}' created with default demo password 'password'.`,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number };
    console.error('API /admin/users POST error:', err?.message || 'Error');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create user account.' },
      { status: err?.status || 500 }
    );
  }
}

