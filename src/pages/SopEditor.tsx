import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bold,
  Italic,
  List,
  ListOrdered,
  Heading2,
  Quote,
  Loader2,
  Save,
  Undo2,
  Redo2,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Department, Sop } from '@/lib/types';
import { logActivity, notifyManagers } from '@/lib/helpers';
import ToastStack, { type Toast } from '@/components/Toast';

interface Props {
  /** When set, the page edits this existing SOP; otherwise creates a new one. */
  sopId?: string | null;
  /** Called when the user is done: with the SOP id, or null to return to the library. */
  onDone: (sopId: string | null) => void;
}

export default function SopEditor({ sopId, onDone }: Props) {
  const id = sopId ?? null;
  const { profile } = useAuth();

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('General');
  const [departmentId, setDepartmentId] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [existing, setExisting] = useState<Sop | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  function pushToast(message: string, type: Toast['type']) {
    setToasts((prev) => [...prev, { id: Date.now() + Math.random(), message, type }]);
  }

  useEffect(() => {
    supabase
      .from('departments')
      .select('*')
      .order('name')
      .then(({ data }) => {
        if (data) setDepartments(data);
      });
  }, []);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    supabase
      .from('sops')
      .select('*, departments(name)')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error: err }) => {
        if (err || !data) {
          setError('SOP not found.');
        } else {
          setExisting(data);
          setTitle(data.title);
          setSummary(data.summary);
          setContent(data.content);
          setCategory(data.category);
          setDepartmentId(data.department_id ?? '');
        }
        setLoading(false);
      });
  }, [id]);

  function exec(cmd: string) {
    document.execCommand(cmd);
    const el = document.getElementById('sop-content-editor');
    if (el) setContent(el.innerHTML);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const editorEl = document.getElementById('sop-content-editor');
    const finalContent = editorEl ? editorEl.innerHTML : content;

    if (!profile) {
      setError('You must be signed in.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a title.');
      return;
    }
    if (!summary.trim()) {
      setError('Please enter a short summary.');
      return;
    }
    const textOnly = finalContent.replace(/<[^>]*>/g, '').trim();
    if (!textOnly) {
      setError('Please write the step-by-step instructions.');
      return;
    }
    if (!departmentId) {
      setError('Please choose a department.');
      return;
    }

    setSaving(true);

    const resubmitting = !!existing && existing.status === 'changes_requested';

    if (existing) {
      const newVersion = existing.current_version + 1;
      const { error: updErr } = await supabase
        .from('sops')
        .update({
          title: title.trim(),
          summary: summary.trim(),
          content: finalContent,
          category,
          department_id: departmentId,
          current_version: newVersion,
          ...(resubmitting ? { status: 'pending' as const } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
      if (updErr) {
        setError('Could not save changes: ' + updErr.message);
        setSaving(false);
        return;
      }
      await supabase.from('sop_versions').insert({
        sop_id: existing.id,
        version_number: newVersion,
        title: title.trim(),
        content: finalContent,
        change_description: changeNote.trim() || 'Content updated',
        created_by: profile.id,
      });
      await logActivity('updated', `updated SOP "${title.trim()}"`, existing.id);
      if (resubmitting) {
        await supabase.from('approval_requests').insert({
          sop_id: existing.id,
          requested_by: profile.id,
          status: 'pending',
        });
        await logActivity('submitted', `resubmitted SOP "${title.trim()}" for approval`, existing.id);
        await notifyManagers(
          'SOP awaiting review',
          `"${existing.title}" was revised and resubmitted for approval by ${profile.full_name}.`,
          'info',
          existing.id
        );
        pushToast('Revised and resubmitted for approval', 'success');
      } else {
        pushToast('Changes saved as version ' + newVersion, 'success');
      }
      setSaving(false);
      onDone(existing.id);
      return;
    }

    const { data: inserted, error: insErr } = await supabase
      .from('sops')
      .insert({
        title: title.trim(),
        summary: summary.trim(),
        content: finalContent,
        category,
        department_id: departmentId,
        status: 'draft',
        current_version: 1,
        created_by: profile.id,
      })
      .select('id')
      .maybeSingle();

    if (insErr || !inserted) {
      setError('Could not create the SOP: ' + (insErr?.message ?? 'unknown error'));
      setSaving(false);
      return;
    }

    await supabase.from('sop_versions').insert({
      sop_id: inserted.id,
      version_number: 1,
      title: title.trim(),
      content: finalContent,
      change_description: 'Initial version',
      created_by: profile.id,
    });
    await logActivity('created', `created SOP "${title.trim()}"`, inserted.id);
    pushToast('SOP created as a draft', 'success');
    onDone(inserted.id);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <button
        onClick={() => onDone(existing ? existing.id : null)}
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {existing ? `Edit SOP — v${existing.current_version}` : 'Create New SOP'}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {existing
            ? 'Saving creates a new version. The previous version is kept in history.'
            : 'New SOPs start as drafts you can submit for approval when ready.'}
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div>
            <label htmlFor="sop-title" className="block text-sm font-medium mb-1.5">
              Title <span className="text-rose-500">*</span>
            </label>
            <input
              id="sop-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Employee Onboarding Procedure"
              maxLength={150}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            />
          </div>

          <div>
            <label htmlFor="sop-summary" className="block text-sm font-medium mb-1.5">
              Summary <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="sop-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="One or two sentences describing what this procedure covers."
              rows={2}
              maxLength={300}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-y"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sop-dept" className="block text-sm font-medium mb-1.5">
                Department <span className="text-rose-500">*</span>
              </label>
              <select
                id="sop-dept"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              >
                <option value="">Choose a department…</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sop-category" className="block text-sm font-medium mb-1.5">
                Category
              </label>
              <input
                id="sop-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Onboarding, Security, Finance"
                maxLength={50}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        {/* Rich text editor */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-6 pt-5">
            <label className="block text-sm font-medium mb-1.5">
              Step-by-step instructions <span className="text-rose-500">*</span>
            </label>
            <p className="text-xs text-slate-400 mb-3">
              Use the toolbar to format. Numbered lists work well for procedure steps.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 px-6 pb-2 border-b border-slate-200 dark:border-slate-700">
            {[
              { cmd: 'bold', icon: Bold, label: 'Bold' },
              { cmd: 'italic', icon: Italic, label: 'Italic' },
              { cmd: 'insertUnorderedList', icon: List, label: 'Bullet list' },
              { cmd: 'insertOrderedList', icon: ListOrdered, label: 'Numbered list' },
            ].map(({ cmd, icon: Icon, label }) => (
              <button
                key={cmd}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => exec(cmd)}
                className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label={label}
                title={label}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
            <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                exec('formatBlock');
                document.execCommand('formatBlock', false, 'h2');
                const el = document.getElementById('sop-content-editor');
                if (el) setContent(el.innerHTML);
              }}
              className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Section heading"
            >
              <Heading2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                exec('formatBlock');
                document.execCommand('formatBlock', false, 'blockquote');
                const el = document.getElementById('sop-content-editor');
                if (el) setContent(el.innerHTML);
              }}
              className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Quote"
            >
              <Quote className="w-4 h-4" />
            </button>
            <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />
            {[
              { cmd: 'undo', icon: Undo2, label: 'Undo' },
              { cmd: 'redo', icon: Redo2, label: 'Redo' },
            ].map(({ cmd, icon: Icon, label }) => (
              <button
                key={cmd}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => exec(cmd)}
                className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label={label}
                title={label}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        <div
          id="sop-content-editor"
          contentEditable
          suppressContentEditableWarning
          onInput={(e) => setContent((e.target as HTMLDivElement).innerHTML)}
          className="prose prose-sm dark:prose-invert max-w-none min-h-[240px] max-h-[480px] overflow-y-auto px-6 py-4 text-sm leading-relaxed focus:outline-none"
          dangerouslySetInnerHTML={{ __html: content }}
        />
        </div>

        {existing && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
            <label htmlFor="change-note" className="block text-sm font-medium mb-1.5">
              Change description
            </label>
            <input
              id="change-note"
              type="text"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder="What did you change in this version?"
              maxLength={200}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            />
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {existing
              ? existing.status === 'changes_requested'
                ? 'Save & Resubmit for Approval'
                : 'Save New Version'
              : 'Create Draft SOP'}
          </button>
          <button
            type="button"
            onClick={() => onDone(existing ? existing.id : null)}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-600 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
