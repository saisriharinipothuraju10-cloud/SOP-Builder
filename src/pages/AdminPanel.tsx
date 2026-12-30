import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Shield, Building2, Loader2, Trash2, Plus, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Profile, Department, Role } from '@/lib/types';
import { roleLabels, formatDate } from '@/lib/helpers';
import ToastStack, { type Toast } from '@/components/Toast';

export default function AdminPanel() {
  const { profile: me, refreshProfile } = useAuth();
  const [tab, setTab] = useState<'users' | 'departments'>('users');
  const [users, setUsers] = useState<Profile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [sops, setSops] = useState<
    { id: string; status: string; created_by: string; department_id: string | null; title: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newDept, setNewDept] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [addingDept, setAddingDept] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  function pushToast(message: string, type: Toast['type']) {
    setToasts((prev) => [...prev, { id: Date.now() + Math.random(), message, type }]);
  }

  const load = useCallback(async () => {
    setLoading(true);
    const [u, d, s] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('departments').select('*').order('name'),
      supabase.from('sops').select('id, status, created_by, department_id, title'),
    ]);
    setUsers(u.data ?? []);
    setDepartments(d.data ?? []);
    setSops(s.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function changeRole(user: Profile, role: Role) {
    if (user.id === me?.id) {
      pushToast('You cannot change your own role.', 'error');
      return;
    }
    setBusyId(user.id);
    const { error } = await supabase.from('profiles').update({ role }).eq('id', user.id);
    setBusyId(null);
    if (error) {
      pushToast('Could not update role: ' + error.message, 'error');
      return;
    }
    pushToast(`${user.full_name} is now ${roleLabels[role]}`, 'success');
    load();
  }

  async function changeDepartment(user: Profile, departmentId: string) {
    setBusyId(user.id);
    const { error } = await supabase
      .from('profiles')
      .update({ department_id: departmentId || null })
      .eq('id', user.id);
    setBusyId(null);
    if (error) {
      pushToast('Could not update department: ' + error.message, 'error');
      return;
    }
    pushToast(`Department updated for ${user.full_name}`, 'success');
    load();
  }

  async function addDepartment(e: FormEvent) {
    e.preventDefault();
    if (!newDept.trim()) return;
    setAddingDept(true);
    const { error } = await supabase
      .from('departments')
      .insert({ name: newDept.trim(), description: deptDesc.trim() || null });
    setAddingDept(false);
    if (error) {
      if (error.code === '23505') {
        pushToast('A department with this name already exists.', 'error');
      } else {
        pushToast('Could not add department: ' + error.message, 'error');
      }
      return;
    }
    pushToast(`Department "${newDept.trim()}" added`, 'success');
    setNewDept('');
    setDeptDesc('');
    load();
  }

  async function deleteDepartment(d: Department) {
    const inUse = sops.filter((s) => s.department_id === d.id).length;
    if (
      !confirm(
        inUse > 0
          ? `"${d.name}" is assigned to ${inUse} SOP(s). Deleting it will leave those SOPs without a department. Continue?`
          : `Delete department "${d.name}"?`
      )
    )
      return;
    const { error } = await supabase.from('departments').delete().eq('id', d.id);
    if (error) {
      pushToast('Could not delete department: ' + error.message, 'error');
      return;
    }
    pushToast(`Department "${d.name}" deleted`, 'info');
    load();
  }

  const roleOptions: Role[] = ['admin', 'manager', 'employee'];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin Panel</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage user roles, departments, and team assignments.
        </p>
      </div>

      <div className="flex gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 w-fit">
        <button
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            tab === 'users'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Shield className="w-4 h-4" /> Users ({users.length})
        </button>
        <button
          onClick={() => setTab('departments')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
            tab === 'departments'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Building2 className="w-4 h-4" /> Departments ({departments.length})
        </button>
      </div>

      {tab === 'users' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-6 py-3 font-medium">Member</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">Department</th>
                  <th className="px-4 py-3 font-medium hidden lg:table-cell">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-6 py-4">
                      <p className="font-medium">{u.full_name}</p>
                      <p className="text-xs text-slate-400">{u.email}</p>
                    </td>
                    <td className="px-4 py-4">
                      {u.id === me?.id ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <Shield className="w-3.5 h-3.5" /> You ({roleLabels[u.role]})
                        </span>
                      ) : (
                        <select
                          value={u.role}
                          onChange={(e) => changeRole(u, e.target.value as Role)}
                          disabled={busyId === u.id}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                          aria-label={`Role for ${u.full_name}`}
                        >
                          {roleOptions.map((r) => (
                            <option key={r} value={r}>{roleLabels[r]}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-4 hidden md:table-cell">
                      <select
                        value={u.department_id ?? ''}
                        onChange={(e) => changeDepartment(u, e.target.value)}
                        disabled={busyId === u.id}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 max-w-[160px]"
                        aria-label={`Department for ${u.full_name}`}
                      >
                        <option value="">No department</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-400 hidden lg:table-cell">
                      {formatDate(u.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-400">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Admins manage everything. Managers review and approve SOPs. Employees create SOPs and
            view approved procedures. New signups start as Employees.
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
            <h2 className="font-semibold mb-4 inline-flex items-center gap-2">
              <Plus className="w-4 h-4 text-slate-400" /> Add Department
            </h2>
            <form onSubmit={addDepartment} className="space-y-4">
              <div>
                <label htmlFor="dept-name" className="block text-sm font-medium mb-1.5">
                  Name <span className="text-rose-500">*</span>
                </label>
                <input
                  id="dept-name"
                  type="text"
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value)}
                  placeholder="e.g. Legal"
                  maxLength={60}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
              <div>
                <label htmlFor="dept-desc" className="block text-sm font-medium mb-1.5">
                  Description <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  id="dept-desc"
                  value={deptDesc}
                  onChange={(e) => setDeptDesc(e.target.value)}
                  rows={2}
                  maxLength={200}
                  placeholder="What this team covers"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-y"
                />
              </div>
              <button
                type="submit"
                disabled={addingDept || !newDept.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {addingDept && <Loader2 className="w-4 h-4 animate-spin" />}
                Add Department
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden h-fit">
            {departments.map((d) => {
              const sopCount = sops.filter((s) => s.department_id === d.id).length;
              const memberCount = users.filter((u) => u.department_id === d.id).length;
              return (
                <div key={d.id} className="px-5 py-4 flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{d.name}</p>
                    {d.description && (
                      <p className="text-xs text-slate-400 mt-0.5">{d.description}</p>
                    )}
                    <p className="text-xs text-slate-400 mt-1">
                      {sopCount} SOP{sopCount === 1 ? '' : 's'} · {memberCount} member{memberCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    onClick={() => deleteDepartment(d)}
                    className="p-2 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors shrink-0"
                    aria-label={`Delete ${d.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
            {departments.length === 0 && (
              <p className="px-5 py-8 text-sm text-slate-400 text-center">No departments yet.</p>
            )}
          </div>
        </div>
      )}

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
