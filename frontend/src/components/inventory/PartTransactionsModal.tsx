'use client';

import React, { useEffect, useState } from 'react';
import { X, Package, ArrowDownLeft, ArrowUpRight, Loader2, AlertCircle } from 'lucide-react';
import { useMine } from '@/context/MineContext';

interface PurchaseTx {
  date: string;
  refNo: string;
  partyName: string;
  qty: number;
  rate: number;
  amount: number;
  status: string;
  mineSite: string;
}

interface SaleTx {
  date: string;
  refNo: string;
  vehicle: string;
  qty: number;
  rate: number;
  amount: number;
  status: string;
  mineSite: string;
  source: string;
}

interface PartTransactionsModalProps {
  item: { itemCode: string; itemName: string; stockUom?: string } | null;
  onClose: () => void;
}

export function PartTransactionsModal({ item, onClose }: PartTransactionsModalProps) {
  const { currentMine } = useMine();
  const [purchases, setPurchases] = useState<PurchaseTx[]>([]);
  const [sales, setSales] = useState<SaleTx[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    let active = true;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ itemCode: item!.itemCode });
        if (currentMine && currentMine !== 'ALL' && currentMine !== 'UNASSIGNED') {
          params.set('mine_site', currentMine);
        }
        const res = await fetch(`/api/inventory/part-history?${params.toString()}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Failed to load part transactions');
        }
        if (active) {
          setPurchases(json.purchases || []);
          setSales(json.sales || []);
        }
      } catch (err: any) {
        if (active) setError(err.message || 'Error loading part transactions');
      } finally {
        if (active) setIsLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [item, currentMine]);

  if (!item) return null;

  const totalPurchasedQty = purchases.reduce((s, p) => s + p.qty, 0);
  const totalSoldQty = sales.reduce((s, x) => s + x.qty, 0);
  const uom = item.stockUom || 'Nos';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{item.itemName}</h2>
              <p className="text-xs text-slate-500 font-mono">
                {item.itemCode} · Purchase &amp; Vehicle Issue History
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
              <span>Loading part transaction history...</span>
            </div>
          ) : error ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <>
              {/* Summary Row */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-blue-800">Total Purchased (Inward)</div>
                    <div className="text-xl font-bold font-mono text-blue-950 mt-0.5">
                      +{totalPurchasedQty} {uom}
                    </div>
                  </div>
                  <ArrowDownLeft className="w-6 h-6 text-blue-700" />
                </div>
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-rose-800">Total Sold / Issued (Outward)</div>
                    <div className="text-xl font-bold font-mono text-rose-950 mt-0.5">
                      -{totalSoldQty} {uom}
                    </div>
                  </div>
                  <ArrowUpRight className="w-6 h-6 text-rose-700" />
                </div>
              </div>

              {/* Purchases Table */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 flex items-center gap-1.5">
                  <ArrowDownLeft className="w-4 h-4 text-blue-700" />
                  Purchased From Party / Supplier ({purchases.length})
                </h3>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Date</th>
                        <th className="py-2.5 px-3 text-left">PO No</th>
                        <th className="py-2.5 px-3 text-left">Party / Supplier Name</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchases.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            No purchase transactions recorded for this part.
                          </td>
                        </tr>
                      ) : (
                        purchases.map((p, i) => (
                          <tr key={`${p.refNo}-${i}`} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono text-slate-600">{p.date || '—'}</td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-blue-900">{p.refNo}</td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">{p.partyName}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-800">+{p.qty}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-600">₹{p.rate.toFixed(2)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              ₹{p.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                                {p.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Sales / Issues Table */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4 text-rose-700" />
                  Sold / Issued To Vehicle ({sales.length})
                </h3>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Date</th>
                        <th className="py-2.5 px-3 text-left">Ref No</th>
                        <th className="py-2.5 px-3 text-left">Vehicle No</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sales.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            No vehicle sales or issues recorded for this part.
                          </td>
                        </tr>
                      ) : (
                        sales.map((s, i) => (
                          <tr key={`${s.refNo}-${i}`} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono text-slate-600">{s.date || '—'}</td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{s.refNo}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{s.vehicle}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">-{s.qty}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-600">₹{s.rate.toFixed(2)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              ₹{s.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                                {s.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
