import type { SopStatus, Role, Sop, Profile } from '@/lib/types';
import { supabase } from '@/lib/supabase';

export const statusMeta: Record<SopStatus, { label: string; badge: string; dot: string }> = {
  draft: {
    label: 'Draft',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-700/40 dark:text-slate-300',
    dot: 'bg-slate-400',
  },
  pending: {
    label: 'Pending Approval',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  approved: {
    label: 'Approved',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  rejected: {
    label: 'Rejected',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  changes_requested: {
    label: 'Changes Requested',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
};

export const roleLabels: Record<Role, string> = {
  admin: 'Admin',
  manager: 'Manager',
  employee: 'Employee',
};

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '—';
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(iso);
}

export function stripHtml(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.textContent || div.innerHTML.replace(/<[^>]*>/g, ' ');
}

// ===== Server-side audit + notification helpers =====
export async function logActivity(
  action: string,
  detail: string,
  sopId: string | null
) {
  await supabase.from('activity_logs').insert({ action, detail, sop_id: sopId });
}

export async function notifyUser(
  userId: string,
  title: string,
  body: string,
  type: 'info' | 'success' | 'warning' | 'error',
  sopId: string | null
) {
  await supabase
    .from('notifications')
    .insert({ user_id: userId, title, body, type, link_sop_id: sopId });
}

export async function notifyManagers(
  title: string,
  body: string,
  type: 'info' | 'success' | 'warning' | 'error',
  sopId: string | null
) {
  const { data } = await supabase.from('profiles').select('id').in('role', ['manager', 'admin']);
  if (!data || data.length === 0) return;
  const rows = data
    .filter((m) => m.id)
    .map((m) => ({ user_id: m.id, title, body, type, link_sop_id: sopId }));
  if (rows.length > 0) await supabase.from('notifications').insert(rows);
}

// Can the user edit this SOP's content (creator, or manager/admin)?
export function canEditSop(sop: Sop, profile: Profile | null): boolean {
  if (!profile) return false;
  return sop.created_by === profile.id || profile.role === 'admin' || profile.role === 'manager';
}

// Can the user decide (approve/reject/request changes) on this SOP?
export function canReviewSop(profile: Profile | null): boolean {
  if (!profile) return false;
  return profile.role === 'admin' || profile.role === 'manager';
}

// Can the user delete this SOP?
export function canDeleteSop(sop: Sop, profile: Profile | null): boolean {
  if (!profile) return false;
  return sop.created_by === profile.id || profile.role === 'admin';
}

export async function getPendingApprovalFor(sopId: string) {
  const { data } = await supabase
    .from('approval_requests')
    .select('*')
    .eq('sop_id', sopId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}
