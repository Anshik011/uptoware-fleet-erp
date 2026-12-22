'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { FuelLog } from '@/types/fleet';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatVehicleDisplay } from '@/lib/displayFormatters';
import { toLocalDateString } from '@/lib/datetime';
import {
  Fuel,
  ShoppingCart,
  TrendingDown,
  Scale,
  Calendar,
  Search,
  Printer,
  Download,
  PlusCircle,
  CheckCircle2,
  Clock,
  XCircle,
  Truck,
  Building,
  RotateCcw,
  Check,
  Eye,
  FileSpreadsheet,
} from 'lucide-react';

interface FuelPurchaseSaleLedgerProps {
  logs: FuelLog[];
  vehicles: Array<{ id: string; licensePlate: string }>;
  fuelSources: string[];
  activeSubTab?: 'purchase' | 'sale' | 'ledger' | 'vehicle';
  onSubTabChange?: (tab: 'purchase' | 'sale' | 'ledger' | 'vehicle') => void;
  onOpenAddPurchase: () => void;
  onOpenAddSale: () => void;
  onApproveLog: (log: FuelLog) => void;
  onSelectLog: (log: FuelLog) => void;
  canManage: boolean;
  canApprove?: boolean;
}

export function isFuelPurchase(log: FuelLog): boolean {
  const rem = (log.remarks || '').toUpperCase();
  const station = (log.fuelStation || '').toUpperCase();
  return (
    rem.includes('[TYPE:PURCHASE]') ||
    rem.includes('PURCHASE') ||
    station.includes('PURCHASE') ||
    station.includes('INWARD')
  );
}

