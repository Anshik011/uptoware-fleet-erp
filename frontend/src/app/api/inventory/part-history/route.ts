import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, checkPermission } from '@/lib/auth';
import { validateAndResolveMineFilter, MineAuthorizationError } from '@/lib/mineAuth';
import { frappeFetch, callFrappeApi } from '@/lib/frappe';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session authentication required.' },
        { status: 401 }
      );
    }

    if (!checkPermission(auth.user, 'inventory', 'view')) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient permissions to view part history.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const itemCode = searchParams.get('itemCode')?.trim();
    const requestedMine = searchParams.get('mine_site') || searchParams.get('mineSite');

    if (!itemCode) {
      return NextResponse.json(
        { success: false, error: 'itemCode query parameter is required.' },
        { status: 400 }
      );
    }

    let mineFilter;
    try {
      mineFilter = validateAndResolveMineFilter(auth.user, requestedMine);
    } catch (err: any) {
      if (err instanceof MineAuthorizationError) {
        return NextResponse.json({ success: false, error: err.message }, { status: 403 });
      }
      throw err;
    }

    const applyMineFilter = (arr: any[], fieldName: string) => {
      if (mineFilter.filterType === 'single' && mineFilter.targetMine) {
        arr.push([fieldName, '=', mineFilter.targetMine]);
      } else if (mineFilter.filterType === 'list' && mineFilter.targetMines) {
        arr.push([fieldName, 'in', mineFilter.targetMines]);
      }
    };

    // 1. Fetch Purchase Orders containing this item (exclude cancelled docstatus=2)
    const poFilters: any[] = [['docstatus', '!=', 2], ['custom_is_test_record', 'in', [0, null]]];
    applyMineFilter(poFilters, 'custom_mine_site');

    const poRes = await frappeFetch<{ data?: any[] }>(
      `/api/resource/Purchase%20Order?filters=${encodeURIComponent(
        JSON.stringify(poFilters)
      )}&fields=${encodeURIComponent(
        JSON.stringify(['name', 'supplier', 'transaction_date', 'status', 'docstatus', 'custom_mine_site'])
      )}&limit_page_length=250&order_by=transaction_date desc, creation desc`,
      { sessionCookie: auth.sid }
    );
    const poMap = new Map<string, any>();
    for (const po of poRes.data || []) {
      poMap.set(po.name, po);
    }

    const purchases: Array<{
      date: string;
      refNo: string;
      partyName: string;
      qty: number;
      rate: number;
      amount: number;
      status: string;
      mineSite: string;
    }> = [];

    if (poMap.size > 0) {
      try {
        const poItemParams = new URLSearchParams({
          doctype: 'Purchase Order Item',
          parent: 'Purchase Order',
          fields: JSON.stringify(['parent', 'item_code', 'qty', 'rate', 'amount', 'uom']),
          filters: JSON.stringify([
            ['parent', 'in', Array.from(poMap.keys())],
            ['item_code', '=', itemCode],
          ]),
          limit_page_length: '500',
        });
        const poItemsRes = await callFrappeApi<{ message?: any[] }>(
          `/api/method/frappe.client.get_list?${poItemParams.toString()}`,
          auth.sid,
          { method: 'GET' }
        );
        for (const it of poItemsRes.message || []) {
          const po = poMap.get(it.parent);
          if (!po) continue;
          purchases.push({
            date: po.transaction_date || '',
            refNo: po.name,
            partyName: po.supplier || 'Unknown Supplier',
            qty: Number(it.qty || 0),
            rate: Number(it.rate || 0),
            amount: Number(it.amount || 0),
            status: po.docstatus === 1 ? (po.status || 'Approved') : 'Pending Approval',
            mineSite: po.custom_mine_site || '',
          });
        }
      } catch (e) {
        console.warn('Could not fetch PO items for part history:', e);
      }
    }

    // 2. Fetch Sales Invoices (Spare Parts Sales) containing this item (exclude cancelled docstatus=2)
    const siFilters: any[] = [['docstatus', '!=', 2], ['custom_is_test_record', 'in', [0, null]]];
    applyMineFilter(siFilters, 'custom_mine_site');

    const siRes = await frappeFetch<{ data?: any[] }>(
      `/api/resource/Sales%20Invoice?filters=${encodeURIComponent(
        JSON.stringify(siFilters)
      )}&fields=${encodeURIComponent(
        JSON.stringify(['name', 'customer', 'posting_date', 'status', 'docstatus', 'custom_vehicle', 'custom_mine_site'])
      )}&limit_page_length=250&order_by=posting_date desc, creation desc`,
      { sessionCookie: auth.sid }
    );
    const siMap = new Map<string, any>();
    for (const si of siRes.data || []) {
      siMap.set(si.name, si);
    }

    const sales: Array<{
      date: string;
      refNo: string;
      vehicle: string;
      qty: number;
      rate: number;
      amount: number;
      status: string;
      mineSite: string;
      source: string;
    }> = [];

    if (siMap.size > 0) {
      try {
        const siItemParams = new URLSearchParams({
          doctype: 'Sales Invoice Item',
          parent: 'Sales Invoice',
          fields: JSON.stringify(['parent', 'item_code', 'qty', 'rate', 'amount', 'custom_vehicle']),
          filters: JSON.stringify([
            ['parent', 'in', Array.from(siMap.keys())],
            ['item_code', '=', itemCode],
          ]),
          limit_page_length: '500',
        });
        const siItemsRes = await callFrappeApi<{ message?: any[] }>(
          `/api/method/frappe.client.get_list?${siItemParams.toString()}`,
          auth.sid,
          { method: 'GET' }
        );
        for (const it of siItemsRes.message || []) {
          const si = siMap.get(it.parent);
          if (!si) continue;
          sales.push({
            date: si.posting_date || '',
            refNo: si.name,
            vehicle: it.custom_vehicle || si.custom_vehicle || si.customer || '—',
            qty: Number(it.qty || 0),
            rate: Number(it.rate || 0),
            amount: Number(it.amount || 0),
            status: si.docstatus === 1 ? 'Approved' : 'Pending Approval',
            mineSite: si.custom_mine_site || '',
            source: 'Spare Parts Sale',
          });
        }
      } catch (e) {
        console.warn('Could not fetch SI items for part history:', e);
      }
    }

    // 3. Also include Stock Entry (Material Issue) containing this item (exclude cancelled docstatus=2)
    const seFilters: any[] = [['docstatus', '!=', 2], ['purpose', '=', 'Material Issue']];
    applyMineFilter(seFilters, 'custom_mine_site');

    try {
      const seRes = await frappeFetch<{ data?: any[] }>(
        `/api/resource/Stock%20Entry?filters=${encodeURIComponent(
          JSON.stringify(seFilters)
        )}&fields=${encodeURIComponent(
          JSON.stringify(['name', 'posting_date', 'docstatus', 'custom_vehicle', 'custom_mine_site'])
        )}&limit_page_length=250&order_by=posting_date desc, creation desc`,
        { sessionCookie: auth.sid }
      );
      const seMap = new Map<string, any>();
      for (const se of seRes.data || []) {
        seMap.set(se.name, se);
      }
      if (seMap.size > 0) {
        const seItemParams = new URLSearchParams({
          doctype: 'Stock Entry Detail',
          parent: 'Stock Entry',
          fields: JSON.stringify(['parent', 'item_code', 'qty', 'basic_rate', 'amount']),
          filters: JSON.stringify([
            ['parent', 'in', Array.from(seMap.keys())],
            ['item_code', '=', itemCode],
          ]),
          limit_page_length: '500',
        });
        const seItemsRes = await callFrappeApi<{ message?: any[] }>(
          `/api/method/frappe.client.get_list?${seItemParams.toString()}`,
          auth.sid,
          { method: 'GET' }
        );
        for (const it of seItemsRes.message || []) {
          const se = seMap.get(it.parent);
          if (!se) continue;
          sales.push({
            date: se.posting_date || '',
            refNo: se.name,
            vehicle: se.custom_vehicle || 'Workshop Issue',
            qty: Number(it.qty || 0),
            rate: Number(it.basic_rate || 0),
            amount: Number(it.amount || 0),
            status: se.docstatus === 1 ? 'Submitted' : 'Draft',
            mineSite: se.custom_mine_site || '',
            source: 'Material Issue',
          });
        }
      }
    } catch (e) {
      console.warn('Could not fetch Stock Entry issues for part history:', e);
    }

    purchases.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    sales.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return NextResponse.json({
      success: true,
      itemCode,
      purchases,
      sales,
    });
  } catch (error: any) {
    console.error('Error fetching part history:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch part transaction history.' },
      { status: error.status || 500 }
    );
  }
}
