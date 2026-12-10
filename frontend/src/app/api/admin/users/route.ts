import { NextRequest, NextResponse } from 'next/server';
import { getAdminUsers, createAdminUser, frappeFetch } from '@/lib/frappe';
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

export async function PATCH(request: NextRequest) {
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
        { success: false, error: 'Forbidden: Administrator privileges required to edit users.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : undefined;
    const roles = Array.isArray(body?.roles)
      ? body.roles.filter((r: unknown): r is string => typeof r === 'string' && r.trim().length > 0)
      : undefined;
    const mineSite = typeof body?.mineSite === 'string' ? body.mineSite.trim() : undefined;

    if (!email) {
      return NextResponse.json(
        { success: false, error: 'User email is required.' },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = {};
    if (fullName) {
      updatePayload.first_name = fullName;
      updatePayload.full_name = fullName;
    }
    if (roles && roles.length > 0) {
      updatePayload.roles = roles.map((role: string) => ({ role }));
    }
    if (typeof body?.enabled === 'boolean') {
      updatePayload.enabled = body.enabled ? 1 : 0;
    }

    await frappeFetch(`/api/resource/User/${encodeURIComponent(email)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatePayload),
      sessionCookie: `sid=${auth.sid}`,
    });

    if (mineSite !== undefined) {
      try {
        const existingPerms = await frappeFetch<{ data: Array<{ name: string }> }>(
          `/api/resource/User%20Permission?filters=${encodeURIComponent(
            JSON.stringify([
              ['user', '=', email],
              ['allow', '=', 'Fleet Mine Site'],
            ])
          )}&fields=${encodeURIComponent(JSON.stringify(['name']))}&limit_page_length=50`,
          { sessionCookie: `sid=${auth.sid}` }
        );
        for (const p of existingPerms.data || []) {
          await frappeFetch(`/api/resource/User%20Permission/${encodeURIComponent(p.name)}`, {
            method: 'DELETE',
            sessionCookie: `sid=${auth.sid}`,
          }).catch(() => {});
        }
        if (mineSite && mineSite !== 'ALL') {
          await frappeFetch('/api/resource/User%20Permission', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user: email,
              allow: 'Fleet Mine Site',
              for_value: mineSite,
              apply_to_all_doctypes: 1,
            }),
            sessionCookie: `sid=${auth.sid}`,
          });
        }
      } catch (permErr) {
        console.warn('Could not update User Permission for mineSite:', permErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: `User '${email}' updated successfully.`,
    });
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number };
    console.error('API /admin/users PATCH error:', err?.message || 'Error');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update user.' },
      { status: err?.status || 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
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
        { success: false, error: 'Forbidden: Administrator privileges required to delete users.' },
        { status: 403 }
      );
    }

    const email = request.nextUrl.searchParams.get('email')?.trim() || '';
    if (!email) {
      return NextResponse.json(
        { success: false, error: 'User email is required.' },
        { status: 400 }
      );
    }

    if (email === 'Administrator' || email.toLowerCase() === auth.user.email.toLowerCase()) {
      return NextResponse.json(
        { success: false, error: 'Cannot delete Administrator or your own active account.' },
        { status: 400 }
      );
    }

    try {
      await frappeFetch(`/api/resource/User/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        sessionCookie: `sid=${auth.sid}`,
      });
      return NextResponse.json({
        success: true,
        message: `User '${email}' deleted successfully.`,
      });
    } catch {
      await frappeFetch(`/api/resource/User/${encodeURIComponent(email)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: 0 }),
        sessionCookie: `sid=${auth.sid}`,
      });
      return NextResponse.json({
        success: true,
        message: `User '${email}' has linked records and was disabled instead.`,
      });
    }
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number };
    console.error('API /admin/users DELETE error:', err?.message || 'Error');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete user.' },
      { status: err?.status || 500 }
    );
  }
}