export function FuelPurchaseSaleLedger({
  logs,
  vehicles,
  fuelSources,
  activeSubTab = 'purchase',
  onSubTabChange,
  onOpenAddPurchase,
  onOpenAddSale,
  onApproveLog,
  onSelectLog,
  canManage,
  canApprove,
}: FuelPurchaseSaleLedgerProps) {
  const allowApprove = canApprove ?? canManage;
  const [tab, setTab] = useState<'purchase' | 'sale' | 'ledger' | 'vehicle'>(
    activeSubTab === 'vehicle' ? 'vehicle' : activeSubTab
  );
  const [selectedVehicle, setSelectedVehicle] = useState<FuelLog['vehicle'] | null>(null);
  const [detailViewDate, setDetailViewDate] = useState<string | null>(null);

  React.useEffect(() => {
    if (activeSubTab) setTab(activeSubTab === 'vehicle' ? 'vehicle' : activeSubTab);
  }, [activeSubTab]);

  const handleTabSwitch = (newTab: 'purchase' | 'sale' | 'ledger' | 'vehicle') => {
    setTab(newTab);
    if (onSubTabChange && newTab !== 'vehicle') onSubTabChange(newTab);
  };

  const [selectedBowserVehicle, setSelectedBowserVehicle] = useState<string>('');

  const normalizePlate = (val?: string | null) =>
    String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  const isFuelPurchase = (log: FuelLog): boolean => {
    if (!log.remarks && !log.fuelStation) return false;
    const text = `${log.remarks || ''} ${log.fuelStation || ''}`.toUpperCase();
    return (
      text.includes('[TYPE:PURCHASE]') ||
      text.includes('PURCHASE') ||
      text.includes('INWARD')
    );
  };

  // Compute vehicle-wise summary with aggregated purchase/sale totals
  const vehicleSummary = useMemo(() => {
    const summaryMap = new Map<string, {
      vehicle: FuelLog['vehicle'];
      purchaseQty: number;
      purchaseCost: number;
      purchaseCount: number;
      saleQty: number;
      saleCost: number;
      saleCount: number;
    }>();

    logs.forEach((log) => {
      const v = log.vehicle;
      if (!summaryMap.has(v)) {
        summaryMap.set(v, {
          vehicle: v,
          purchaseQty: 0,
          purchaseCost: 0,
          purchaseCount: 0,
          saleQty: 0,
          saleCost: 0,
          saleCount: 0,
        });
      }
      const entry = summaryMap.get(v)!;
      if (isFuelPurchase(log)) {
        entry.purchaseQty += log.quantityLitres ?? 0;
        entry.purchaseCost += log.totalCost ?? 0;
        entry.purchaseCount += 1;
      } else {
        entry.saleQty += log.quantityLitres ?? 0;
        entry.saleCost += log.totalCost ?? 0;
        entry.saleCount += 1;
      }
    });

    return Array.from(summaryMap.values()).sort((a, b) =>
      (a.vehicle || '').localeCompare(b.vehicle || '')
    );
  }, [logs]);

  // Get date-wise transactions for selected vehicle
  const getVehicleDateTransactions = useCallback(
    (vehicleId: string, date?: string) => {
      return logs
        .filter((log) => log.vehicle === vehicleId)
        .filter((log) => !date || log.fuelDate === date)
        .sort((a, b) => (b.fuelDate || '').localeCompare(a.fuelDate || ''));
    },
    [logs]
  );

  // Get aggregated date-wise totals for selected vehicle
  const getVehicleDateSummary = useCallback(
    (vehicleId: string) => {
      const vehicleLogs = logs.filter((log) => log.vehicle === vehicleId);
      const dateMap = new Map<string, {
        date: string;
        purchaseQty: number;
        purchaseCost: number;
        purchaseCount: number;
        saleQty: number;
        saleCost: number;
        saleCount: number;
      }>();

      vehicleLogs.forEach((log) => {
        const date = log.fuelDate;
        if (!dateMap.has(date)) {
          dateMap.set(date, {
            date,
            purchaseQty: 0,
            purchaseCost: 0,
            purchaseCount: 0,
            saleQty: 0,
            saleCost: 0,
            saleCount: 0,
          });
        }
        const entry = dateMap.get(date)!;
        if (isFuelPurchase(log)) {
          entry.purchaseQty += log.quantityLitres ?? 0;
          entry.purchaseCost += log.totalCost ?? 0;
          entry.purchaseCount += 1;
        } else {
          entry.saleQty += log.quantityLitres ?? 0;
          entry.saleCost += log.totalCost ?? 0;
          entry.saleCount += 1;
        }
      });

      return Array.from(dateMap.values()).sort((a, b) =>
        b.date.localeCompare(a.date)
      );
    },
    [logs]
  );

  // Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [filterVehicle, setFilterVehicle] = useState<string>('ALL');
  const [selectedSupplyName, setSelectedSupplyName] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'Draft' | 'Approved'>('ALL');
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Segregate purchases vs sales
  const purchaseLogs = useMemo(() => logs.filter((l) => isFuelPurchase(l)), [logs]);
  const saleLogs = useMemo(() => logs.filter((l) => !isFuelPurchase(l)), [logs]);

  // Extract unique supply/station names
  const supplyOptions = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      const name = l.fuelStation || l.fuelSource;
      if (name) set.add(name);
    });
    return Array.from(set).sort();
  }, [logs]);

  // Extract unique months from logs
  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.fuelDate) {
        const parts = l.fuelDate.split('-');
        if (parts.length >= 2) {
          set.add(`${parts[0]}-${parts[1]}`); // e.g. "2026-11"
        }
      }
    });
    return Array.from(set).sort().reverse();
  }, [logs]);

  // Filter helper
  const filterList = (list: FuelLog[]) => {
    return list.filter((l) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const v = (l.vehicle || '').toLowerCase();
        const s = (l.fuelStation || l.fuelSource || '').toLowerCase();
        const r = (l.remarks || '').toLowerCase();
        if (!v.includes(q) && !s.includes(q) && !r.includes(q)) return false;
      }
      if (filterVehicle !== 'ALL' && l.vehicle !== filterVehicle && l.fuelStation !== filterVehicle) {
        return false;
      }
      if (selectedSupplyName !== 'ALL') {
        const station = l.fuelStation || l.fuelSource;
        if (station !== selectedSupplyName) return false;
      }
      if (selectedStatus !== 'ALL' && l.approvalStatus !== selectedStatus) {
        return false;
      }
      if (selectedMonth !== 'ALL' && l.fuelDate && !l.fuelDate.startsWith(selectedMonth)) {
        return false;
      }
      if (fromDate && l.fuelDate && l.fuelDate < fromDate) {
        return false;
      }
      if (toDate && l.fuelDate && l.fuelDate > toDate) {
        return false;
      }
      return true;
    });
  };

  const filteredPurchases = useMemo(() => filterList(purchaseLogs), [purchaseLogs, searchQuery, filterVehicle, selectedSupplyName, selectedStatus, selectedMonth, fromDate, toDate]);
  const filteredSales = useMemo(() => filterList(saleLogs), [saleLogs, searchQuery, filterVehicle, selectedSupplyName, selectedStatus, selectedMonth, fromDate, toDate]);

  // Metrics for filtered sets
  const purchaseTotalLitres = useMemo(
    () => filteredPurchases.reduce((sum, l) => sum + (l.quantityLitres || 0), 0),
    [filteredPurchases]
  );
  const purchaseTotalAmount = useMemo(
    () => filteredPurchases.reduce((sum, l) => sum + (l.totalCost || (l.quantityLitres * l.ratePerLitre) || 0), 0),
    [filteredPurchases]
  );
  const purchaseAvgRate =
    purchaseTotalLitres > 0 ? purchaseTotalAmount / purchaseTotalLitres : 0;

  const saleTotalLitres = useMemo(
    () => filteredSales.reduce((sum, l) => sum + (l.quantityLitres || 0), 0),
    [filteredSales]
  );
  const saleTotalAmount = useMemo(
    () => filteredSales.reduce((sum, l) => sum + (l.totalCost || (l.quantityLitres * l.ratePerLitre) || 0), 0),
    [filteredSales]
  );
  const saleAvgRate = saleTotalLitres > 0 ? saleTotalAmount / saleTotalLitres : 0;

  const balanceLitres = purchaseTotalLitres - saleTotalLitres;
  const balanceAmount = purchaseTotalAmount - saleTotalAmount;

  // Format date helper
  const formatDate = (dStr?: string) => {
    if (!dStr) return '—';
    const parts = dStr.split(/[ T]/)[0].split('-');
    if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
    return dStr;
  };

  const setTodayFilter = () => {
    const today = toLocalDateString();
    setFromDate(today);
    setToDate(today);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setFilterVehicle('ALL');
    setSelectedSupplyName('ALL');
    setSelectedStatus('ALL');
    setSelectedMonth('ALL');
    setFromDate('');
    setToDate('');
  };

  const csvCell = (val: unknown): string => {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return `"${s.replace(/"/g, '""')}"`;
  };

  const handleDownloadCsv = (type: 'purchase' | 'sale' | 'ledger' | 'vehicle' | 'vehicle-date' | 'vehicle-detail') => {
    let headers: string[] = [];
    let rows: string[] = [];
    let filename = '';

    if (type === 'purchase') {
      headers = ['Date', 'Supply Name', 'Vehicle Number', 'Quantity (L)', 'Rate (INR)', 'Amount (INR)', 'Status'];
      rows = filteredPurchases.map((l) => [
        csvCell(formatDate(l.fuelDate)),
        csvCell(l.fuelStation || l.fuelSource || ''),
        csvCell(l.vehicle || ''),
        l.quantityLitres.toFixed(2),
        l.ratePerLitre.toFixed(2),
        (l.totalCost || (l.quantityLitres * l.ratePerLitre)).toFixed(2),
        csvCell(l.approvalStatus),
      ].join(','));
      filename = `Fuel_Purchases_${toLocalDateString()}.csv`;
    } else if (type === 'sale') {
      headers = ['Date', 'Supply Name', 'Vehicle Number', 'Quantity (L)', 'Rate (INR)', 'Amount (INR)', 'Status'];
      rows = filteredSales.map((l) => [
        csvCell(formatDate(l.fuelDate)),
        csvCell(l.fuelStation || l.fuelSource || ''),
        csvCell(l.vehicle || ''),
        l.quantityLitres.toFixed(2),
        l.ratePerLitre.toFixed(2),
        (l.totalCost || (l.quantityLitres * l.ratePerLitre)).toFixed(2),
        csvCell(l.approvalStatus),
      ].join(','));
      filename = `Fuel_Sales_${toLocalDateString()}.csv`;
    } else if (type === 'ledger') {
      headers = ['Date', 'Type', 'Supply Name', 'Vehicle Number', 'Quantity (L)', 'Rate (INR)', 'Amount (INR)', 'Status'];
      const allRows = [
        ...filteredPurchases.map((l) => ({ ...l, txnType: 'Purchase' })),
        ...filteredSales.map((l) => ({ ...l, txnType: 'Sale' })),
      ].sort((a, b) => (b.fuelDate || '').localeCompare(a.fuelDate || ''));
      rows = allRows.map((l) => [
        csvCell(formatDate(l.fuelDate)),
        csvCell(l.txnType),
        csvCell(l.fuelStation || l.fuelSource || ''),
        csvCell(l.vehicle || ''),
        l.quantityLitres.toFixed(2),
        l.ratePerLitre.toFixed(2),
        (l.totalCost || (l.quantityLitres * l.ratePerLitre)).toFixed(2),
        csvCell(l.approvalStatus),
      ].join(','));
      filename = `Fuel_Purchase_Sale_Ledger_${toLocalDateString()}.csv`;
    } else if (type === 'vehicle') {
      headers = ['Vehicle', 'Purchase Qty (L)', 'Purchase Amount (INR)', 'Purchase Count', 'Sale Qty (L)', 'Sale Amount (INR)', 'Sale Count', 'Net Qty (L)', 'Net Amount (INR)'];
      rows = vehicleSummary.map((v) => [
        csvCell(formatVehicleDisplay(v.vehicle)),
        v.purchaseQty.toFixed(2),
        v.purchaseCost.toFixed(2),
        v.purchaseCount.toString(),
        v.saleQty.toFixed(2),
        v.saleCost.toFixed(2),
        v.saleCount.toString(),
        (v.purchaseQty - v.saleQty).toFixed(2),
        (v.purchaseCost - v.saleCost).toFixed(2),
      ].join(','));
      filename = `Fuel_Vehicle_Summary_${toLocalDateString()}.csv`;
    } else if (type === 'vehicle-date' && selectedVehicle) {
      const dateSummary = getVehicleDateSummary(selectedVehicle);
      headers = ['Date', 'Purchase Qty (L)', 'Purchase Amount (INR)', 'Purchase Count', 'Sale Qty (L)', 'Sale Amount (INR)', 'Sale Count', 'Net Qty (L)', 'Net Amount (INR)'];
      rows = dateSummary.map((d) => [
        csvCell(formatDate(d.date)),
        d.purchaseQty.toFixed(2),
        d.purchaseCost.toFixed(2),
        d.purchaseCount.toString(),
        d.saleQty.toFixed(2),
        d.saleCost.toFixed(2),
        d.saleCount.toString(),
        (d.purchaseQty - d.saleQty).toFixed(2),
        (d.purchaseCost - d.saleCost).toFixed(2),
      ].join(','));
      filename = `Fuel_Vehicle_${selectedVehicle}_Datewise_${toLocalDateString()}.csv`;
    } else if (type === 'vehicle-detail' && selectedVehicle && detailViewDate) {
      const transactions = getVehicleDateTransactions(selectedVehicle, detailViewDate);
      headers = ['Date', 'Type', 'Supply Name', 'Quantity (L)', 'Rate (INR)', 'Amount (INR)', 'Status', 'Remarks'];
      rows = transactions.map((l) => [
        csvCell(formatDate(l.fuelDate)),
        csvCell(isFuelPurchase(l) ? 'Purchase' : 'Sale'),
        csvCell(l.fuelStation || l.fuelSource || ''),
        l.quantityLitres.toFixed(2),
        l.ratePerLitre.toFixed(2),
        (l.totalCost || (l.quantityLitres * l.ratePerLitre)).toFixed(2),
        csvCell(l.approvalStatus),
        csvCell(l.remarks || ''),
      ].join(','));
      filename = `Fuel_Vehicle_${selectedVehicle}_${detailViewDate}_Detail_${toLocalDateString()}.csv`;
    }

    if (rows.length === 0) return;

    const csvText = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 1. Sub-Tab Switcher: Purchase Report, Sale Report, Balancing Ledger */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs print:hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTabSwitch('vehicle')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'vehicle'
                ? 'bg-emerald-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Vehicle Summary ({vehicleSummary.length})</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('ledger')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'ledger'
                ? 'bg-blue-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span>Purchase & Sale Stock Balancing</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('purchase')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'purchase'
                ? 'bg-blue-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Fuel Purchase Report ({purchaseLogs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('sale')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'sale'
                ? 'bg-blue-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <TrendingDown className="w-4 h-4" />
            <span>Fuel Sale Report ({saleLogs.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'purchase' && canManage && (
            <Button
              variant="primary"
              size="sm"
              icon={PlusCircle}
              onClick={onOpenAddPurchase}
              className="text-xs h-8 px-3"
            >
              + Log Fuel Purchase
            </Button>
          )}
          {tab === 'sale' && canManage && (
            <Button
              variant="primary"
              size="sm"
              icon={PlusCircle}
              onClick={onOpenAddSale}
              className="text-xs h-8 px-3"
            >
              + Log Fuel Dispensation
            </Button>
          )}
        </div>
      </div>

      {/* 2. Top Summary KPI Cards (Month-Wise & Date-to-Date Reactive) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Total Purchase */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Total Fuel Purchase
            </span>
            <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-0.5">
              {purchaseTotalLitres.toLocaleString('en-IN', { maximumFractionDigits: 1 })} L
            </div>
            <span className="text-xs font-mono font-semibold text-blue-900">
              ₹ {purchaseTotalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
            <span className="text-[11px] text-slate-400 block mt-0.5">
              Avg: ₹{purchaseAvgRate.toFixed(2)}/L • {filteredPurchases.length} logs
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-900 border border-blue-200 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-5 h-5" />
          </div>
        </div>

        {/* Total Sale / Dispensed */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Total Fuel Sale / Dispensed
            </span>
            <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-0.5">
              {saleTotalLitres.toLocaleString('en-IN', { maximumFractionDigits: 1 })} L
            </div>
            <span className="text-xs font-mono font-semibold text-indigo-900">
              ₹ {saleTotalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
            <span className="text-[11px] text-slate-400 block mt-0.5">
              Avg: ₹{saleAvgRate.toFixed(2)}/L • {filteredSales.length} logs
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-900 border border-indigo-200 flex items-center justify-center shrink-0">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        {/* Balance Stock */}
        <div
          className={`border rounded-xl p-4 shadow-xs flex items-center justify-between ${
            balanceLitres >= 0
              ? 'bg-emerald-50/70 border-emerald-300'
              : 'bg-rose-50/70 border-rose-300'
          }`}
        >
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              Net Balance Stock (Purchase - Sale)
            </span>
            <div
              className={`text-xl sm:text-2xl font-bold font-mono mt-0.5 ${
                balanceLitres >= 0 ? 'text-emerald-900' : 'text-rose-900'
              }`}
            >
              {balanceLitres.toLocaleString('en-IN', { maximumFractionDigits: 1 })} L
            </div>
            <span
              className={`text-xs font-mono font-bold ${
                balanceAmount >= 0 ? 'text-emerald-800' : 'text-rose-800'
              }`}
            >
              ₹ {balanceAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              {balanceLitres >= 0 ? 'Positive stock surplus' : 'Negative stock deficit'}
            </span>
          </div>
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
              balanceLitres >= 0
                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                : 'bg-rose-100 text-rose-800 border-rose-300'
            }`}
          >
            <Scale className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Comprehensive Filter Toolbar (Month-Wise & Date-to-Date) */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3.5 print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search Box */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search supply, vehicle, remarks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 text-slate-800"
            />
          </div>

          {/* Month Wise Filter */}
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 text-slate-700 font-medium"
            >
              <option value="ALL">All Months ({monthOptions.length})</option>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Vehicle Filter */}
          <div className="flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={filterVehicle}
              onChange={(e) => setFilterVehicle(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 text-slate-700 font-medium"
            >
              <option value="ALL">All Vehicles ({vehicles.length})</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.licensePlate || v.id}
                </option>
              ))}
            </select>
          </div>

          {/* Supply Name Filter */}
          <div className="flex items-center gap-1.5">
            <Building className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={selectedSupplyName}
              onChange={(e) => setSelectedSupplyName(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 text-slate-700 font-medium"
            >
              <option value="ALL">All Supply / Stations ({supplyOptions.length})</option>
              {supplyOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Date to Date Controls Strip */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs">
              <span className="text-slate-500 font-semibold text-[10px] uppercase">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-transparent text-slate-800 text-xs focus:outline-none font-medium"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs">
              <span className="text-slate-500 font-semibold text-[10px] uppercase">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-transparent text-slate-800 text-xs focus:outline-none font-medium"
              />
            </div>

            <button
              type="button"
              onClick={setTodayFilter}
              className="px-2.5 py-1 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg"
            >
              Today
            </button>

            {(fromDate || toDate || filterVehicle !== 'ALL' || selectedSupplyName !== 'ALL' || selectedMonth !== 'ALL' || searchQuery) && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Status Filter Buttons */}
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
              <button
                type="button"
                onClick={() => setSelectedStatus('ALL')}
                className={`px-2.5 py-1 rounded font-semibold ${
                  selectedStatus === 'ALL' ? 'bg-white shadow-2xs text-slate-900 font-bold' : 'text-slate-600'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setSelectedStatus('Draft')}
                className={`px-2.5 py-1 rounded font-semibold ${
                  selectedStatus === 'Draft' ? 'bg-amber-100 text-amber-900 font-bold' : 'text-slate-600'
                }`}
              >
                Pending
              </button>
              <button
                type="button"
                onClick={() => setSelectedStatus('Approved')}
                className={`px-2.5 py-1 rounded font-semibold ${
                  selectedStatus === 'Approved' ? 'bg-emerald-100 text-emerald-900 font-bold' : 'text-slate-600'
                }`}
              >
                Approved
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              icon={Printer}
              onClick={() => window.print()}
              className="text-xs h-7 px-2.5"
            >
              Print
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={Download}
              onClick={() => handleDownloadCsv(tab)}
              className="text-xs h-7 px-2.5"
            >
              CSV
            </Button>
          </div>
        </div>
      </div>

      {/* 4. TAB 1: FUEL PURCHASE REPORT */}
      {tab === 'purchase' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-blue-900" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Fuel Purchase Inward Report ({filteredPurchases.length} Records)
              </h3>
            </div>
            <span className="text-xs font-mono font-bold text-blue-900">
              Total Purchase: {purchaseTotalLitres.toFixed(1)} L • ₹ {purchaseTotalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase">
                  <th className="py-3 px-3 text-center w-12 font-mono">Sl No</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Supply Name</th>
                  <th className="py-3 px-4">Vehicle Number</th>
                  <th className="py-3 px-4 text-right">Qnt (L)</th>
                  <th className="py-3 px-4 text-right">Rate (₹)</th>
                  <th className="py-3 px-4 text-right">Amount (₹)</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right print:hidden">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {filteredPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No fuel purchase records found matching criteria. Click &quot;+ Log Fuel Purchase&quot; to add.
                    </td>
                  </tr>
                ) : (
                  filteredPurchases.map((l, idx) => {
                    const amount = l.totalCost || l.quantityLitres * l.ratePerLitre;
                    const isDraft = l.approvalStatus === 'Draft';
                    return (
                      <tr
                        key={l.id}
                        onClick={() => onSelectLog(l)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3 text-center font-mono text-slate-500 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4 font-mono font-medium">{formatDate(l.fuelDate)}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {l.fuelStation || l.fuelSource || 'Direct Tanker Inward'}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-blue-900">
                          {formatVehicleDisplay(l.vehicle)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          {l.quantityLitres.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          ₹{l.ratePerLitre.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-blue-900">
                          ₹{amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isDraft ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                              <Clock className="w-3 h-3" />
                              Pending
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              Approved
                            </span>
                          )}
                        </td>
                        <td
                          className="py-3 px-4 text-right print:hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isDraft && allowApprove && (
                            <button
                              type="button"
                              onClick={() => onApproveLog(l)}
                              className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs"
                            >
                              <Check className="w-3 h-3" />
                              Approve
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredPurchases.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                  <tr>
                    <td colSpan={4} className="py-3 px-4 uppercase text-slate-700">
                      TOTAL FUEL PURCHASE ({filteredPurchases.length} RECORDS)
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-blue-900">
                      {purchaseTotalLitres.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600">
                      ₹{purchaseAvgRate.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-blue-900">
                      ₹{purchaseTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* 5. TAB 2: FUEL SALE REPORT */}
      {tab === 'sale' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-indigo-900" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Fuel Sale & Dispensation Report ({filteredSales.length} Records)
              </h3>
            </div>
            <span className="text-xs font-mono font-bold text-indigo-900">
              Total Sale: {saleTotalLitres.toFixed(1)} L • ₹ {saleTotalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase">
                  <th className="py-3 px-3 text-center w-12 font-mono">Sl No</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Supply / Station Name</th>
                  <th className="py-3 px-4">Vehicle Number</th>
                  <th className="py-3 px-4 text-right">Qnt (L)</th>
                  <th className="py-3 px-4 text-right">Rate (₹)</th>
                  <th className="py-3 px-4 text-right">Amount (₹)</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right print:hidden">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No fuel sale / dispensation records found matching criteria. Click &quot;+ Log Fuel Dispensation&quot; to add.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((l, idx) => {
                    const amount = l.totalCost || l.quantityLitres * l.ratePerLitre;
                    const isDraft = l.approvalStatus === 'Draft';
                    return (
                      <tr
                        key={l.id}
                        onClick={() => onSelectLog(l)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3 text-center font-mono text-slate-500 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4 font-mono font-medium">{formatDate(l.fuelDate)}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {l.fuelStation || l.fuelSource || 'Site Bowser Dispenser'}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-blue-900">
                          {formatVehicleDisplay(l.vehicle)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          {l.quantityLitres.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          ₹{l.ratePerLitre.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-indigo-900">
                          ₹{amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isDraft ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                              <Clock className="w-3 h-3" />
                              Pending
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              Approved
                            </span>
                          )}
                        </td>
                        <td
                          className="py-3 px-4 text-right print:hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isDraft && allowApprove && (
                            <button
                              type="button"
                              onClick={() => onApproveLog(l)}
                              className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs"
                            >
                              <Check className="w-3 h-3" />
                              Approve
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredSales.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                  <tr>
                    <td colSpan={4} className="py-3 px-4 uppercase text-slate-700">
                      TOTAL FUEL SALE / DISPENSED ({filteredSales.length} RECORDS)
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-900">
                      {saleTotalLitres.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600">
                      ₹{saleAvgRate.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-900">
                      ₹{saleTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* 6. TAB 3: CONSOLIDATED PURCHASE & SALE STOCK BALANCING LEDGER */}
      {tab === 'ledger' && (() => {
        const purchaseVehicleIds = Array.from(
          new Set(
            logs
              .filter((l) => isFuelPurchase(l) && l.vehicle)
              .map((l) => String(l.vehicle))
          )
        ).sort();

        const bowserCards = purchaseVehicleIds.map((vId) => {
          const vNorm = normalizePlate(vId);
          const pLogs = logs.filter((l) => isFuelPurchase(l) && normalizePlate(l.vehicle) === vNorm);
          const sLogs = logs.filter(
            (l) =>
              !isFuelPurchase(l) &&
              (normalizePlate(l.fuelStation) === vNorm || normalizePlate(l.vehicle) === vNorm)
          );
          const pQty = pLogs.reduce((acc, l) => acc + (l.quantityLitres || 0), 0);
          const sQty = sLogs.reduce((acc, l) => acc + (l.quantityLitres || 0), 0);
          const allTx = [
            ...pLogs.map((l) => ({ ...l, txType: 'PURCHASE' as const })),
            ...sLogs.map((l) => ({ ...l, txType: 'SALE' as const })),
          ].sort((a, b) => (b.fuelDate || '').localeCompare(a.fuelDate || ''));

          return {
            vehicleId: vId,
            purchaseQty: pQty,
            saleQty: sQty,
            balanceQty: pQty - sQty,
            transactions: allTx,
          };
        });

        const activeBowser =
          bowserCards.find((b) => b.vehicleId === selectedBowserVehicle) || bowserCards[0] || null;

        return (
        <div className="space-y-4">
          {bowserCards.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-900" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Vehicle-Wise Fuel Purchase &amp; Sale Details
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500 font-medium">
                  Select a vehicle to view date-wise purchase &amp; sale transactions
                </span>
              </div>

              <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 border-b border-slate-100">
                {bowserCards.map((b) => {
                  const isSelected = activeBowser?.vehicleId === b.vehicleId;
                  return (
                    <button
                      key={b.vehicleId}
                      type="button"
                      onClick={() => setSelectedBowserVehicle(b.vehicleId)}
                      className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-blue-900 bg-blue-50/60 ring-1 ring-blue-900/20'
                          : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-extrabold text-slate-900">{b.vehicleId}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            b.balanceQty >= 0
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          Bal: {b.balanceQty.toLocaleString('en-IN')} L
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="text-slate-600">
                          Purchased: <span className="font-bold text-slate-900">{b.purchaseQty.toLocaleString('en-IN')} L</span>
                        </div>
                        <div className="text-slate-600 text-right">
                          Sold: <span className="font-bold text-slate-900">{b.saleQty.toLocaleString('en-IN')} L</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeBowser && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100/80 text-slate-700 font-bold text-[11px] uppercase">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Type</th>
                        <th className="py-2.5 px-4">Dispensed To / Source</th>
                        <th className="py-2.5 px-4 text-right">Litres</th>
                        <th className="py-2.5 px-4 text-right">Rate (₹)</th>
                        <th className="py-2.5 px-4 text-right">Amount (₹)</th>
                        <th className="py-2.5 px-4">Status</th>
                        {allowApprove && <th className="py-2.5 px-4 text-right print:hidden">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeBowser.transactions.map((tx) => (
                        <tr key={`${tx.txType}-${tx.id}`} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono text-slate-700">{tx.fuelDate}</td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                tx.txType === 'PURCHASE'
                                  ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {tx.txType}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {tx.txType === 'SALE'
                              ? tx.vehicle || '—'
                              : tx.fuelStation || 'Fuel Purchase'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                            {(tx.quantityLitres || 0).toLocaleString('en-IN')} L
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-700">
                            ₹{(tx.ratePerLitre || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                            ₹{(tx.totalCost || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{tx.approvalStatus}</td>
                          {allowApprove && (
                            <td className="py-2.5 px-4 text-right print:hidden">
                              {tx.approvalStatus === 'Draft' && (
                                <button
                                  type="button"
                                  onClick={() => onApproveLog(tx)}
                                  className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs"
                                >
                                  <Check className="w-3 h-3" />
                                  Approve
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-blue-900" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Fuel Inward vs Outward Balancing Ledger
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  icon={Printer}
                  onClick={() => window.print()}
                  className="text-xs h-7 px-2.5 print:hidden"
                >
                  Print Report
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100/80 text-slate-700 font-bold text-[11px] uppercase">
                    <th className="py-3 px-3 text-center w-12 font-mono">Sl No</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Transaction Details</th>
                    <th className="py-3 px-4">Vehicle / Bowser</th>
                    <th className="py-3 px-4 text-right bg-blue-50/50">Purchase Qnt (L)</th>
                    <th className="py-3 px-4 text-right bg-blue-50/50">Purchase Amt (₹)</th>
                    <th className="py-3 px-4 text-right bg-indigo-50/50">Sale Qnt (L)</th>
                    <th className="py-3 px-4 text-right bg-indigo-50/50">Sale Amt (₹)</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {filteredPurchases.length === 0 && filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        No transactions recorded for the selected period.
                      </td>
                    </tr>
                  ) : (
                    // Interleave and sort all transactions chronologically descending
                    [
                      ...filteredPurchases.map((l) => ({ ...l, isP: true })),
                      ...filteredSales.map((l) => ({ ...l, isP: false })),
                    ]
                      .sort((a, b) => (b.fuelDate || '').localeCompare(a.fuelDate || ''))
                      .map((l, idx) => {
                        const amount = l.totalCost || l.quantityLitres * l.ratePerLitre;
                        return (
                          <tr
                            key={l.id}
                            onClick={() => onSelectLog(l)}
                            className="hover:bg-slate-50 cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-semibold">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-4 font-mono font-medium">{formatDate(l.fuelDate)}</td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  l.isP ? 'text-blue-900' : 'text-indigo-900'
                                }`}
                              >
                                {l.isP ? <ShoppingCart className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                {l.isP ? 'PURCHASE' : 'SALE'}: {l.fuelStation || l.fuelSource}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-800">
                              {formatVehicleDisplay(l.vehicle)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold text-blue-900 bg-blue-50/20">
                              {l.isP ? `${l.quantityLitres.toFixed(1)} L` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-blue-900 bg-blue-50/20">
                              {l.isP ? `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold text-indigo-900 bg-indigo-50/20">
                              {!l.isP ? `${l.quantityLitres.toFixed(1)} L` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-indigo-900 bg-indigo-50/20">
                              {!l.isP ? `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              {l.approvalStatus === 'Draft' ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                                  Pending
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                  Approved
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                  <tr>
                    <td colSpan={3} className="py-3 px-4 uppercase text-slate-700">
                      TOTALS & NET BALANCE STOCK
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                      {purchaseTotalLitres.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                      ₹{purchaseTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                      {saleTotalLitres.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                      ₹{saleTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td></td>
                  </tr>
                  <tr className="border-t border-slate-200 bg-slate-200/80 text-sm">
                    <td colSpan={3} className="py-3 px-4 uppercase text-slate-900 font-bold">
                      NET STOCK BALANCE (PURCHASE - SALE):
                    </td>
                    <td
                      colSpan={2}
                      className={`py-3 px-4 font-mono font-bold text-right ${
                        balanceLitres >= 0 ? 'text-emerald-900' : 'text-rose-900'
                      }`}
                    >
                      {balanceLitres.toLocaleString('en-IN', { minimumFractionDigits: 1 })} Litres
                    </td>
                    <td
                      colSpan={2}
                      className={`py-3 px-4 font-mono font-bold text-right ${
                        balanceAmount >= 0 ? 'text-emerald-900' : 'text-rose-900'
                      }`}
                    >
                      ₹ {balanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      );
      })()}

      {/* 7. TAB 4: VEHICLE-CENTRIC SUMMARY WITH DRILL-DOWN */}
      {tab === 'vehicle' && (
        <div className="space-y-4">
          {/* Level 1: Vehicle Summary Table */}
          {!selectedVehicle && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-900" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Vehicle-wise Fuel Summary ({vehicleSummary.length} Vehicles)
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Printer}
                    onClick={() => window.print()}
                    className="text-xs h-7 px-2.5 print:hidden"
                  >
                    Print
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Download}
                    onClick={() => handleDownloadCsv('vehicle')}
                    className="text-xs h-7 px-2.5 print:hidden"
                  >
                    CSV
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase">
                      <th className="py-3 px-3 text-center w-12 font-mono">Sl No</th>
                      <th className="py-3 px-4">Vehicle</th>
                      <th className="py-3 px-4 text-right bg-blue-50/50">Purchase Qty (L)</th>
                      <th className="py-3 px-4 text-right bg-blue-50/50">Purchase Amt (₹)</th>
                      <th className="py-3 px-4 text-center bg-blue-50/50">Logs</th>
                      <th className="py-3 px-4 text-right bg-indigo-50/50">Sale Qty (L)</th>
                      <th className="py-3 px-4 text-right bg-indigo-50/50">Sale Amt (₹)</th>
                      <th className="py-3 px-4 text-center bg-indigo-50/50">Logs</th>
                      <th className="py-3 px-4 text-right bg-emerald-50/50">Net Qty (L)</th>
                      <th className="py-3 px-4 text-right bg-emerald-50/50">Net Amt (₹)</th>
                      <th className="py-3 px-4 text-center print:hidden">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {vehicleSummary.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-12 text-center text-slate-400">
                          No vehicle fuel records found.
                        </td>
                      </tr>
                    ) : (
                      vehicleSummary.map((v, idx) => {
                        const netQty = v.purchaseQty - v.saleQty;
                        const netAmt = v.purchaseCost - v.saleCost;
                        return (
                          <tr
                            key={v.vehicle || idx}
                            onClick={() => setSelectedVehicle(v.vehicle)}
                            className="hover:bg-emerald-50 cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-3 text-center font-mono text-slate-500 font-semibold">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4 font-mono font-bold text-emerald-900">
                              {formatVehicleDisplay(v.vehicle)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-blue-900 bg-blue-50/20">
                              {v.purchaseQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-blue-900 bg-blue-50/20">
                              ₹{v.purchaseCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-blue-700 bg-blue-50/20">
                              {v.purchaseCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-indigo-900 bg-indigo-50/20">
                              {v.saleQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-indigo-900 bg-indigo-50/20">
                              ₹{v.saleCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-indigo-700 bg-indigo-50/20">
                              {v.saleCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold bg-emerald-50/20" style={{ color: netQty >= 0 ? 'rgb(6, 95, 70)' : 'rgb(153, 27, 27)' }}>
                              {netQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold bg-emerald-50/20" style={{ color: netAmt >= 0 ? 'rgb(6, 95, 70)' : 'rgb(153, 27, 27)' }}>
                              ₹{netAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-4 text-center print:hidden">
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setSelectedVehicle(v.vehicle); }}
                                className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs"
                              >
                                <Eye className="w-3 h-3" />
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {vehicleSummary.length > 0 && (
                    <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                      <tr>
                        <td colSpan={2} className="py-3 px-4 uppercase text-slate-700">
                          GRAND TOTALS
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                          {vehicleSummary.reduce((s, v) => s + v.purchaseQty, 0).toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                          ₹{vehicleSummary.reduce((s, v) => s + v.purchaseCost, 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-blue-700 bg-blue-100/50">
                          {vehicleSummary.reduce((s, v) => s + v.purchaseCount, 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                          {vehicleSummary.reduce((s, v) => s + v.saleQty, 0).toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                          ₹{vehicleSummary.reduce((s, v) => s + v.saleCost, 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-indigo-700 bg-indigo-100/50">
                          {vehicleSummary.reduce((s, v) => s + v.saleCount, 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-900 bg-emerald-100/50">
                          {vehicleSummary.reduce((s, v) => s + v.purchaseQty - v.saleQty, 0).toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-900 bg-emerald-100/50">
                          ₹{vehicleSummary.reduce((s, v) => s + v.purchaseCost - v.saleCost, 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* Level 2: Date-wise Summary for Selected Vehicle */}
          {selectedVehicle && !detailViewDate && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedVehicle(null)}
                    className="p-1.5 rounded-lg hover:bg-emerald-100 transition-colors"
                    aria-label="Back to vehicle list"
                  >
                    <RotateCcw className="w-4 h-4 text-emerald-700" />
                  </button>
                  <Truck className="w-4 h-4 text-emerald-900" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                    {formatVehicleDisplay(selectedVehicle)} — Date-wise Summary
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Printer}
                    onClick={() => window.print()}
                    className="text-xs h-7 px-2.5 print:hidden"
                  >
                    Print
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Download}
                    onClick={() => handleDownloadCsv('vehicle-date')}
                    className="text-xs h-7 px-2.5 print:hidden"
                  >
                    CSV
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase">
                      <th className="py-3 px-3 text-center w-12 font-mono">Sl No</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4 text-right bg-blue-50/50">Purchase Qty (L)</th>
                      <th className="py-3 px-4 text-right bg-blue-50/50">Purchase Amt (₹)</th>
                      <th className="py-3 px-4 text-center bg-blue-50/50">Logs</th>
                      <th className="py-3 px-4 text-right bg-indigo-50/50">Sale Qty (L)</th>
                      <th className="py-3 px-4 text-right bg-indigo-50/50">Sale Amt (₹)</th>
                      <th className="py-3 px-4 text-center bg-indigo-50/50">Logs</th>
                      <th className="py-3 px-4 text-right bg-emerald-50/50">Net Qty (L)</th>
                      <th className="py-3 px-4 text-right bg-emerald-50/50">Net Amt (₹)</th>
                      <th className="py-3 px-4 text-center print:hidden">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {(() => {
                      const dateSummary = getVehicleDateSummary(selectedVehicle || '');
                      return dateSummary.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="py-12 text-center text-slate-400">
                            No transactions for this vehicle.
                          </td>
                        </tr>
                      ) : (
                        dateSummary.map((d, idx) => {
                          const netQty = d.purchaseQty - d.saleQty;
                          const netAmt = d.purchaseCost - d.saleCost;
                          return (
                            <tr
                              key={d.date}
                              onClick={() => setDetailViewDate(d.date)}
                              className="hover:bg-emerald-50 cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-3 text-center font-mono text-slate-500 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4 font-mono font-medium">{formatDate(d.date)}</td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-blue-900 bg-blue-50/20">
                                {d.purchaseQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-blue-900 bg-blue-50/20">
                                ₹{d.purchaseCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 px-4 text-center font-mono text-blue-700 bg-blue-50/20">
                                {d.purchaseCount}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-indigo-900 bg-indigo-50/20">
                                {d.saleQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-indigo-900 bg-indigo-50/20">
                                ₹{d.saleCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 px-4 text-center font-mono text-indigo-700 bg-indigo-50/20">
                                {d.saleCount}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold bg-emerald-50/20" style={{ color: netQty >= 0 ? 'rgb(6, 95, 70)' : 'rgb(153, 27, 27)' }}>
                                {netQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold bg-emerald-50/20" style={{ color: netAmt >= 0 ? 'rgb(6, 95, 70)' : 'rgb(153, 27, 27)' }}>
                                ₹{netAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 px-4 text-center print:hidden">
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setDetailViewDate(d.date); }}
                                  className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs"
                                >
                                  <Eye className="w-3 h-3" />
                                  View
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      );
                    })()}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                    <tr>
                      <td colSpan={2} className="py-3 px-4 uppercase text-slate-700">
                        TOTALS
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                        {(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.purchaseQty, 0))().toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                        ₹{(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.purchaseCost, 0))().toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-blue-700 bg-blue-100/50">
                        {(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.purchaseCount, 0))()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                        {(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.saleQty, 0))().toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                        ₹{(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.saleCost, 0))().toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-indigo-700 bg-indigo-100/50">
                        {(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.saleCount, 0))()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-900 bg-emerald-100/50">
                        {(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.purchaseQty - d.saleQty, 0))().toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-900 bg-emerald-100/50">
                        ₹{(() => getVehicleDateSummary(selectedVehicle || '').reduce((s, d) => s + d.purchaseCost - d.saleCost, 0))().toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Level 3: Transaction Detail for Selected Date */}
          {selectedVehicle && detailViewDate && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedVehicle(null)}
                    className="p-1.5 rounded-lg hover:bg-emerald-100 transition-colors"
                    aria-label="Back to vehicle list"
                  >
                    <RotateCcw className="w-4 h-4 text-emerald-700" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailViewDate(null)}
                    className="p-1.5 rounded-lg hover:bg-emerald-100 transition-colors"
                    aria-label="Back to date summary"
                  >
                    <RotateCcw className="w-4 h-4 text-emerald-700" />
                  </button>
                  <Truck className="w-4 h-4 text-emerald-900" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                    {formatVehicleDisplay(selectedVehicle)} — {formatDate(detailViewDate)}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Printer}
                    onClick={() => window.print()}
                    className="text-xs h-7 px-2.5 print:hidden"
                  >
                    Print
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Download}
                    onClick={() => handleDownloadCsv('vehicle-detail')}
                    className="text-xs h-7 px-2.5 print:hidden"
                  >
                    CSV
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/75 text-slate-600 font-semibold uppercase">
                      <th className="py-3 px-3 text-center w-12 font-mono">Sl No</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Supply / Station</th>
                      <th className="py-3 px-4 text-right">Qty (L)</th>
                      <th className="py-3 px-4 text-right">Rate (₹)</th>
                      <th className="py-3 px-4 text-right">Amount (₹)</th>
                      <th className="py-3 px-4 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {(() => {
                      const transactions = getVehicleDateTransactions(selectedVehicle || '', detailViewDate || '');
                      return transactions.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-slate-400">
                            No transactions for this date.
                          </td>
                        </tr>
                      ) : (
                        transactions.map((l, idx) => {
                          const amount = l.totalCost || l.quantityLitres * l.ratePerLitre;
                          const isPurchase = isFuelPurchase(l);
                          const isDraft = l.approvalStatus === 'Draft';
                          return (
                            <tr
                              key={l.id}
                              onClick={() => onSelectLog(l)}
                              className="hover:bg-slate-50 cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-3 text-center font-mono text-slate-500 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4">
                                <span className={`inline-flex items-center gap-1 font-semibold ${isPurchase ? 'text-blue-900' : 'text-indigo-900'}`}>
                                  {isPurchase ? <ShoppingCart className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                  {isPurchase ? 'PURCHASE' : 'SALE'}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                {l.fuelStation || l.fuelSource || (isPurchase ? 'Direct Tanker Inward' : 'Site Bowser Dispenser')}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                                {l.quantityLitres.toLocaleString('en-IN', { minimumFractionDigits: 2 })} L
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-slate-600">
                                ₹{l.ratePerLitre.toFixed(2)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold" style={{ color: isPurchase ? 'rgb(30, 66, 159)' : 'rgb(49, 46, 129)' }}>
                                ₹{amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 px-4 text-center">
                                {isDraft ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                    <Clock className="w-3 h-3" />
                                    Pending
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Approved
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      );
                    })()}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-bold text-xs text-slate-900">
                    {(() => {
                      const transactions = getVehicleDateTransactions(selectedVehicle || '', detailViewDate || '');
                      const purchaseTxns = transactions.filter(isFuelPurchase);
                      const saleTxns = transactions.filter((l) => !isFuelPurchase(l));
                      const purchaseTotal = purchaseTxns.reduce((s, l) => s + (l.totalCost || l.quantityLitres * l.ratePerLitre || 0), 0);
                      const saleTotal = saleTxns.reduce((s, l) => s + (l.totalCost || l.quantityLitres * l.ratePerLitre || 0), 0);
                      const purchaseQty = purchaseTxns.reduce((s, l) => s + (l.quantityLitres || 0), 0);
                      const saleQty = saleTxns.reduce((s, l) => s + (l.quantityLitres || 0), 0);
                      return (
                        <>
                          <tr>
                            <td colSpan={3} className="py-3 px-4 uppercase text-slate-700">
                              TOTAL PURCHASE ({purchaseTxns.length} LOGS)
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                              {purchaseQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                            </td>
                            <td></td>
                            <td className="py-3 px-4 text-right font-mono text-blue-900 bg-blue-100/50">
                              ₹{purchaseTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td></td>
                          </tr>
                          <tr>
                            <td colSpan={3} className="py-3 px-4 uppercase text-slate-700">
                              TOTAL SALE ({saleTxns.length} LOGS)
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                              {saleQty.toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                            </td>
                            <td></td>
                            <td className="py-3 px-4 text-right font-mono text-indigo-900 bg-indigo-100/50">
                              ₹{saleTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td></td>
                          </tr>
                          <tr className="border-t border-slate-200 bg-slate-200/80 text-sm">
                            <td colSpan={3} className="py-3 px-4 uppercase text-slate-900 font-bold">
                              NET ({purchaseQty - saleQty >= 0 ? 'SURPLUS' : 'DEFICIT'})
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold" style={{ color: purchaseQty - saleQty >= 0 ? 'rgb(6, 95, 70)' : 'rgb(153, 27, 27)' }}>
                              {(purchaseQty - saleQty).toLocaleString('en-IN', { minimumFractionDigits: 1 })} L
                            </td>
                            <td></td>
                            <td className="py-3 px-4 text-right font-mono font-bold" style={{ color: purchaseTotal - saleTotal >= 0 ? 'rgb(6, 95, 70)' : 'rgb(153, 27, 27)' }}>
                              ₹{(purchaseTotal - saleTotal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td></td>
                          </tr>
                        </>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
