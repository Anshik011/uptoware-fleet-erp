import { NextRequest, NextResponse } from 'next/server';
import { getPurchaseOrderDetails, applyPurchaseOrderWorkflow } from '@/lib/frappe';
import { getAuthenticatedUser, checkPermission } from '@/lib/auth';
import { resolveUserMineScope, validateDocumentMineOwnership, MineAuthorizationError } from '@/lib/mineAuth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const { id } = await params;
    const order = await getPurchaseOrderDetails(auth.sid, id);
    if (order?.mineSite) {
      const mineScope = await resolveUserMineScope(request);
      validateDocumentMineOwnership(mineScope, order.mineSite);
    }

    return NextResponse.json({
      success: true,
      order,
    });
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error('Error fetching purchase order details:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error while fetching purchase order details' },
      { status: error.status || 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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
        { success: false, error: 'Forbidden: You do not have permission to manage purchase order workflows.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const existingOrder = await getPurchaseOrderDetails(auth.sid, id);
    if (existingOrder?.mineSite) {
      const mineScope = await resolveUserMineScope(request);
      validateDocumentMineOwnership(mineScope, existingOrder.mineSite);
    }
    const body = await request.json();
    const action = body.action; // 'submit' | 'cancel'

    if (action !== 'submit' && action !== 'cancel') {
      return NextResponse.json(
        { success: false, error: "Invalid action. Supported actions are 'submit' and 'cancel'." },
        { status: 400 }
      );
    }

    if (
      action === 'submit' &&
      (auth.user.role === 'Workshop Supervisor' || auth.user.role === 'Maintenance Stores User')
    ) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Workshop Supervisor cannot approve or submit Purchase Orders.' },
        { status: 403 }
      );
    }

    const updated = await applyPurchaseOrderWorkflow(auth.sid, id, action, {
      evidenceMediaUrl: body.evidenceMediaUrl,
      workshopSignature: body.workshopSignature,
      mechanicalSignature: body.mechanicalSignature,
      authoritySignature: body.authoritySignature,
      approvedBy: auth.user.email || auth.user.name || 'Commercial Authority',
    });

    return NextResponse.json({
      success: true,
      order: updated,
      message: `Purchase Order ${action === 'submit' ? 'approved and submitted' : 'cancelled'} successfully.`,
    });
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error('Error updating purchase order status:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error while updating purchase order' },
      { status: error.status || 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Session required.' }, { status: 401 });
    }
    if (
      !checkPermission(auth.user, 'purchaseOrders', 'manage') ||
      auth.user.role === 'Workshop Supervisor' ||
      auth.user.role === 'Maintenance Stores User'
    ) {
      return NextResponse.json({ success: false, error: 'Forbidden: Only Fleet Manager, Accountant, or Administrator can delete Purchase Orders.' }, { status: 403 });
    }
    const { id } = await params;
    const decodedId = decodeURIComponent(id).trim();

    const { deleteFrappeDoc, callFrappeApi } = await import('@/lib/frappe');
    const checkRes = await callFrappeApi(`/api/resource/Purchase Order/${encodeURIComponent(decodedId)}`, `sid=${auth.sid}`);
    const po = checkRes.data || checkRes;
    if (po?.custom_mine_site || po?.mine_site) {
      const mineScope = await resolveUserMineScope(request);
      validateDocumentMineOwnership(mineScope, po.custom_mine_site || po.mine_site);
    }
    if (po && po.docstatus === 1) {
      return NextResponse.json(
        { success: false, error: 'Cannot delete a Submitted purchase order. Please cancel it first.' },
        { status: 400 }
      );
    }

    await deleteFrappeDoc('Purchase Order', decodedId, `sid=${auth.sid}`);
    return NextResponse.json({ success: true, message: `Purchase Order ${decodedId} deleted successfully.` });
  } catch (err: any) {
    if (err instanceof MineAuthorizationError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.status });
    }
    console.error('API /procurement/orders/[id] DELETE error:', err);
    return NextResponse.json({ success: false, error: err.message || 'Failed to delete purchase order.' }, { status: err?.status || 500 });
  }
}

