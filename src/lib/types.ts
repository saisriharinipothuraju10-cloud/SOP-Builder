export type Role = 'admin' | 'manager' | 'employee';

export type SopStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'changes_requested';

export interface Department {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  department_id: string | null;
  job_title: string | null;
  created_at: string;
}

export interface Sop {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  department_id: string | null;
  status: SopStatus;
  current_version: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  departments?: { id: string; name: string } | null;
  profiles?: { id: string; full_name: string; email: string; job_title: string | null } | null;
}

export interface SopVersion {
  id: string;
  sop_id: string;
  version_number: number;
  title: string;
  content: string;
  change_description: string;
  created_by: string | null;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface ApprovalRequest {
  id: string;
  sop_id: string;
  requested_by: string;
  reviewer_id: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'changes_requested';
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
  sops?: Sop | null;
  profiles?: { full_name: string; email: string } | null;
}

export interface Comment {
  id: string;
  sop_id: string;
  author_id: string;
  body: string;
  created_at: string;
  profiles?: { full_name: string; role: string } | null;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: 'info' | 'success' | 'warning' | 'error';
  is_read: boolean;
  link_sop_id: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  action: string;
  sop_id: string | null;
  detail: string;
  created_at: string;
  profiles?: { full_name: string } | null;
}
