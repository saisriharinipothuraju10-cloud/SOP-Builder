import { useEffect, useState } from 'react';
import {
  BookOpen,
  FileCheck,
  Clock,
  XCircle,
  FilePlus2,
  ArrowRight,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Sop, ActivityLog } from '@/lib/types';
import { statusMeta, timeAgo, formatDate } from '@/lib/helpers';
import type { PageKey } from '@/components/AppShell';

interface Props {
  onNavigate: (page: PageKey) => void;
  onOpenSop: (sopId: string) => void;
}

export default function Dashboard({ onNavigate, onOpenSop }: Props) {
  const { profile } = useAuth();
  const [sops, setSops] = useState<Sop[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [sopsRes, actsRes] = await Promise.all([
        supabase
          .from('sops')
          .select('*, departments(name), profiles(full_name)')
          .order('updated_at', { ascending: false }),
        supabase
          .from('activity_logs')
          .select('*, profiles(full_name)')
          .order('created_at', { ascending: false })
          .limit(8),
      ]);
      if (sopsRes.data) setSops(sopsRes.data);
      if (actsRes.data) setActivities(actsRes.data);
      setLoading(false);
    }
    load();
  }, []);

  const counts = {
    total: sops.length,
    approved: sops.filter((s) => s.status === 'approved').length,
    pending: sops.filter((s) => s.status === 'pending').length,
    rejected: sops.filter((s) => s.status === 'rejected').length,
    draft: sops.filter((s) => s.status === 'draft' || s.status === 'changes_requested').length,
  };

  const statusRows = (['draft', 'pending', 'approved', 'changes_requested', 'rejected'] as const).map(
    (st) => ({
      status: st,
      count: sops.filter((s) => s.status === st).length,
    })
  );
  const maxCount = Math.max(...statusRows.map((r) => r.count), 1);

  const recent = sops.slice(0, 5);

  const cards = [
    { label: 'Total SOPs', value: counts.total, icon: BookOpen, iconColor: 'bg-sky-500', page: 'sops' as PageKey },
    { label: 'Approved', value: counts.approved, icon: FileCheck, iconColor: 'bg-emerald-500', page: 'sops' as PageKey },
    { label: 'Pending Approvals', value: counts.pending, icon: Clock, iconColor: 'bg-amber-500', page: 'approvals' as PageKey },
    { label: 'Rejected', value: counts.rejected, icon: XCircle, iconColor: 'bg-rose-500', page: 'sops' as PageKey },
    { label: 'Drafts', value: counts.draft, icon: FilePlus2, iconColor: 'bg-slate-500', page: 'sops' as PageKey },
  ];

  const firstName = profile?.full_name?.split(' ')[0] ?? 'there';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome back, {firstName}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Here is an overview of your organization's standard operating procedures.
          </p>
        </div>
        <button
          onClick={() => onNavigate('editor')}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> New SOP
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {cards.map(({ label, value, icon: Icon, iconColor, page }) => (
          <button
            key={label}
            onClick={() => onNavigate(page)}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-left hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className={`w-9 h-9 rounded-lg ${iconColor} flex items-center justify-center mb-3`}>
              <Icon className="w-5 h-5 text-white" />
            </div>
            <p className="text-2xl font-semibold tracking-tight">{loading ? '—' : value}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{label}</p>
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Status breakdown chart */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center gap-2 mb-5">
            <TrendingUp className="w-4 h-4 text-slate-400" />
            <h2 className="font-semibold">SOPs by Status</h2>
          </div>
          <div className="space-y-3.5">
            {statusRows.map(({ status, count }) => {
              const meta = statusMeta[status];
              return (
                <div key={status}>
                  <div className="flex items-center justify-between text-sm mb-1.5">
                    <span className="text-slate-600 dark:text-slate-300">{meta.label}</span>
                    <span className="font-medium">{count}</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${meta.dot} transition-all duration-500`}
                      style={{ width: `${(count / maxCount) * 100}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent activity */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
          <h2 className="font-semibold mb-5">Recent Team Activity</h2>
          {loading ? (
            <p className="text-sm text-slate-400">Loading…</p>
          ) : activities.length === 0 ? (
            <p className="text-sm text-slate-400">No activity yet.</p>
          ) : (
            <ul className="space-y-4">
              {activities.map((a) => (
                <li key={a.id} className="flex items-start gap-3">
                  <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${statusMeta[(a.action as keyof typeof statusMeta)]?.dot ?? 'bg-slate-400'}`} />
                  <div className="min-w-0">
                    <p className="text-sm">
                      <span className="font-medium">{a.profiles?.full_name ?? 'Someone'}</span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        {a.action === 'created' ? 'created' : a.action === 'updated' ? 'updated' : a.action}
                      </span>{' '}
                      {a.detail}
                    </p>
                    <p className="text-xs text-slate-400">{timeAgo(a.created_at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Recently updated SOPs */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-semibold">Recently Updated SOPs</h2>
          <button
            onClick={() => onNavigate('sops')}
            className="text-sm text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
          >
            View library <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        {loading ? (
          <p className="px-6 py-8 text-sm text-slate-400">Loading…</p>
        ) : recent.length === 0 ? (
          <p className="px-6 py-8 text-sm text-slate-400">No SOPs yet. Create the first one.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recent.map((sop) => (
              <button
                key={sop.id}
                onClick={() => onOpenSop(sop.id)}
                className="w-full flex items-center gap-4 px-6 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{sop.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {sop.departments?.name ?? 'No department'} · v{sop.current_version} · updated {formatDate(sop.updated_at)}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium shrink-0 ${statusMeta[sop.status].badge}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta[sop.status].dot}`} />
                  {statusMeta[sop.status].label}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
