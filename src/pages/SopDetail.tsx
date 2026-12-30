import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Send,
  CheckCircle2,
  XCircle,
  MessageSquarePlus,
  History,
  Download,
  Trash2,
  GitCompareArrows,
  Loader2,
  AlertCircle,
  X,
  Split,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Sop, SopVersion, ApprovalRequest, Comment } from '@/lib/types';
import {
  statusMeta,
  canEditSop,
  canReviewSop,
  canDeleteSop,
  formatDate,
  formatDateTime,
  logActivity,
  notifyUser,
} from '@/lib/helpers';
import ToastStack, { type Toast } from '@/components/Toast';

interface Props {
  sopId: string;
  onBack: () => void;
  onEdit: (sopId: string) => void;
}

export default function SopDetail({ sopId, onBack, onEdit }: Props) {
  const { profile } = useAuth();
  const [sop, setSop] = useState<Sop | null>(null);
  const [versions, setVersions] = useState<SopVersion[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [latestRequest, setLatestRequest] = useState<ApprovalRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [compare, setCompare] = useState<{ from: SopVersion; to: SopVersion } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  function pushToast(message: string, type: Toast['type']) {
    setToasts((prev) => [...prev, { id: Date.now() + Math.random(), message, type }]);
  }

  const load = useCallback(async () => {
    setLoading(true);
    const [sopRes, verRes, comRes, reqRes] = await Promise.all([
      supabase
        .from('sops')
        .select('*, departments(name), profiles(full_name, job_title)')
        .eq('id', sopId)
        .maybeSingle(),
      supabase
        .from('sop_versions')
        .select('*, profiles(full_name)')
        .eq('sop_id', sopId)
        .order('version_number', { ascending: false }),
      supabase
        .from('comments')
        .select('*, profiles(full_name, role)')
        .eq('sop_id', sopId)
        .order('created_at', { ascending: true }),
      supabase
        .from('approval_requests')
        .select('*')
        .eq('sop_id', sopId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (sopRes.error || !sopRes.data) {
      setError('This SOP could not be loaded.');
    } else {
      setSop(sopRes.data);
      setError(null);
    }
    if (verRes.data) setVersions(verRes.data);
    if (comRes.data) setComments(comRes.data);
    if (reqRes.data) setLatestRequest(reqRes.data);
    setLoading(false);
  }, [sopId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (error || !sop) {
    return (
      <div className="max-w-2xl mx-auto text-center py-24 space-y-4">
        <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
        <p className="text-slate-600 dark:text-slate-300">{error ?? 'SOP not found.'}</p>
        <button
          onClick={onBack}
          className="text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
        >
          Back to library
        </button>
      </div>
    );
  }

  const editable = canEditSop(sop, profile);
  const reviewer = canReviewSop(profile);
  const deletable = canDeleteSop(sop, profile);
  const meta = statusMeta[sop.status];
  const isOwner = profile?.id === sop.created_by;

  async function handleSubmit() {
    if (!profile || !sop) return;
    setSubmitting(true);
    const { error: err } = await supabase
      .from('sops')
      .update({ status: 'pending', updated_at: new Date().toISOString() })
      .eq('id', sop.id);
    if (err) {
      pushToast('Could not submit: ' + err.message, 'error');
      setSubmitting(false);
      return;
    }
    await supabase.from('approval_requests').insert({
      sop_id: sop.id,
      requested_by: profile.id,
      status: 'pending',
    });
    await logActivity('submitted', `submitted SOP "${sop.title}" for approval`, sop.id);
    const { data: reviewers } = await supabase
      .from('profiles')
      .select('id')
      .in('role', ['manager', 'admin']);
    if (reviewers) {
      await supabase.from('notifications').insert(
        reviewers
          .filter((r) => r.id !== profile.id)
          .map((r) => ({
            user_id: r.id,
            title: 'SOP awaiting review',
            body: `"${sop.title}" was submitted for approval by ${profile.full_name}.`,
            type: 'info',
            link_sop_id: sop.id,
          }))
      );
    }
    pushToast('Submitted for approval', 'success');
    setSubmitting(false);
    load();
  }

  async function decide(status: 'approved' | 'rejected' | 'changes_requested') {
    if (!profile || !latestRequest || !sop) return;
    if (status !== 'approved' && !decisionNote.trim()) {
      pushToast('Please add a note explaining the decision.', 'error');
      return;
    }
    setDeciding(true);
    const { error: err } = await supabase
      .from('approval_requests')
      .update({
        status,
        decision_note: decisionNote.trim(),
        reviewer_id: profile.id,
        decided_at: new Date().toISOString(),
      })
      .eq('id', latestRequest.id);
    if (err) {
      pushToast('Could not record decision: ' + err.message, 'error');
      setDeciding(false);
      return;
    }
    await supabase
      .from('sops')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', sop.id);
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
        ? 'SOP approved and published'
        : status === 'rejected'
        ? 'SOP rejected'
        : 'Changes requested from the author',
      status === 'approved' ? 'success' : 'warning'
    );
    setDecisionNote('');
    setDeciding(false);
    load();
  }

  async function postComment() {
    if (!profile || !sop || !commentText.trim()) return;
    setPostingComment(true);
    const { error: err } = await supabase.from('comments').insert({
      sop_id: sop.id,
      author_id: profile.id,
      body: commentText.trim(),
    });
    setPostingComment(false);
    if (err) {
      pushToast('Could not post comment: ' + err.message, 'error');
      return;
    }
    if (!isOwner) {
      await notifyUser(
        sop.created_by,
        'New comment on your SOP',
        `${profile.full_name} commented on "${sop.title}".`,
        'info',
        sop.id
      );
    }
    setCommentText('');
    load();
  }

  async function deleteSop() {
    if (!sop) return;
    if (!confirm(`Delete "${sop.title}"? This also removes its versions and comments. This cannot be undone.`)) return;
    const { error: err } = await supabase.from('sops').delete().eq('id', sop.id);
    if (err) {
      pushToast('Could not delete: ' + err.message, 'error');
      return;
    }
    await logActivity('deleted', `deleted SOP "${sop.title}"`, null);
    pushToast('SOP deleted', 'info');
    onBack();
  }

  function downloadPdf() {
    if (!sop) return;
    const win = window.open('', '_blank');
    if (!win) {
      pushToast('Please allow pop-ups to download the PDF.', 'error');
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${sop.title.replace(/[<>&]/g, '')}</title>
<style>body{font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 24px;color:#1e293b;line-height:1.6}
h1{font-size:26px;border-bottom:3px solid #059669;padding-bottom:12px}
.meta{color:#64748b;font-size:13px;margin-bottom:28px}
.meta span{margin-right:18px}
blockquote{border-left:4px solid #cbd5e1;margin:0;padding-left:14px;color:#475569}
ol li,ul li{margin:6px 0}</style></head><body>
<h1>${sop.title.replace(/[<>&]/g, '')}</h1>
<div class="meta"><span><strong>Version:</strong> v${versions.find((v) => v.version_number === sop.current_version)?.version_number ?? sop.current_version}</span><span><strong>Status:</strong> ${meta.label}</span><span><strong>Department:</strong> ${sop.departments?.name ?? '—'}</span><span><strong>Category:</strong> ${sop.category}</span><span><strong>Author:</strong> ${sop.profiles?.full_name ?? '—'}</span><span><strong>Updated:</strong> ${formatDate(sop.updated_at)}</span></div>
<p><em>${sop.summary.replace(/[<>&]/g, '')}</em></p>
${sop.content}
</body></html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  const latestPending = latestRequest?.status === 'pending' ? latestRequest : null;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      {/* Header card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${meta.badge}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                {meta.label}
              </span>
              <span className="text-xs text-slate-400">Version {sop.current_version}</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight mt-2">{sop.title}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">{sop.summary}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400 mt-3">
              <span>Department: <strong className="text-slate-600 dark:text-slate-300 font-medium">{sop.departments?.name ?? '—'}</strong></span>
              <span>Category: <strong className="text-slate-600 dark:text-slate-300 font-medium">{sop.category}</strong></span>
              <span>Author: <strong className="text-slate-600 dark:text-slate-300 font-medium">{sop.profiles?.full_name ?? '—'}</strong></span>
              <span>Updated: {formatDate(sop.updated_at)}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {sop.status === 'approved' && (
              <button
                onClick={downloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-4 h-4" /> PDF
              </button>
            )}
            {editable && (
              <button
                onClick={() => onEdit(sop.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Edit3 className="w-4 h-4" /> Edit
              </button>
            )}
            {isOwner && sop.status === 'draft' && (
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Submit for Approval
              </button>
            )}
            {deletable && (
              <button
                onClick={deleteSop}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 px-3 py-2 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Reviewer decision panel */}
        {reviewer && latestPending && (
          <div className="mt-6 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-4">
            <p className="text-sm font-medium mb-3">
              Review requested — decide on this SOP.
            </p>
            <textarea
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              rows={2}
              placeholder="Note to the author (required for reject / changes requested)…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-y"
            />
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                onClick={() => decide('approved')}
                disabled={deciding}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" /> Approve
              </button>
              <button
                onClick={() => decide('changes_requested')}
                disabled={deciding}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                <Split className="w-4 h-4" /> Request Changes
              </button>
              <button
                onClick={() => decide('rejected')}
                disabled={deciding}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors"
              >
                <XCircle className="w-4 h-4" /> Reject
              </button>
            </div>
          </div>
        )}

        {/* Last decision */}
        {latestRequest && latestRequest.status !== 'pending' && (
          <div
            className={`mt-6 rounded-lg border p-4 text-sm ${
              latestRequest.status === 'approved'
                ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/5'
                : latestRequest.status === 'rejected'
                ? 'border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-500/5'
                : 'border-sky-200 dark:border-sky-500/30 bg-sky-50/60 dark:bg-sky-500/5'
            }`}
          >
            <p className="font-medium">
              Review decision: {latestRequest.status.replace('_', ' ')}
            </p>
            {latestRequest.decision_note && (
              <p className="text-slate-600 dark:text-slate-300 mt-1">“{latestRequest.decision_note}”</p>
            )}
            <p className="text-xs text-slate-400 mt-2">{formatDateTime(latestRequest.decided_at)}</p>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-semibold mb-4">Procedure</h2>
        <div
          className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed"
          dangerouslySetInnerHTML={{ __html: sop.content }}
        />
      </div>

      {/* Version history */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-400" />
          <h2 className="font-semibold">Version History</h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {versions.map((v) => (
            <div key={v.id} className="px-6 py-4 flex flex-wrap items-start gap-3">
              <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-semibold shrink-0">
                v{v.version_number}
                {v.version_number === sop.current_version && (
                  <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">current</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm">{v.change_description}</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {v.profiles?.full_name ?? 'Unknown'} · {formatDateTime(v.created_at)}
                </p>
              </div>
              {v.version_number !== sop.current_version && (
                <button
                  onClick={() =>
                    setCompare({
                      from: v,
                      to: versions.find((x) => x.version_number === v.version_number + 1) ?? versions[0],
                    })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors shrink-0"
                >
                  <GitCompareArrows className="w-4 h-4" /> Compare with next
                </button>
              )}
            </div>
          ))}
          {versions.length === 0 && (
            <p className="px-6 py-6 text-sm text-slate-400">No versions recorded.</p>
          )}
        </div>
      </div>

      {/* Comments */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-semibold">Feedback & Collaboration</h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {comments.length === 0 && (
            <p className="px-6 py-6 text-sm text-slate-400">
              No comments yet. Start the discussion below.
            </p>
          )}
          {comments.map((c) => (
            <div key={c.id} className="px-6 py-4">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {c.profiles?.full_name?.split(' ').map((p) => p[0]).slice(0, 2).join('') ?? '?'}
                </div>
                <p className="text-sm font-medium">{c.profiles?.full_name ?? 'Unknown'}</p>
                <span className="text-xs text-slate-400">{formatDateTime(c.created_at)}</span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 ml-9">{c.body}</p>
            </div>
          ))}
        </div>
        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex gap-3">
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              rows={2}
              placeholder="Share feedback or suggest a change…"
              maxLength={1000}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-y"
            />
            <button
              onClick={postComment}
              disabled={postingComment || !commentText.trim()}
              className="self-end inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {postingComment ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquarePlus className="w-4 h-4" />}
              Post
            </button>
          </div>
        </div>
      </div>

      {/* Compare modal */}
      {compare && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60"
          onClick={() => setCompare(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <GitCompareArrows className="w-5 h-5 text-slate-400" />
                <h3 className="font-semibold">
                  Version {compare.from.version_number} → Version {compare.to.version_number}
                </h3>
              </div>
              <button
                onClick={() => setCompare(null)}
                className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid md:grid-cols-2 gap-0 overflow-y-auto flex-1">
              <div className="p-6 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
                  v{compare.from.version_number} · {formatDate(compare.from.created_at)}
                </p>
                <div
                  className="prose prose-sm dark:prose-invert max-w-none text-sm"
                  dangerouslySetInnerHTML={{ __html: compare.from.content }}
                />
              </div>
              <div className="p-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400 mb-3">
                  v{compare.to.version_number} · {formatDate(compare.to.created_at)}
                </p>
                <div
                  className="prose prose-sm dark:prose-invert max-w-none text-sm"
                  dangerouslySetInnerHTML={{ __html: compare.to.content }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
