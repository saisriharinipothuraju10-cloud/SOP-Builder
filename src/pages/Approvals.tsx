import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Clock, ArrowRight, FileText, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Sop } from '@/lib/types';
import { statusMeta, formatDate, logActivity, notifyUser } from '@/lib/helpers';
import ToastStack, { type Toast } from '@/components/Toast';

interface Props {
  onOpenSop: (sopId: string) => void;
}

export default function Approvals({ onOpenSop }: Props) {
  const { profile } = useAuth();
  const [sops, setSops] = useState<Sop[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from('sops')
      .select('*, departments(name), profiles(full_name)')
      .in('status', ['pending', 'changes_requested', 'rejected'])
      .order('updated_at', { ascending: true });
    setSops(data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function pushToast(message: string, type: Toast['type']) {
    setToasts((prev) => [...prev, { id: Date.now() + Math.random(), message, type }]);
  }

  async function quickDecision(sop: Sop, status: 'approved' | 'rejected' | 'changes_requested') {
    if (!profile) return;
    setBusyId(sop.id);
    const note =
      status === 'approved'
        ? 'Approved from the review queue.'
        : status === 'rejected'
        ? 'Rejected from the review queue. Please align with current policy before resubmitting.'
        : 'Changes requested from the review queue. Please revise and resubmit.';
    // Find the open approval request for this SOP
    const { data: req } = await supabase
      .from('approval_requests')
      .select('id')
      .eq('sop_id', sop.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (req) {
      const { error: err } = await supabase
        .from('approval_requests')
        .update({
          status,
          decision_note: note,
          reviewer_id: profile.id,
          decided_at: new Date().toISOString(),
        })
        .eq('id', req.id);
      if (err) {
        pushToast('Could not record decision: ' + err.message, 'error');
        setBusyId(null);
        return;
      }
    } else {
      // No open request row (e.g. legacy data): create and close one for the audit trail
      await supabase.from('approval_requests').insert({
        sop_id: sop.id,
        requested_by: sop.created_by,
        reviewer_id: profile.id,
        status,
        decision_note: note,
        decided_at: new Date().toISOString(),
      });
    }

    await supabase.from('sops').update({ status, updated_at: new Date().toISOString() }).eq('id', sop.id);
    await logActivity(status, `${status.replace('_', ' ')} SOP "${sop.title}"`, sop.id);
    await notifyUser(
      sop.created_by,
      `SOP ${status.replace('_', ' ')}`,
      status === 'approved'
        ? `Your SOP "${sop.title}" was approved and is now published.`
        : status === 'rejected'
        ? `Your SOP "${sop.title}" was rejected. See the reviewer's note.`
        : `Changes were requested on your SOP "${sop.title}".`,
      status === 'approved' ? 'success' : status === 'rejected' ? 'error' : 'warning',
      sop.id
    );
    pushToast(
      status === 'approved'
        ? `"${sop.title}" approved`
        : status === 'rejected'
        ? `"${sop.title}" rejected`
        : `Changes requested on "${sop.title}"`,
      status === 'approved' ? 'success' : 'warning'
    );
    setBusyId(null);
    load();
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Approvals</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          SOPs waiting for a review decision, plus items sent back for changes.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        </div>
      ) : sops.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-6 py-14 text-center">
          <Clock className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Nothing in the queue. All caught up.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sops.map((sop) => (
            <div
              key={sop.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => onOpenSop(sop.id)}
                    className="font-medium text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors text-left"
                  >
                    {sop.title}
                  </button>
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${statusMeta[sop.status].badge}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta[sop.status].dot}`} />
                    {statusMeta[sop.status].label}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  by {sop.profiles?.full_name ?? 'Unknown'} · {sop.departments?.name ?? '—'} · v{sop.current_version} · submitted {formatDate(sop.updated_at)}
                </p>
              </div>
              {profile?.role === 'manager' || profile?.role === 'admin' ? (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    onClick={() => quickDecision(sop, 'approved')}
                    disabled={busyId === sop.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                  >
                    {busyId === sop.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Approve
                  </button>
                  <button
                    onClick={() => onOpenSop(sop.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Review first <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => quickDecision(sop, 'rejected')}
                    disabled={busyId === sop.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 px-3 py-2 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-60 transition-colors"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-400 inline-flex items-center gap-1.5 shrink-0">
                  <FileText className="w-3.5 h-3.5" /> Awaiting reviewer decision
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
