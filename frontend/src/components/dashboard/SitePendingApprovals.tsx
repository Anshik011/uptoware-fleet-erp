'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { ApprovalItem } from '@/types/fleet';
import { useAuth } from '@/context/AuthContext';
import { useMine } from '@/context/MineContext';
import {
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  MapPin,
  Loader2,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';

interface SitePendingApprovalsProps {
  onActionComplete?: () => void;
}

function getCategoryLabel(item: ApprovalItem): { label: string; badgeClass: string } {
  if (item.doctype === 'Purchase Order') {
    const pType = String(item.details?.procurementType || '').toLowerCase();
    if (pType.includes('service') || item.id.includes('/SVO/')) {
      return { label: 'Service Order', badgeClass: 'bg-purple-100 text-purple-800 border-purple-200' };
    }
    return { label: 'Parts Purchase', badgeClass: 'bg-blue-100 text-blue-800 border-blue-200' };
  }
  if (item.doctype === 'Sales Invoice') {
    return { label: 'Parts Sale', badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
  }
  if (item.doctype === 'Fuel Log') {
    const fType = String(item.details?.fuelType || '');
    if (fType === 'Fuel Purchase' || item.title.startsWith('Fuel Purchase')) {
      return { label: 'Fuel Purchase', badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200' };
    }
    return { label: 'Fuel Sale', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' };
  }
  if (item.doctype === 'Vehicle Breakdown') {
    return { label: 'Service / Breakdown', badgeClass: 'bg-orange-100 text-orange-800 border-orange-200' };
  }
  if (item.doctype === 'Mining Trip') {
    return { label: 'Mining Trip', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  }
  if (item.doctype === 'Operational Expense') {
    return { label: 'Expense', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' };
  }
  return { label: item.doctype, badgeClass: 'bg-slate-100 text-slate-800 border-slate-200' };
}

export function SitePendingApprovals({ onActionComplete }: SitePendingApprovalsProps) {
  const { hasRole } = useAuth();
  const { currentMine } = useMine();
  const canApprove = hasRole(['Administrator', 'Fleet Manager', 'Accountant']);

  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    if (!canApprove) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/approvals', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load pending approvals.');
      }
      setItems(json.items || []);
    } catch (err: any) {
      setError(err.message || 'Error loading pending approvals.');
    } finally {
      setIsLoading(false);
    }
  }, [canApprove]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  const handleAction = async (item: ApprovalItem, action: 'Approve' | 'Reject') => {
    let rejectionReason = '';
    if (action === 'Reject') {
      const input = window.prompt(`Enter rejection reason for ${item.id}:`);
      if (!input || !input.trim()) return;
      rejectionReason = input.trim();
    }

    setProcessingId(item.id);
    setActionMsg(null);
    setError(null);
    try {
      const res = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doctype: item.doctype,
          id: item.id,
          action,
          rejectionReason: rejectionReason || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to ${action.toLowerCase()} ${item.id}`);
      }
      setActionMsg(`${item.id} ${action === 'Approve' ? 'approved' : 'rejected'} successfully.`);
      await loadPending();
      onActionComplete?.();
    } catch (err: any) {
      setError(err.message || `Error executing ${action}`);
    } finally {
      setProcessingId(null);
    }
  };

  const siteGroups = useMemo(() => {
    const filtered =
      currentMine && currentMine !== 'ALL' && currentMine !== 'UNASSIGNED'
        ? items.filter((i) => i.mineSite === currentMine)
        : items;

    const groups = new Map<string, ApprovalItem[]>();
    for (const item of filtered) {
      const siteKey = item.mineSite || 'Unassigned / General';
      if (!groups.has(siteKey)) groups.set(siteKey, []);
      groups.get(siteKey)!.push(item);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [items, currentMine]);

  if (!canApprove) return null;

  const totalPendingCount = siteGroups.reduce((sum, [, list]) => sum + list.length, 0);

  return (
    <section
      aria-label="Site-Wise Pending Approvals"
      className="mb-6 bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <span>Site-Wise Pending Verifications &amp; Approvals</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                {totalPendingCount} Pending
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Verify and approve Spare Parts Purchase, Parts Sale, Fuel Purchase/Sale, Service Orders, and Trips per mine site
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadPending}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {actionMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
          <span>Loading site-wise approval queue...</span>
        </div>
      ) : siteGroups.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
          All entries are verified and approved. No pending items in queue.
        </div>
      ) : (
        <div className="space-y-5">
          {siteGroups.map(([siteName, siteItems]) => (
            <div key={siteName} className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-900" />
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    {siteName}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-amber-900 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                  {siteItems.length} Pending
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-3 text-left">Category</th>
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-left">Ref No</th>
                      <th className="py-2 px-3 text-left">Details / Vehicle / Party</th>
                      <th className="py-2 px-3 text-right">Amount / Qty</th>
                      <th className="py-2 px-3 text-left">Submitted By</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {siteItems.map((item) => {
                      const cat = getCategoryLabel(item);
                      const dateStr = (item.submissionDate || '').split(' ')[0].split('T')[0];
                      const isBusy = processingId === item.id;
                      return (
                        <tr key={`${item.doctype}-${item.id}`} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${cat.badgeClass}`}
                            >
                              {cat.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {dateStr || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-blue-900 whitespace-nowrap">
                            {item.id}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 font-medium">
                            <div>{item.title}</div>
                            {item.vehicle && (
                              <div className="text-[10px] text-slate-500 font-mono">
                                Vehicle: {item.vehicle}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            {item.amount != null && item.amount > 0
                              ? `₹${item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : item.quantity != null
                              ? `${item.quantity}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{item.submitter}</td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction(item, 'Approve')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-[11px] font-semibold"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction(item, 'Reject')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-700 text-[11px] font-semibold"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
