'use client';

import React, { useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { PageContainer } from '@/components/ui/PageContainer';
import { useMine } from '@/context/MineContext';
import { clientNavigationSections } from '@/config/navigation';
import {
  ArrowLeft,
  MapPin,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';

function SiteWorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentMine, setCurrentMine, activeMineLabel } = useMine();

  const siteParam = searchParams.get('mine_site');

  useEffect(() => {
    if (siteParam && siteParam !== currentMine) {
      setCurrentMine(siteParam);
    }
  }, [siteParam, currentMine, setCurrentMine]);

  const handleBackToAdminHome = () => {
    setCurrentMine('ALL');
    router.push('/');
  };

  return (
    <AppShell
      headerTitle={activeMineLabel || siteParam || 'Site Workspace'}
      headerSubtitle="Site-scoped operational workspace — all modules filtered strictly for this mine site"
    >
      <PageContainer>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Active Site Workspace
              </div>
              <h2 className="text-base font-extrabold text-slate-900">
                {activeMineLabel || siteParam || 'Select a Mine Site'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBackToAdminHome}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Admin Home</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {clientNavigationSections.map((section) => {
            const Icon = section.icon;
            return (
              <div
                key={section.id}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-col"
              >
                <div className="flex items-center gap-2.5 pb-3 mb-3 border-b border-slate-100">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                    {section.title}
                  </h3>
                </div>

                <div className="space-y-1.5 flex-1">
                  {(section.items || []).map((item) => (
                    <Link
                      key={`${section.id}-${item.name}`}
                      href={item.href}
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-900 transition-colors group"
                    >
                      <span>{item.name}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700" />
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </PageContainer>
    </AppShell>
  );
}

export default function SiteWorkspacePage() {
  return (
    <Suspense
      fallback={
        <AppShell
          headerTitle="Site Workspace"
          headerSubtitle="Loading site-scoped operational workspace..."
        >
          <div className="p-12 text-center text-slate-400 space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-blue-900" />
            <p className="text-xs">Loading site workspace...</p>
          </div>
        </AppShell>
      }
    >
      <SiteWorkspaceContent />
    </Suspense>
  );
}
