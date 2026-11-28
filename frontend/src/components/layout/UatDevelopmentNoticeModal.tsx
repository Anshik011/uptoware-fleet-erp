'use client';

import React, { useState, useEffect } from 'react';
import { PauseCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';

const STORAGE_KEY = 'uptoware_uat_notice_dismissed_v1';

/**
 * Temporary session-scoped modal displayed once when opening the portal
 * to communicate UAT development pause status pending milestone clearance.
 */
export function UatDevelopmentNoticeModal() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    try {
      const dismissed = sessionStorage.getItem(STORAGE_KEY);
      if (!dismissed) {
        setIsOpen(true);
      }
    } catch {
      setIsOpen(true);
    }
  }, []);

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    setIsOpen(false);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="uat-notice-title"
      data-testid="uat-development-notice-modal"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="p-6 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
              <PauseCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="uat-notice-title"
                  className="text-base font-bold text-slate-900"
                >
                  UAT Development Notice
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                  Temporarily Paused
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Uptoware · Project Communication
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss UAT Development Notice"
            data-testid="btn-close-uat-notice"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-3 text-sm text-slate-700 leading-relaxed">
          <p>
            Further development and requested changes are temporarily paused pending clearance of the outstanding project milestone payment.
          </p>
          <p>
            Existing demo access remains available for review and UAT testing.
          </p>
          <p className="font-medium text-slate-900">
            Development will resume once the pending payment is cleared.
          </p>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-500">
            Uptoware · Project Communication
          </span>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleDismiss}
            data-testid="btn-dismiss-uat-notice"
          >
            Continue to Demo
          </Button>
        </div>
      </div>
    </div>
  );
}
