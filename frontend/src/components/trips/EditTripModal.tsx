'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { MiningTrip, Vehicle, FleetLead } from '@/types/fleet';
import { Button } from '@/components/ui/Button';
import { X, AlertTriangle, Save, Compass } from 'lucide-react';

interface EditTripModalProps {
  trip: MiningTrip | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function EditTripModal({ trip, onClose, onSuccess }: EditTripModalProps) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [leads, setLeads] = useState<FleetLead[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);

  const [dispatchDate, setDispatchDate] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [selectedLead, setSelectedLead] = useState('');
  const [tripCount, setTripCount] = useState('1');
  const [averageTonnage, setAverageTonnage] = useState('');
  const [ratePerTon, setRatePerTon] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trip) return;
    setError(null);
    const rawDate = (trip.dispatchDateTime || '').split(' ')[0].split('T')[0];
    setDispatchDate(rawDate);
    setVehicle(trip.vehicle || '');
    setSelectedLead(trip.lead || trip.destination || '');
    setTripCount(String(trip.tripCount ?? 1));
    setAverageTonnage(trip.averageTonnage != null && trip.averageTonnage > 0 ? String(trip.averageTonnage) : '');
    setRatePerTon(Number(trip.leadRate ?? trip.ratePerTon ?? 0));

    async function loadOptions() {
      setIsLoadingOptions(true);
      try {
        const params = new URLSearchParams();
        if (trip?.mineSite) params.set('mine_site', trip.mineSite);
        const res = await fetch(`/api/trips/options?${params.toString()}`);
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setVehicles(json.data.vehicles || []);
          const loadedLeads: FleetLead[] = json.data.leads || [];
          setLeads(loadedLeads);

          const matchedLead = loadedLeads.find(
            (l) => l.id === trip?.lead || l.leadName === trip?.lead || l.leadName === trip?.destination
          );
          if (matchedLead) {
            setSelectedLead(matchedLead.id || matchedLead.leadName);
            if (matchedLead.leadRate != null) {
              setRatePerTon(Number(matchedLead.leadRate));
            }
          }
        }
      } catch (err) {
        console.warn('Failed to load trip edit options:', err);
      } finally {
        setIsLoadingOptions(false);
      }
    }

    loadOptions();
  }, [trip]);

  const filteredVehicles = useMemo(() => {
    if (!trip?.mineSite) return vehicles;
    const siteMatches = vehicles.filter((v) => !v.customMineSite || v.customMineSite === trip.mineSite);
    return siteMatches.length > 0 ? siteMatches : vehicles;
  }, [vehicles, trip?.mineSite]);

  const filteredLeads = useMemo(() => {
    if (!trip?.mineSite) return leads;
    const siteMatches = leads.filter((l) => !l.mineSite || l.mineSite === trip.mineSite);
    return siteMatches.length > 0 ? siteMatches : leads;
  }, [leads, trip?.mineSite]);

  if (!trip) return null;

  const handleLeadChange = (leadValue: string) => {
    setSelectedLead(leadValue);
    const matched = leads.find((l) => l.id === leadValue || l.leadName === leadValue);
    if (matched && matched.leadRate != null) {
      setRatePerTon(Number(matched.leadRate));
    }
  };

  const numTrips = parseFloat(tripCount) || 0;
  const numAvg = parseFloat(averageTonnage) || 0;
  const calculatedQty = Math.round(numTrips * numAvg * 100) / 100;
  const calculatedAmount = Math.round(calculatedQty * ratePerTon * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!dispatchDate) {
      setError('Date is required.');
      return;
    }
    if (!vehicle) {
      setError('Vehicle No is required.');
      return;
    }
    if (!selectedLead) {
      setError('Lead / Route is required.');
      return;
    }
    if (numTrips <= 0) {
      setError('Trip count must be greater than 0.');
      return;
    }
    if (numAvg < 0) {
      setError('Average tonnage cannot be negative.');
      return;
    }

    const matchedLead = leads.find((l) => l.id === selectedLead || l.leadName === selectedLead);

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/trips/${encodeURIComponent(trip.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dispatchDate,
          vehicle,
          lead: matchedLead?.leadName || matchedLead?.id || selectedLead,
          leadKm: matchedLead?.leadKm,
          leadRate: ratePerTon,
          ratePerTon,
          tripCount: numTrips,
          averageTonnage: numAvg,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update trip.');
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error updating trip.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/75">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Edit Trip Entry</h2>
              <p className="text-xs text-slate-500 font-mono">{trip.id}</p>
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Date *
              </label>
              <input
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-mono focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Vehicle No *
              </label>
              <select
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                required
                disabled={isLoadingOptions}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
              >
                {vehicle && !filteredVehicles.some((v) => v.licensePlate === vehicle || v.id === vehicle) && (
                  <option value={vehicle}>{vehicle}</option>
                )}
                {filteredVehicles.map((v) => (
                  <option key={v.id} value={v.licensePlate || v.id}>
                    {v.licensePlate || v.id}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Lead / Route *
            </label>
            <select
              value={selectedLead}
              onChange={(e) => handleLeadChange(e.target.value)}
              required
              disabled={isLoadingOptions}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            >
              {selectedLead && !filteredLeads.some((l) => l.id === selectedLead || l.leadName === selectedLead) && (
                <option value={selectedLead}>{selectedLead}</option>
              )}
              {filteredLeads.map((l) => (
                <option key={l.id} value={l.id || l.leadName}>
                  {l.leadName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Trip *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={tripCount}
                onChange={(e) => setTripCount(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-mono text-right focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Avg (T / Trip)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={averageTonnage}
                onChange={(e) => setAverageTonnage(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-mono text-right focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Qnt (MT)
              </label>
              <div className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-900 text-right">
                {calculatedQty.toFixed(2)} MT
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Rate (₹/T)
              </label>
              <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-semibold text-slate-700 text-right">
                ₹{ratePerTon.toFixed(2)}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Amount (₹)
              </label>
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-mono font-bold text-emerald-800 text-right">
                ₹{calculatedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" icon={Save} isLoading={isSubmitting}>
              Save
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
