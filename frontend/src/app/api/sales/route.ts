import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, checkPermission } from '@/lib/auth';
import { frappeFetch, getItemStockLedgerMap } from '@/lib/frappe';
import { resolveUserMineScope, validateAndResolveMineFilter, MineAuthorizationError } from '@/lib/mineAuth';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!checkPermission(auth.user, 'revenue', 'view') && !checkPermission(auth.user, 'inventory', 'view')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient permissions to view parts sales.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const vehicle = searchParams.get('vehicle');
    const fromDate = searchParams.get('from_date');
    const toDate = searchParams.get('to_date');
    const requestedMine = searchParams.get('mine_site');

    const mineScope = await resolveUserMineScope(request);
    const mineFilter = validateAndResolveMineFilter(mineScope, requestedMine || undefined);

    const filters: any[] = [['docstatus', '!=', 2]];
    if (vehicle && vehicle !== 'ALL') {
      filters.push(['custom_vehicle', '=', vehicle]);
    }
    if (fromDate) {
      filters.push(['posting_date', '>=', fromDate]);
    }
    if (toDate) {
      filters.push(['posting_date', '<=', toDate]);
    }
    if (mineFilter.filterType === 'single' && mineFilter.targetMine) {
      filters.push(['custom_mine_site', '=', mineFilter.targetMine]);
    } else if (mineFilter.filterType === 'list' && mineFilter.targetMines) {
      filters.push(['custom_mine_site', 'in', mineFilter.targetMines]);
    }

    const res = await frappeFetch<{ data: any[] }>(
      `/api/resource/Sales%20Invoice?fields=${encodeURIComponent(
        JSON.stringify([
          'name',
          'customer',
          'posting_date',
          'grand_total',
          'total_qty',
          'status',
          'docstatus',
          'custom_vehicle',
          'custom_mine_site',
          'remarks',
        ])
      )}&filters=${encodeURIComponent(JSON.stringify(filters))}&order_by=posting_date desc&limit_page_length=100`,
      { sessionCookie: auth.sid }
    );

    const invoices = res.data || [];

    // Fetch line items for these invoices via whitelisted child query
    const invoiceNames = invoices.map((i) => i.name);
    let itemsByInvoice: Record<string, any[]> = {};
    if (invoiceNames.length > 0) {
      try {
        const queryParams = new URLSearchParams({
          doctype: 'Sales Invoice Item',
          parent: 'Sales Invoice',
          fields: JSON.stringify(['name', 'parent', 'item_code', 'item_name', 'qty', 'rate', 'amount']),
          filters: JSON.stringify([['parent', 'in', invoiceNames]]),
          limit_page_length: '500',
        });
        const itemRes = await frappeFetch<{ message: any[] }>(
          `/api/method/frappe.client.get_list?${queryParams.toString()}`,
          { sessionCookie: auth.sid }
        );
        for (const it of itemRes.message || []) {
          if (!itemsByInvoice[it.parent]) itemsByInvoice[it.parent] = [];
          itemsByInvoice[it.parent].push({
            itemCode: it.item_code,
            itemName: it.item_name || it.item_code,
            qty: Number(it.qty || 0),
            rate: Number(it.rate || 0),
            amount: Number(it.amount || 0),
          });
        }
      } catch (err) {
        console.warn('Could not fetch sales invoice items via get_list:', err);
      }
    }

    const sales = invoices.map((inv) => ({
      id: inv.name,
      name: inv.name,
      customer: inv.customer,
      postingDate: inv.posting_date,
      vehicle: inv.custom_vehicle || null,
      mineSite: inv.custom_mine_site || null,
      grandTotal: Number(inv.grand_total || 0),
      totalQty: Number(inv.total_qty || 0),
      status: inv.status,
      docstatus: Number(inv.docstatus || 0),
      remarks: inv.remarks || null,
      items: itemsByInvoice[inv.name] || [],
    }));

    return NextResponse.json({
      success: true,
      data: sales,
      count: sales.length,
    });
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error('API /sales GET error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error fetching sales.' },
      { status: 500 }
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

    if (!checkPermission(auth.user, 'revenue', 'manage') && !checkPermission(auth.user, 'inventory', 'manage')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient permissions to record parts sales.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const {
      customer = 'JBR Eastern Pvt Ltd',
      postingDate,
      vehicle,
      mineSite,
      itemCode,
      itemName,
      qty,
      rate,
      remarks,
    } = body;

    const numericQty = Number(qty);
    const numericRate = Number(rate);
    if (
      !itemCode ||
      typeof itemCode !== 'string' ||
      !Number.isFinite(numericQty) ||
      numericQty <= 0 ||
      rate == null ||
      !Number.isFinite(numericRate) ||
      numericRate < 0
    ) {
      return NextResponse.json(
        { success: false, error: 'Item, positive finite quantity, and non-negative finite rate are required.' },
        { status: 400 }
      );
    }

    // Validate and resolve mineSite ownership
    let resolvedMineSite: string | undefined;
    try {
      const mineFilter = validateAndResolveMineFilter(auth.user, mineSite);
      if (mineFilter.filterType === 'single' && mineFilter.targetMine) {
        resolvedMineSite = mineFilter.targetMine;
      } else if (mineSite && typeof mineSite === 'string' && mineSite.trim() && mineSite !== 'ALL') {
        resolvedMineSite = mineSite.trim();
      }
      if (mineFilter.filterType === 'list' && !resolvedMineSite) {
        return NextResponse.json(
          { success: false, error: 'Mine site is required when recording sales under multi-mine scope.' },
          { status: 400 }
        );
      }
    } catch (err: any) {
      if (err instanceof MineAuthorizationError) {
        return NextResponse.json({ success: false, error: err.message }, { status: err.status });
      }
      throw err;
    }

    // Block sale if available stock is 0 or insufficient (strict: throw on Frappe fetch error)
    const stockMap = await getItemStockLedgerMap(auth.sid, resolvedMineSite, { strict: true });
    const ledger = stockMap.get(itemCode) || { purchasedQty: 0, soldQty: 0, latestPurchaseRate: 0 };
    const availableQty = Math.max(0, ledger.purchasedQty - ledger.soldQty);
    if (availableQty <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Out of Stock: '${itemName || itemCode}' has 0 quantity available. Purchase must be approved before selling.`,
        },
        { status: 400 }
      );
    }
    if (numericQty > availableQty) {
      return NextResponse.json(
        {
          success: false,
          error: `Insufficient Stock: Requested ${numericQty}, but only ${availableQty} available for '${itemName || itemCode}'.`,
        },
        { status: 400 }
      );
    }

    const amount = Math.round(numericQty * numericRate * 100) / 100;
    const dateStr = postingDate || new Date().toISOString().split('T')[0];

    const payload = {
      doctype: 'Sales Invoice',
      customer: customer || 'JBR Eastern Pvt Ltd',
      posting_date: dateStr,
      due_date: dateStr,
      custom_vehicle: vehicle || null,
      custom_mine_site: resolvedMineSite || null,
      remarks: remarks || `Parts sale for vehicle ${vehicle || 'General'}`,
      update_stock: 0,
      items: [
        {
          item_code: itemCode,
          item_name: itemName || itemCode,
          qty: numericQty,
          rate: numericRate,
          amount: amount,
        },
      ],
    };

    const res = await frappeFetch<{ data: any }>('/api/resource/Sales%20Invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      sessionCookie: auth.sid,
    });

    const created = res.data;

    return NextResponse.json(
      {
        success: true,
        data: {
          id: created.name,
          name: created.name,
          customer: created.customer,
          postingDate: created.posting_date,
          vehicle: created.custom_vehicle,
          mineSite: created.custom_mine_site,
          grandTotal: created.grand_total || amount,
          items: [
            {
              itemCode,
              itemName: itemName || itemCode,
              qty: numericQty,
              rate: numericRate,
              amount,
            },
          ],
        },
        message: 'Parts sale recorded successfully.',
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (error instanceof MineAuthorizationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }
    console.error('API /sales POST error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error recording parts sale.' },
      { status: error?.status || 500 }
    );
  }
}
