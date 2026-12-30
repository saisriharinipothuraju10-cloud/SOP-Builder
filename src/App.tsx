import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import AppShell, { type PageKey } from '@/components/AppShell';
import AuthScreen from '@/pages/AuthScreen';
import Dashboard from '@/pages/Dashboard';
import SopLibrary from '@/pages/SopLibrary';
import SopEditor from '@/pages/SopEditor';
import SopDetail from '@/pages/SopDetail';
import Approvals from '@/pages/Approvals';
import NotificationsPage from '@/pages/NotificationsPage';
import AdminPanel from '@/pages/AdminPanel';
import ProfilePage from '@/pages/ProfilePage';

function Shell() {
  const { session, profile, loading } = useAuth();
  const [page, setPage] = useState<PageKey>('dashboard');
  const [sopId, setSopId] = useState<string | null>(null);
  const [editingSopId, setEditingSopId] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, sopId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session || !profile) return <AuthScreen />;

  function openSop(id: string) {
    setSopId(id);
    setPage('sops');
  }

  function navigate(next: PageKey) {
    if (next === 'sops') setSopId(null);
    if (next === 'editor') setEditingSopId(null);
    setPage(next);
  }

  let content: JSX.Element;
  if (page === 'dashboard') {
    content = <Dashboard onNavigate={navigate} onOpenSop={openSop} />;
  } else if (page === 'sops') {
    content = sopId ? (
      <SopDetail
        sopId={sopId}
        onBack={() => {
          setSopId(null);
          setPage('sops');
        }}
        onEdit={(id) => {
          setEditingSopId(id);
          setPage('editor');
        }}
      />
    ) : (
      <SopLibrary
        onOpenSop={openSop}
        onNavigate={() => {
          setEditingSopId(null);
          setPage('editor');
        }}
      />
    );
  } else if (page === 'editor') {
    content = (
      <SopEditor
        key={editingSopId ?? 'new'}
        sopId={editingSopId}
        onDone={(id) => {
          if (id) {
            setSopId(id);
          } else {
            setSopId(null);
          }
          setEditingSopId(null);
          setPage('sops');
        }}
      />
    );
  } else if (page === 'approvals') {
    content = <Approvals onOpenSop={openSop} />;
  } else if (page === 'notifications') {
    content = <NotificationsPage onOpenSop={openSop} />;
  } else if (page === 'admin' && profile.role === 'admin') {
    content = <AdminPanel />;
  } else if (page === 'profile') {
    content = <ProfilePage />;
  } else {
    content = <Dashboard onNavigate={navigate} onOpenSop={openSop} />;
  }

  return (
    <AppShell page={page} onNavigate={navigate} onOpenSop={openSop}>
      {content}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
