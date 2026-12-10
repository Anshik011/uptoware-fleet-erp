'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { EmployeeAttendance } from '@/types/fleet';
import { Printer, Download, RefreshCw, Truck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatVehicleDisplay } from '@/lib/displayFormatters';

interface VehicleWiseAttendanceSheetProps {
  month: number;
  year: number;
  onMonthChange: (m: number) => void;
  onYearChange: (y: number) => void;
  mineFilter: string;
}

const MONTH_ABBR = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

interface DriverRow {
  employeeId: string;
  employeeName: string;
  days: number[];
  total: number;
}

interface VehicleGroup {
  vehicleId: string;
  vehicleLabel: string;
  drivers: DriverRow[];
  dailyTotals: number[];
  grandTotal: number;
}

export function VehicleWiseAttendanceSheet({
  month,
  year,
  onMonthChange,
  onYearChange,
  mineFilter,
}: VehicleWiseAttendanceSheetProps) {
  const [records, setRecords] = useState<EmployeeAttendance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const daysInMonth = useMemo(() => new Date(year, month, 0).getDate(), [month, year]);
  const dayNumbers = useMemo(
    () => Array.from({ length: daysInMonth }, (_, i) => i + 1),
    [daysInMonth]
  );

  const monthLabel = `${MONTH_ABBR[month - 1] || 'MONTH'}-${year}`;

  const loadMonthlyAttendance = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const mm = String(month).padStart(2, '0');
      const ddEnd = String(daysInMonth).padStart(2, '0');
      const params = new URLSearchParams({
        start_date: `${year}-${mm}-01`,
        end_date: `${year}-${mm}-${ddEnd}`,
      });
      if (mineFilter && mineFilter !== 'ALL' && mineFilter !== 'UNASSIGNED') {
        params.set('mine_site', mineFilter);
      }

      const res = await fetch(`/api/attendance?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load vehicle-wise attendance.');
      }
      setRecords(json.data || []);
    } catch (err: any) {
      setError(err.message || 'Error loading vehicle-wise attendance.');
    } finally {
      setIsLoading(false);
    }
  }, [month, year, daysInMonth, mineFilter]);

  useEffect(() => {
    loadMonthlyAttendance();
  }, [loadMonthlyAttendance]);

  const { vehicleGroups, overallDailyTotals, overallGrandTotal } = useMemo(() => {
    const vehicleMap = new Map<string, Map<string, DriverRow>>();

    for (const rec of records) {
      if (!rec.vehicle || !rec.attendanceDate) continue;
      if (rec.attendanceStatus !== 'Present' && rec.attendanceStatus !== 'Half Day') continue;

      const datePart = rec.attendanceDate.split('T')[0];
      const parts = datePart.split('-');
      if (parts.length !== 3) continue;
      const recYear = parseInt(parts[0], 10);
      const recMonth = parseInt(parts[1], 10);
      const recDay = parseInt(parts[2], 10);
      if (recYear !== year || recMonth !== month || recDay < 1 || recDay > daysInMonth) continue;

      const vKey = rec.vehicle;
      if (!vehicleMap.has(vKey)) {
        vehicleMap.set(vKey, new Map());
      }
      const driverMap = vehicleMap.get(vKey)!;
      const empKey = rec.employee;
      if (!driverMap.has(empKey)) {
        driverMap.set(empKey, {
          employeeId: rec.employee,
          employeeName: (rec.employeeName || rec.employee || '').toUpperCase(),
          days: Array(daysInMonth).fill(0),
          total: 0,
        });
      }
      const row = driverMap.get(empKey)!;
      const weight = rec.attendanceStatus === 'Half Day' ? 0.5 : 1;
      row.days[recDay - 1] += weight;
      row.total += weight;
    }

    const groups: VehicleGroup[] = Array.from(vehicleMap.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([vehicleId, driverMap]) => {
        const drivers = Array.from(driverMap.values()).sort((a, b) =>
          a.employeeName.localeCompare(b.employeeName)
        );
        const dailyTotals = Array(daysInMonth).fill(0);
        let grandTotal = 0;
        for (const d of drivers) {
          for (let i = 0; i < daysInMonth; i++) {
            dailyTotals[i] += d.days[i];
          }
          grandTotal += d.total;
        }
        return {
          vehicleId,
          vehicleLabel: formatVehicleDisplay(vehicleId) || vehicleId,
          drivers,
          dailyTotals,
          grandTotal,
        };
      });

    const overallDaily = Array(daysInMonth).fill(0);
    let overallTotal = 0;
    for (const g of groups) {
      for (let i = 0; i < daysInMonth; i++) {
        overallDaily[i] += g.dailyTotals[i];
      }
      overallTotal += g.grandTotal;
    }

    return {
      vehicleGroups: groups,
      overallDailyTotals: overallDaily,
      overallGrandTotal: overallTotal,
    };
  }, [records, year, month, daysInMonth]);

  const handleDownloadCsv = () => {
    const headers = ['SL NO', 'VEHICLE NO', 'NAME', ...dayNumbers.map(String), 'TOTAL'];
    const rows: string[][] = [];

    vehicleGroups.forEach((group, gIdx) => {
      group.drivers.forEach((drv, dIdx) => {
        rows.push([
          String(dIdx + 1),
          group.vehicleLabel,
          drv.employeeName,
          ...drv.days.map(String),
          String(drv.total),
        ]);
      });
      rows.push([
        '',
        `${gIdx + 1} - ${group.vehicleLabel}`,
        'TOTAL',
        ...group.dailyTotals.map(String),
        String(group.grandTotal),
      ]);
    });

    rows.push([
      '',
      'ALL VEHICLES',
      'TOTAL',
      ...overallDailyTotals.map(String),
      String(overallGrandTotal),
    ]);

    const csvContent = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SGLTS_Vehicle_Wise_Attendance_${monthLabel}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=1200,height=850');
    if (!printWindow) {
      window.print();
      return;
    }

    const dayHeadersHtml = dayNumbers.map((d) => `<th>${d}</th>`).join('');
    const groupsHtml = vehicleGroups
      .map(
        (group, idx) => `
      <div class="vehicle-block">
        <div class="vehicle-title">${idx + 1} &nbsp;&nbsp; VEHICLE NO - ${group.vehicleLabel}</div>
        <table>
          <thead>
            <tr>
              <th class="col-sl">SL NO</th>
              <th class="col-name">NAME</th>
              ${dayHeadersHtml}
              <th class="col-total">TOTAL</th>
            </tr>
          </thead>
          <tbody>
            ${group.drivers
              .map(
                (drv, dIdx) => `
              <tr>
                <td class="center">${dIdx + 1}</td>
                <td class="name">${drv.employeeName}</td>
                ${drv.days.map((val) => `<td class="center">${val}</td>`).join('')}
                <td class="center bold">${drv.total}</td>
              </tr>
            `
              )
              .join('')}
            <tr class="subtotal-row">
              <td colspan="2" class="bold">TOTAL</td>
              ${group.dailyTotals.map((val) => `<td class="center bold">${val}</td>`).join('')}
              <td class="center bold">${group.grandTotal}</td>
            </tr>
          </tbody>
        </table>
      </div>
    `
      )
      .join('');

    const grandTotalHtml = `
      <table class="grand-total-table">
        <tbody>
          <tr>
            <td class="col-sl"></td>
            <td class="col-name bold center">TOTAL</td>
            ${overallDailyTotals.map((val) => `<td class="center bold">${val}</td>`).join('')}
            <td class="col-total center bold">${overallGrandTotal}</td>
          </tr>
        </tbody>
      </table>
    `;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>SGLTS VEHICLE WISE ATTENDANCE SHEET OF ${monthLabel}</title>
          <style>
            @page { size: landscape; margin: 10mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 12px; }
            h1 { text-align: center; font-size: 16px; font-weight: 800; margin: 0 0 14px; letter-spacing: 0.4px; }
            .vehicle-block { margin-bottom: 14px; page-break-inside: avoid; }
            .vehicle-title { font-size: 11px; font-weight: 800; margin-bottom: 4px; }
            table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px; }
            th, td { border: 1px solid #000; padding: 2px 3px; }
            th { background: #f8fafc; font-weight: 800; text-align: center; }
            .col-sl { width: 34px; }
            .col-name { width: 150px; text-align: left; }
            .col-total { width: 42px; }
            .name { text-align: left; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .center { text-align: center; }
            .bold { font-weight: 800; }
            .subtotal-row { background: #f8fafc; }
            .grand-total-table { margin-top: 10px; }
            .grand-total-table td { border: none; font-size: 11px; padding: 4px 3px; }
          </style>
        </head>
        <body>
          <h1>SGLTS VEHICLE WISE ATTENDANCE SHEET OF ${monthLabel}</h1>
          ${groupsHtml}
          ${grandTotalHtml}
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Controls Bar */}
      <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-blue-900" />
            <h2 className="text-sm font-bold text-slate-900">
              Vehicle Wise Attendance ({monthLabel})
            </h2>
          </div>
          <select
            value={month}
            onChange={(e) => onMonthChange(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            {MONTH_ABBR.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            {[year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadMonthlyAttendance}
            disabled={isLoading}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownloadCsv}
            disabled={isLoading || vehicleGroups.length === 0}
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Download CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handlePrint}
            disabled={isLoading || vehicleGroups.length === 0}
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" />
            Print
          </Button>
        </div>
      </div>

      {/* Sheet Body */}
      <div className="p-4 sm:p-6 overflow-x-auto">
        <h3 className="text-center text-base sm:text-lg font-extrabold text-slate-950 tracking-wide mb-5">
          SGLTS VEHICLE WISE ATTENDANCE SHEET OF {monthLabel}
        </h3>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500 font-medium">
            Loading vehicle-wise attendance records...
          </div>
        ) : vehicleGroups.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 font-medium">
            No vehicle-wise driver attendance recorded for {monthLabel}.
          </div>
        ) : (
          <div className="space-y-6 min-w-[980px]">
            {vehicleGroups.map((group, idx) => (
              <div key={group.vehicleId}>
                <div className="text-xs font-extrabold text-slate-900 mb-1.5 tracking-wide">
                  {idx + 1} &nbsp;&nbsp; VEHICLE NO - {group.vehicleLabel}
                </div>
                <table className="w-full border-collapse border border-slate-900 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-950">
                      <th className="border border-slate-900 px-1.5 py-1 text-center font-extrabold w-12">
                        SL NO
                      </th>
                      <th className="border border-slate-900 px-2 py-1 text-left font-extrabold w-48">
                        NAME
                      </th>
                      {dayNumbers.map((d) => (
                        <th
                          key={d}
                          className="border border-slate-900 px-1 py-1 text-center font-extrabold w-7"
                        >
                          {d}
                        </th>
                      ))}
                      <th className="border border-slate-900 px-1.5 py-1 text-center font-extrabold w-14">
                        TOTAL
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.drivers.map((drv, dIdx) => (
                      <tr key={drv.employeeId} className="hover:bg-slate-50">
                        <td className="border border-slate-900 px-1.5 py-1 text-center font-semibold text-slate-800">
                          {dIdx + 1}
                        </td>
                        <td className="border border-slate-900 px-2 py-1 text-left font-bold text-slate-900 whitespace-nowrap">
                          {drv.employeeName}
                        </td>
                        {drv.days.map((val, dayIdx) => (
                          <td
                            key={dayIdx}
                            className={`border border-slate-900 px-1 py-1 text-center font-semibold ${
                              val > 0 ? 'text-slate-950' : 'text-slate-400'
                            }`}
                          >
                            {val}
                          </td>
                        ))}
                        <td className="border border-slate-900 px-1.5 py-1 text-center font-extrabold text-slate-950">
                          {drv.total}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-extrabold text-slate-950">
                      <td colSpan={2} className="border border-slate-900 px-2 py-1 text-left">
                        TOTAL
                      </td>
                      {group.dailyTotals.map((val, dayIdx) => (
                        <td key={dayIdx} className="border border-slate-900 px-1 py-1 text-center">
                          {val}
                        </td>
                      ))}
                      <td className="border border-slate-900 px-1.5 py-1 text-center">
                        {group.grandTotal}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}

            {/* Overall Grand Total Row */}
            <table className="w-full border-collapse text-xs font-extrabold text-slate-950 mt-2">
              <tbody>
                <tr>
                  <td className="w-12 px-1.5 py-2" />
                  <td className="w-48 px-2 py-2 text-center">TOTAL</td>
                  {overallDailyTotals.map((val, dayIdx) => (
                    <td key={dayIdx} className="w-7 px-1 py-2 text-center">
                      {val}
                    </td>
                  ))}
                  <td className="w-14 px-1.5 py-2 text-center">{overallGrandTotal}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
