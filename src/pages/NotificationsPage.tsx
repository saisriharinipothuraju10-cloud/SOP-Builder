import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { Notification } from '@/lib/types';
import { formatDateTime } from '@/lib/helpers';

interface Props {
  onOpenSop: (sopId: string) => void;
}

export default function NotificationsPage({ onOpenSop }: Props) {
  const { profile } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    setLoading(true);
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data }) => {
        setItems(data ?? []);
        setLoading(false);
      });
  }, [profile]);

  async function markAllRead() {
    if (!profile) return;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false);
  }

  async function open(n: Notification) {
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      await supabase.from('notifications').update({ is_read: true }).eq('id', n.id);
    }
    if (n.link_sop_id) onOpenSop(n.link_sop_id);
  }

  const unread = items.filter((n) => !n.is_read).length;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {unread > 0 ? `${unread} unread` : 'All caught up'}
          </p>
        </div>
        {unread > 0 && (
          <button
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <CheckCheck className="w-4 h-4" /> Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-6 py-14 text-center">
          <Bell className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-500 dark:text-slate-400">No notifications yet.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {items.map((n) => (
            <button
              key={n.id}
              onClick={() => open(n)}
              className={`w-full text-left px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                !n.is_read ? 'bg-emerald-50/50 dark:bg-emerald-500/5' : ''
              }`}
            >
              <div className="flex items-center gap-2">
                {!n.is_read && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />}
                <p className={`text-sm ${n.is_read ? 'text-slate-600 dark:text-slate-300' : 'font-semibold'}`}>
                  {n.title}
                </p>
                <span className="ml-auto text-xs text-slate-400 shrink-0">
                  {formatDateTime(n.created_at)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{n.body}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
