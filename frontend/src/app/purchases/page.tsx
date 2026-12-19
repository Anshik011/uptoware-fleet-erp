'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PurchaseOrder, ProcurementMetrics } from '@/types/fleet';
import { useAuth } from '@/context/AuthContext';
import { useMine } from '@/context/MineContext';
import { AppShell } from '@/components/layout/AppShell';
import { PageContainer } from '@/components/ui/PageContainer';
import { ProcurementDashboard } from '@/components/procurement/ProcurementDashboard';
import { PurchaseOrdersTable } from '@/components/procurement/PurchaseOrdersTable';
import { CreatePurchaseOrderModal } from '@/components/procurement/CreatePurchaseOrderModal';
import { PurchaseOrderDetailDrawer } from '@/components/procurement/PurchaseOrderDetailDrawer';
import { ReceiveGoodsModal } from '@/components/procurement/ReceiveGoodsModal';
import { Button } from '@/components/ui/Button';
import { ShoppingCart, PlusCircle, RefreshCw, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

function PurchasesContent() {
  const searchParams = useSearchParams();
  const { hasRole } = useAuth();
  const { currentMine } = useMine();
  const canManage = hasRole(['Fleet Manager', 'Accountant', 'Administrator']);
  const canCreate = hasRole([
    'Fleet Manager',
    'Workshop Supervisor',
    'Maintenance Stores User',
    'Accountant',
    'Administrator',
  ]);
  const canReceive = hasRole(['Workshop Supervisor', 'Fleet Manager', 'Administrator']);

  const actionParam = searchParams.get('action');
  const breakdownParam = searchParams.get('breakdown');
  const vehicleParam = searchParams.get('vehicle');
  const typeParam = searchParams.get('type');
  const isServiceView = typeParam === 'service';

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [metrics, setMetrics] = useState<ProcurementMetrics>({
    totalSpend: 0,
    openOrdersCount: 0,
    pendingReceiptsCount: 0,
    outstandingPayables: 0,
    activeSuppliersCount: 0,
  });

  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }>>([]);
  const [items, setItems] = useState<Array<{ itemCode: string; itemName: string; uom: string; rate: number }>>([]);
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([]);
  const [vehicles, setVehicles] = useState<Array<{ id: string; licensePlate: string }>>([]);
  const [breakdowns, setBreakdowns] = useState<Array<{
    id: string;
    vehicle: string;
    description: string;
    parts: Array<{ itemCode: string; plannedQty: number }>;
  }>>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedSupplier, setSelectedSupplier] = useState('ALL');
  const viewParam = searchParams.get('view');
  const [viewMode, setViewMode] = useState<'home' | 'report'>(
    viewParam === 'report' ? 'report' : 'home'
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    if (viewParam === 'report') {
      setViewMode('report');
    } else {
      setViewMode('home');
    }
  }, [viewParam]);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(actionParam === 'new');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null);

  useEffect(() => {
    if (actionParam === 'new') setIsCreateModalOpen(true);
  }, [actionParam]);

  // Load options
  useEffect(() => {
    async function loadOptions() {
      try {
        const res = await fetch('/api/inventory/options');
        const json = await res.json();
        if (res.ok && json.success) {
          if (json.suppliers) setSuppliers(json.suppliers);
          if (json.items) setItems(json.items);
          if (json.warehouses) setWarehouses(json.warehouses);
          if (json.vehicles) setVehicles(json.vehicles);
          if (json.breakdowns) setBreakdowns(json.breakdowns);
        }
      } catch (err) {
        console.warn('Could not load procurement options:', err);
      }
    }
    loadOptions();
  }, []);

  // Fetch purchase orders
  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.set('q', searchQuery);
      if (selectedStatus !== 'ALL') params.set('status', selectedStatus);
      if (selectedSupplier !== 'ALL') params.set('supplier', selectedSupplier);
      if (currentMine && currentMine !== 'ALL' && currentMine !== 'UNASSIGNED') {
        params.set('mine_site', currentMine);
      }

      const res = await fetch(`/api/procurement/orders?${params.toString()}`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load purchase orders');
      }

      const allOrders: PurchaseOrder[] = json.orders || [];
      const scopedOrders = allOrders.filter((o) => {
        const isSvc =
          (o.procurementType || '').toLowerCase().includes('service') ||
          o.name.includes('/SVO/');
        return isServiceView ? isSvc : !isSvc;
      });
      setOrders(scopedOrders);
      const totalSpend = scopedOrders.reduce((s, o) => s + (o.grandTotal || 0), 0);
      const openOrdersCount = scopedOrders.filter(
        (o) => o.docstatus === 0 || o.status === 'Draft' || o.status === 'To Receive and Bill'
      ).length;
      const pendingReceiptsCount = scopedOrders.filter(
        (o) => o.status === 'To Receive and Bill' || o.status === 'To Receive'
      ).length;
      setMetrics({
        totalSpend,
        openOrdersCount,
        pendingReceiptsCount,
        outstandingPayables: json.metrics?.outstandingPayables || 0,
        activeSuppliersCount: json.metrics?.activeSuppliersCount || 0,
      });
    } catch (err: any) {
      setError(err.message || 'Error communicating with procurement server');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, selectedStatus, selectedSupplier, currentMine, isServiceView]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Submit / Approve PO
  const handleSubmitOrder = async (order: PurchaseOrder) => {
    if (!order.evidenceMediaUrl) {
      alert(
        `Approval Blocked: Mandatory photo or video proof is required before approving Purchase Order '${order.name}'. Please review and attach evidence in the order view.`
      );
      setSelectedOrderId(order.name);
      return;
    }

    if (!confirm(`Are you sure you want to approve and submit Purchase Order '${order.name}'?`)) {
      return;
    }

    try {
      setError(null);
      const res = await fetch(`/api/procurement/orders/${encodeURIComponent(order.name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          evidenceMediaUrl: order.evidenceMediaUrl,
          workshopSignature: order.workshopSignature,
          mechanicalSignature: order.mechanicalSignature,
          authoritySignature: '/branding/authority_signature.svg',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to approve purchase order');
      }

      setSuccessMessage(`Purchase Order '${order.name}' submitted successfully.`);
      setTimeout(() => setSuccessMessage(null), 4000);
      loadOrders();
      if (selectedOrderId === order.name) {
        setSelectedOrderId(null);
      }
    } catch (err: any) {
      setError(err.message || 'Error submitting purchase order');
    }
  };

  // Open structured confirmation modal for goods receipt
  const handleReceiveGoods = (order: PurchaseOrder) => {
    setReceivingOrder(order);
  };

  const handleDeleteOrder = async (order: PurchaseOrder) => {
    if (!window.confirm(`Are you sure you want to delete Draft Purchase Order ${order.name}?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/procurement/orders/${encodeURIComponent(order.name)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        alert(json.error || 'Cannot delete purchase order. Submitted or processed purchase orders cannot be deleted.');
        return;
      }
      loadOrders();
    } catch (err: any) {
      alert(err.message || 'Failed to delete purchase order.');
    }
  };

  return (
    <AppShell>
      <PageContainer>
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 mb-6 border-b border-slate-200 gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-blue-100 text-blue-700 rounded-lg">
              <ShoppingCart className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {isServiceView ? 'Services & Workshop Orders' : 'Purchase Orders & Procurement'}
              </h1>
              <p className="text-sm text-slate-500">
                {isServiceView
                  ? 'External workshop service orders, repair entries, and approval tracking'
                  : 'Procurement lifecycle, approval gating, and goods receipt tracking'}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadOrders()}
              disabled={isLoading}
              className="flex items-center space-x-1.5"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>

            {canCreate && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsCreateModalOpen(true)}
                className="flex items-center space-x-1.5 shadow-sm"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{isServiceView ? 'Create Service Order' : 'Create Purchase Order'}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Success Banner */}
        {successMessage && (
          <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-sm flex items-start space-x-2">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold">Procurement Error: </span>
              {error}
            </div>
          </div>
        )}

        {/* Procurement Dashboard Cards */}
        <ProcurementDashboard metrics={metrics} isLoading={isLoading} />

        {/* Purchase Orders Table */}
        <PurchaseOrdersTable
          orders={orders}
          isLoading={isLoading}
          suppliers={suppliers}
          vehicles={vehicles}
          onSelectOrder={(o) => setSelectedOrderId(o.name)}
          onSubmitOrder={handleSubmitOrder}
          onReceiveGoods={handleReceiveGoods}
          onDeleteOrder={handleDeleteOrder}
          canManage={canManage}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedStatus={selectedStatus}
          onStatusChange={setSelectedStatus}
          selectedSupplier={selectedSupplier}
          onSupplierChange={setSelectedSupplier}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          fromDate={fromDate}
          onFromDateChange={setFromDate}
          toDate={toDate}
          onToDateChange={setToDate}
          isServiceView={isServiceView}
        />

        {/* Create PO Modal */}
        {isCreateModalOpen && (
          <CreatePurchaseOrderModal
            isOpen={isCreateModalOpen}
            onClose={() => setIsCreateModalOpen(false)}
            onSuccess={() => {
              setSuccessMessage('Purchase Order created in Draft.');
              setTimeout(() => setSuccessMessage(null), 4000);
              loadOrders();
            }}
            suppliers={suppliers}
            items={items}
            warehouses={warehouses}
            vehicles={vehicles}
            breakdowns={breakdowns}
            initialBreakdown={breakdownParam}
            initialVehicle={vehicleParam}
            initialType={typeParam}
          />
        )}

        {/* Purchase Order Details Slide-Over */}
        {selectedOrderId && (
          <PurchaseOrderDetailDrawer
            orderId={selectedOrderId}
            onClose={() => setSelectedOrderId(null)}
            onSubmitOrder={handleSubmitOrder}
            onReceiveGoods={handleReceiveGoods}
            canManage={canManage}
            canReceive={canReceive}
          />
        )}

        {/* Goods Receipt Confirmation Modal */}
        {receivingOrder && (
          <ReceiveGoodsModal
            isOpen={Boolean(receivingOrder)}
            order={receivingOrder}
            onClose={() => setReceivingOrder(null)}
            onSuccess={() => {
              setSuccessMessage(`Goods inwarded successfully for PO '${receivingOrder.name}'. Inventory stock balances updated.`);
              setTimeout(() => setSuccessMessage(null), 4000);
              loadOrders();
              if (selectedOrderId === receivingOrder.name) {
                setSelectedOrderId(null);
              }
              setReceivingOrder(null);
            }}
          />
        )}
      </PageContainer>
    </AppShell>
  );
}

export default function PurchasesPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <PageContainer>
            <div className="flex items-center justify-center p-12 text-slate-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Loading Purchases & Spare Parts Orders...</span>
            </div>
          </PageContainer>
        </AppShell>
      }
    >
      <PurchasesContent />
    </Suspense>
  );
}

