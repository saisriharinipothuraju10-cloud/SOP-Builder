import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, ArrowUpDown, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Sop, SopStatus, Department } from '@/lib/types';
import { statusMeta, formatDate } from '@/lib/helpers';

interface Props {
  onOpenSop: (sopId: string) => void;
  onNavigate: (page: 'editor') => void;
}

type SortKey = 'updated_desc' | 'updated_asc' | 'title_asc' | 'title_desc' | 'version_desc';

const sortOptions: { key: SortKey; label: string }[] = [
  { key: 'updated_desc', label: 'Recently updated' },
  { key: 'updated_asc', label: 'Oldest updated' },
  { key: 'title_asc', label: 'Title A–Z' },
  { key: 'title_desc', label: 'Title Z–A' },
  { key: 'version_desc', label: 'Highest version' },
];

export default function SopLibrary({ onOpenSop, onNavigate }: Props) {
  const [sops, setSops] = useState<Sop[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SopStatus | 'all'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sort, setSort] = useState<SortKey>('updated_desc');

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [sopsRes, deptsRes] = await Promise.all([
        supabase
          .from('sops')
          .select('*, departments(name), profiles(full_name)')
          .order('updated_at', { ascending: false }),
        supabase.from('departments').select('*').order('name'),
      ]);
      if (sopsRes.data) setSops(sopsRes.data);
      if (deptsRes.data) setDepartments(deptsRes.data);
      setLoading(false);
    }
    load();
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(sops.map((s) => s.category))).sort(),
    [sops]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = sops.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (deptFilter !== 'all' && s.department_id !== deptFilter) return false;
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (q) {
        const haystack = `${s.title} ${s.summary} ${s.category} ${s.departments?.name ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    list = [...list].sort((a, b) => {
      switch (sort) {
        case 'updated_asc':
          return a.updated_at.localeCompare(b.updated_at);
        case 'title_asc':
          return a.title.localeCompare(b.title);
        case 'title_desc':
          return b.title.localeCompare(a.title);
        case 'version_desc':
          return b.current_version - a.current_version;
        default:
          return b.updated_at.localeCompare(a.updated_at);
      }
    });
    return list;
  }, [sops, query, statusFilter, deptFilter, categoryFilter, sort]);

  const selectCls =
    'rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">SOP Library</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {loading ? 'Loading…' : `${filtered.length} of ${sops.length} procedures`}
          </p>
        </div>
        <button
          onClick={() => onNavigate('editor')}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> New SOP
        </button>
      </div>

      {/* Search + filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, summary, or category…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as SopStatus | 'all')} className={selectCls} aria-label="Filter by status">
            <option value="all">All statuses</option>
            {(Object.keys(statusMeta) as SopStatus[]).map((s) => (
              <option key={s} value={s}>{statusMeta[s].label}</option>
            ))}
          </select>
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className={selectCls} aria-label="Filter by department">
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={selectCls} aria-label="Filter by category">
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <div className="relative">
            <ArrowUpDown className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={`${selectCls} pl-8`} aria-label="Sort">
              {sortOptions.map((o) => (
                <option key={o.key} value={o.key}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <p className="px-6 py-10 text-sm text-slate-400 text-center">Loading SOPs…</p>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No SOPs match your search or filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-6 py-3 font-medium">Title</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">Department</th>
                  <th className="px-4 py-3 font-medium hidden lg:table-cell">Category</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium hidden sm:table-cell">Version</th>
                  <th className="px-4 py-3 font-medium hidden sm:table-cell">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((sop) => (
                  <tr
                    key={sop.id}
                    onClick={() => onOpenSop(sop.id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{sop.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5 line-clamp-1 max-w-md">
                        {sop.summary}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-slate-600 dark:text-slate-300 hidden md:table-cell">
                      {sop.departments?.name ?? '—'}
                    </td>
                    <td className="px-4 py-4 text-slate-600 dark:text-slate-300 hidden lg:table-cell">
                      {sop.category}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${statusMeta[sop.status].badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta[sop.status].dot}`} />
                        {statusMeta[sop.status].label}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                      v{sop.current_version}
                    </td>
                    <td className="px-4 py-4 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap hidden sm:table-cell">
                      {formatDate(sop.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
