import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  ClipboardList,
  FileCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
  Users,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import type { Notification } from '@/lib/types';
import { roleLabels } from '@/lib/helpers';

export type PageKey =
  | 'dashboard'
  | 'sops'
  | 'editor'
  | 'approvals'
  | 'notifications'
  | 'admin'
  | 'profile';

interface Props {
  page: PageKey;
  onNavigate: (page: PageKey) => void;
  onOpenSop: (sopId: string) => void;
  children: React.ReactNode;
}

const navItems = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'sops', label: 'SOP Library', icon: BookOpen },
  { key: 'editor', label: 'Create SOP', icon: ClipboardList },
  { key: 'approvals', label: 'Approvals', icon: FileCheck },
  { key: 'notifications', label: 'Notifications', icon: Bell },
] as const;

export default function AppShell({ page, onNavigate, onOpenSop, children }: Props) {
  const { profile, signOut } = useAuth();
  const [dark, setDark] = useState(() => localStorage.getItem('sop-theme') === 'dark');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('sop-theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    if (!profile) return;
    fetchNotifications();

    const channel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          setNotifications((prev) => [payload.new as Notification, ...prev]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    if (notifOpen) document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [notifOpen]);

  async function fetchNotifications() {
    if (!profile) return;
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) setNotifications(data);
  }

  async function markAllRead() {
    if (!profile) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false);
  }

  async function openNotification(n: Notification) {
    if (!n.is_read) {
      setNotifications((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x))
      );
      await supabase.from('notifications').update({ is_read: true }).eq('id', n.id);
    }
    setNotifOpen(false);
    if (n.link_sop_id) onOpenSop(n.link_sop_id);
    else onNavigate('notifications');
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  function handleNavigate(key: PageKey) {
    onNavigate(key);
    setSidebarOpen(false);
  }

  const initials = profile?.full_name
    ? profile.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
    : '?';

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transform transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-5 h-16 border-b border-slate-200 dark:border-slate-800">
          <div className="w-9 h-9 rounded-lg bg-emerald-500 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold leading-tight">SOP Builder</p>
            <p className="text-xs text-slate-400 leading-tight">Teams Productivity</p>
          </div>
          <button
            className="ml-auto lg:hidden p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map(({ key, label, icon: Icon }) => {
            const active = page === key;
            const badge = key === 'notifications' && unreadCount > 0 ? unreadCount : null;
            return (
              <button
                key={key}
                onClick={() => handleNavigate(key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="shrink-0" width={18} height={18} />
                <span className="flex-1 text-left">{label}</span>
                {badge !== null && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-semibold flex items-center justify-center">
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
              </button>
            );
          })}

          {profile?.role === 'admin' ? (
            <>
              <p className="px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Administration
              </p>
              <button
                onClick={() => handleNavigate('admin')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  page === 'admin'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Users className="shrink-0" width={18} height={18} />
                Admin Panel
              </button>
            </>
          ) : (
            <button
              onClick={() => handleNavigate('profile')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                page === 'profile'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="shrink-0" width={18} height={18} />
              My Profile
            </button>
          )}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 relative">
          <button
            onClick={() => setUserMenuOpen((v) => !v)}
            className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-sm font-semibold text-slate-600 dark:text-slate-200 shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-sm font-medium truncate">{profile?.full_name ?? 'Loading…'}</p>
              <p className="text-xs text-slate-400">{profile ? roleLabels[profile.role] : ''}</p>
            </div>
          </button>
          {userMenuOpen && (
            <div className="absolute bottom-full left-3 right-3 mb-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1 z-50">
              <button
                onClick={async () => {
                  setUserMenuOpen(false);
                  await signOut();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-slate-50 dark:hover:bg-slate-700/60"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          )}
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 px-4 sm:px-6">
          <button
            className="lg:hidden p-2 -ml-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex-1" />

          <button
            onClick={() => setDark((d) => !d)}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Toggle dark mode"
          >
            {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          <div className="relative" ref={notifRef}>
            <button
              onClick={() => {
                const opening = !notifOpen;
                setNotifOpen((v) => !v);
                if (opening && unreadCount > 0) markAllRead();
              }}
              className="relative p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <p className="text-sm font-semibold">Notifications</p>
                  <button
                    onClick={() => {
                      setNotifOpen(false);
                      handleNavigate('notifications');
                    }}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {notifications.length === 0 && (
                    <p className="px-4 py-8 text-sm text-slate-400 text-center">
                      No notifications yet.
                    </p>
                  )}
                  {notifications.map((n) => {
                    const Icon =
                      n.type === 'success'
                        ? CheckCircle2
                        : n.type === 'error'
                        ? AlertCircle
                        : n.type === 'warning'
                        ? AlertTriangle
                        : Info;
                    const iconColor =
                      n.type === 'success'
                        ? 'text-emerald-500'
                        : n.type === 'error'
                        ? 'text-rose-500'
                        : n.type === 'warning'
                        ? 'text-amber-500'
                        : 'text-sky-500';
                    return (
                      <button
                        key={n.id}
                        onClick={() => openNotification(n)}
                        className={`w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                          !n.is_read ? 'bg-emerald-50/50 dark:bg-emerald-500/5' : ''
                        }`}
                      >
                        <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${iconColor}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium truncate">{n.title}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {n.body}
                          </span>
                        </span>
                        {!n.is_read && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 mt-2 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
