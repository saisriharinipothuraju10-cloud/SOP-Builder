import { useState, type FormEvent } from 'react';
import { Loader2, Save, Shield } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Department } from '@/lib/types';
import { roleLabels } from '@/lib/helpers';
import ToastStack, { type Toast } from '@/components/Toast';

export default function ProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [jobTitle, setJobTitle] = useState(profile?.job_title ?? '');
  const [saving, setSaving] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  function pushToast(message: string, type: Toast['type']) {
    setToasts((prev) => [...prev, { id: Date.now() + Math.random(), message, type }]);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    if (!fullName.trim()) {
      pushToast('Name cannot be empty.', 'error');
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), job_title: jobTitle.trim() || null })
      .eq('id', profile.id);
    setSaving(false);
    if (error) {
      pushToast('Could not save: ' + error.message, 'error');
      return;
    }
    await refreshProfile();
    pushToast('Profile updated', 'success');
  }

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My Profile</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Your account details and role in the organization.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-14 h-14 rounded-full bg-emerald-500/15 flex items-center justify-center text-lg font-semibold text-emerald-600 dark:text-emerald-400">
            {profile?.full_name?.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
          </div>
          <div>
            <p className="font-semibold">{profile?.email}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" /> {profile ? roleLabels[profile.role] : ''} ·{' '}
              {departments.length === 0
                ? profile?.department_id
                  ? 'Assigned department'
                  : 'No department'
                : departments.find((d) => d.id === profile?.department_id)?.name ?? 'No department'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="pf-name" className="block text-sm font-medium mb-1.5">
              Full Name
            </label>
            <input
              id="pf-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={100}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            />
          </div>
          <div>
            <label htmlFor="pf-title" className="block text-sm font-medium mb-1.5">
              Job Title
            </label>
            <input
              id="pf-title"
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              maxLength={100}
              placeholder="e.g. Operations Analyst"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </button>
        </form>
      </div>

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
