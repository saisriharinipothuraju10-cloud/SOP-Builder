/*
# Seed departments, demo users, and sample SOP data

1. Data
- 4 departments: Human Resources, IT, Finance, Operations.
- 3 demo auth users (password for all: "demo1234"):
    admin@sopbuilder.app    -> role admin   (Ava Thompson, Operations)
    manager@sopbuilder.app  -> role manager (Marcus Lee, Human Resources)
    employee@sopbuilder.app -> role employee (Priya Sharma, IT)
  Profiles are auto-created by the on_auth_user_created trigger; roles are
  then updated to admin/manager.
- 6 sample SOPs across statuses (draft, pending, approved, rejected,
  changes_requested) with version snapshots, an approval request, comments,
  notifications, and activity log entries so the dashboard has realistic data.

2. Security
- Inserts run as the migration's privileged connection; RLS unaffected.
- Passwords hashed with pgcrypto bf.

3. Notes
- Idempotent: guarded by NOT EXISTS checks on stable values (emails, titles).
- No user ids are hardcoded; rows are referenced by email/title.
*/

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ===== Departments =====
INSERT INTO public.departments (name, description) VALUES
  ('Human Resources', 'People, hiring, onboarding, and workplace policies'),
  ('IT', 'Systems, security, infrastructure, and support'),
  ('Finance', 'Budgeting, accounting, procurement, and expenses'),
  ('Operations', 'Facilities, logistics, and day-to-day processes')
ON CONFLICT (name) DO NOTHING;

-- ===== Demo users =====
DO $$
DECLARE
  admin_id uuid;
  manager_id uuid;
  employee_id uuid;
BEGIN
  SELECT id INTO admin_id FROM auth.users WHERE email = 'admin@sopbuilder.app';
  IF admin_id IS NULL THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      'admin@sopbuilder.app', crypt('demo1234', gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Ava Thompson","job_title":"Operations Director"}'
    );
    admin_id := (SELECT id FROM auth.users WHERE email = 'admin@sopbuilder.app');
  END IF;

  SELECT id INTO manager_id FROM auth.users WHERE email = 'manager@sopbuilder.app';
  IF manager_id IS NULL THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      'manager@sopbuilder.app', crypt('demo1234', gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Marcus Lee","job_title":"HR Manager"}'
    );
    manager_id := (SELECT id FROM auth.users WHERE email = 'manager@sopbuilder.app');
  END IF;

  SELECT id INTO employee_id FROM auth.users WHERE email = 'employee@sopbuilder.app';
  IF employee_id IS NULL THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      'employee@sopbuilder.app', crypt('demo1234', gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Priya Sharma","job_title":"IT Specialist"}'
    );
    employee_id := (SELECT id FROM auth.users WHERE email = 'employee@sopbuilder.app');
  END IF;

  UPDATE public.profiles SET role = 'admin', job_title = 'Operations Director'
  WHERE id = admin_id;
  UPDATE public.profiles SET role = 'manager', department_id = (SELECT id FROM public.departments WHERE name = 'Human Resources'), job_title = 'HR Manager'
  WHERE id = manager_id;
  UPDATE public.profiles SET department_id = (SELECT id FROM public.departments WHERE name = 'IT'), job_title = 'IT Specialist'
  WHERE id = employee_id;
END $$;

-- ===== Sample SOPs =====
DO $$
DECLARE
  admin_id uuid;
  manager_id uuid;
  employee_id uuid;
  hr_id uuid;
  it_id uuid;
  fin_id uuid;
  ops_id uuid;
  sop_onboarding uuid;
  sop_password uuid;
  sop_expense uuid;
  sop_access uuid;
  sop_vendor uuid;
  sop_incident uuid;
BEGIN
  SELECT p.id INTO admin_id FROM public.profiles p WHERE p.email = 'admin@sopbuilder.app';
  SELECT p.id INTO manager_id FROM public.profiles p WHERE p.email = 'manager@sopbuilder.app';
  SELECT p.id INTO employee_id FROM public.profiles p WHERE p.email = 'employee@sopbuilder.app';
  SELECT d.id INTO hr_id FROM public.departments d WHERE d.name = 'Human Resources';
  SELECT d.id INTO it_id FROM public.departments d WHERE d.name = 'IT';
  SELECT d.id INTO fin_id FROM public.departments d WHERE d.name = 'Finance';
  SELECT d.id INTO ops_id FROM public.departments d WHERE d.name = 'Operations';

  IF NOT EXISTS (SELECT 1 FROM public.sops WHERE title = 'Employee Onboarding Procedure') THEN
    INSERT INTO public.sops (title, summary, content, category, department_id, status, current_version, created_by, created_at, updated_at)
    VALUES (
      'Employee Onboarding Procedure',
      'Standard steps for welcoming and setting up a new hire during their first week.',
      '<h2>Purpose</h2><p>Ensure every new hire has a consistent, welcoming first week.</p><h2>Steps</h2><ol><li>Send the offer confirmation and welcome email.</li><li>Create accounts: email, Slack, HR portal.</li><li>Assign a buddy from the new hire''s team.</li><li>Schedule week-one orientation sessions.</li><li>Confirm equipment delivery before day one.</li></ol><h2>Responsibilities</h2><p>HR owns steps 1 and 4; IT owns step 2; the hiring manager owns steps 3 and 5.</p>',
      'Onboarding', hr_id, 'approved', 2, manager_id, now() - interval '30 days', now() - interval '5 days'
    );
    sop_onboarding := (SELECT id FROM public.sops WHERE title = 'Employee Onboarding Procedure' LIMIT 1);
    INSERT INTO public.sop_versions (sop_id, version_number, title, content, change_description, created_by, created_at)
    VALUES
      (sop_onboarding, 1, 'Employee Onboarding Procedure', '<h2>Purpose</h2><p>Initial onboarding checklist.</p><ol><li>Send welcome email.</li><li>Create accounts.</li></ol>', 'Initial version', manager_id, now() - interval '30 days'),
      (sop_onboarding, 2, 'Employee Onboarding Procedure', '<h2>Purpose</h2><p>Ensure every new hire has a consistent, welcoming first week.</p><h2>Steps</h2><ol><li>Send the offer confirmation and welcome email.</li><li>Create accounts: email, Slack, HR portal.</li><li>Assign a buddy from the new hire''s team.</li><li>Schedule week-one orientation sessions.</li><li>Confirm equipment delivery before day one.</li></ol>', 'Added buddy assignment and equipment confirmation steps after HR review', manager_id, now() - interval '5 days');
    INSERT INTO public.approval_requests (sop_id, requested_by, reviewer_id, status, decision_note, decided_at, created_at)
    VALUES (sop_onboarding, manager_id, admin_id, 'approved', 'Looks complete. Approved for company-wide use.', now() - interval '5 days', now() - interval '6 days');
    INSERT INTO public.comments (sop_id, author_id, body, created_at) VALUES
      (sop_onboarding, admin_id, 'Great structure. Please add who owns each step before we publish.', now() - interval '7 days'),
      (sop_onboarding, manager_id, 'Added a responsibilities section as suggested.', now() - interval '6 days');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sops WHERE title = 'Password Reset and Account Recovery') THEN
    INSERT INTO public.sops (title, summary, content, category, department_id, status, current_version, created_by, created_at, updated_at)
    VALUES (
      'Password Reset and Account Recovery',
      'How the helpdesk verifies identity and resets passwords for staff accounts.',
      '<h2>Purpose</h2><p>Provide a secure, repeatable password reset process.</p><h2>Steps</h2><ol><li>Verify the requester''s identity with two data points.</li><li>Confirm the account is not locked for security reasons.</li><li>Issue a temporary password via a second channel.</li><li>Force password change at next login.</li><li>Log the ticket with resolution details.</li></ol>',
      'Security', it_id, 'pending', 1, employee_id, now() - interval '3 days', now() - interval '3 days'
    );
    sop_password := (SELECT id FROM public.sops WHERE title = 'Password Reset and Account Recovery' LIMIT 1);
    INSERT INTO public.sop_versions (sop_id, version_number, title, content, change_description, created_by, created_at)
    VALUES (sop_password, 1, 'Password Reset and Account Recovery', '<h2>Purpose</h2><p>Provide a secure, repeatable password reset process.</p><h2>Steps</h2><ol><li>Verify the requester''s identity with two data points.</li><li>Confirm the account is not locked for security reasons.</li><li>Issue a temporary password via a second channel.</li><li>Force password change at next login.</li><li>Log the ticket with resolution details.</li></ol>', 'Initial version', employee_id, now() - interval '3 days');
    INSERT INTO public.approval_requests (sop_id, requested_by, status, created_at)
    VALUES (sop_password, employee_id, 'pending', now() - interval '3 days');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sops WHERE title = 'Monthly Expense Reimbursement') THEN
    INSERT INTO public.sops (title, summary, content, category, department_id, status, current_version, created_by, created_at, updated_at)
    VALUES (
      'Monthly Expense Reimbursement',
      'Submission window, receipts, and approval limits for expense claims.',
      '<h2>Purpose</h2><p>Standardize how employees submit and get reimbursed for expenses.</p><h2>Steps</h2><ol><li>Submit claims through the finance portal by the 25th.</li><li>Attach itemized receipts for every line.</li><li>Manager approval required under $500; finance above that.</li><li>Reimbursement is processed with the next payroll run.</li></ol>',
      'Finance', fin_id, 'approved', 1, admin_id, now() - interval '45 days', now() - interval '40 days'
    );
    sop_expense := (SELECT id FROM public.sops WHERE title = 'Monthly Expense Reimbursement' LIMIT 1);
    INSERT INTO public.sop_versions (sop_id, version_number, title, content, change_description, created_by, created_at)
    VALUES (sop_expense, 1, 'Monthly Expense Reimbursement', '<h2>Purpose</h2><p>Standardize how employees submit and get reimbursed for expenses.</p><h2>Steps</h2><ol><li>Submit claims through the finance portal by the 25th.</li><li>Attach itemized receipts for every line.</li><li>Manager approval required under $500; finance above that.</li><li>Reimbursement is processed with the next payroll run.</li></ol>', 'Initial version', admin_id, now() - interval '45 days');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sops WHERE title = 'New Access Request Provisioning') THEN
    INSERT INTO public.sops (title, summary, content, category, department_id, status, current_version, created_by, created_at, updated_at)
    VALUES (
      'New Access Request Provisioning',
      'Requesting and granting system access for internal tools.',
      '<h2>Purpose</h2><p>Control how access to internal systems is requested and granted.</p><h2>Steps</h2><ol><li>Employee submits an access request with business justification.</li><li>Direct supervisor approves the request.</li><li>IT verifies least-privilege scope for the requested system.</li><li>Access is provisioned and recorded in the access register.</li></ol>',
      'IT Operations', it_id, 'changes_requested', 1, employee_id, now() - interval '10 days', now() - interval '8 days'
    );
    sop_access := (SELECT id FROM public.sops WHERE title = 'New Access Request Provisioning' LIMIT 1);
    INSERT INTO public.sop_versions (sop_id, version_number, title, content, change_description, created_by, created_at)
    VALUES (sop_access, 1, 'New Access Request Provisioning', '<h2>Purpose</h2><p>Control how access to internal systems is requested and granted.</p><h2>Steps</h2><ol><li>Employee submits an access request with business justification.</li><li>Direct supervisor approves the request.</li><li>IT verifies least-privilege scope for the requested system.</li><li>Access is provisioned and recorded in the access register.</li></ol>', 'Initial version', employee_id, now() - interval '10 days');
    INSERT INTO public.approval_requests (sop_id, requested_by, reviewer_id, status, decision_note, decided_at, created_at)
    VALUES (sop_access, employee_id, manager_id, 'changes_requested', 'Please add a step for revoking access when an employee changes teams.', now() - interval '8 days', now() - interval '9 days');
    INSERT INTO public.comments (sop_id, author_id, body, created_at) VALUES
      (sop_access, manager_id, 'Add a revocation step for team transfers, then resubmit.', now() - interval '8 days');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sops WHERE title = 'Vendor Onboarding and Compliance Check') THEN
    INSERT INTO public.sops (title, summary, content, category, department_id, status, current_version, created_by, created_at, updated_at)
    VALUES (
      'Vendor Onboarding and Compliance Check',
      'Due diligence steps before engaging a new vendor.',
      '<h2>Purpose</h2><p>Ensure vendors meet compliance and security requirements.</p><h2>Steps</h2><ol><li>Collect vendor company details and tax information.</li><li>Run the compliance questionnaire.</li><li>Review insurance certificates and liability coverage.</li><li>Obtain contract sign-off from legal.</li></ol>',
      'Procurement', ops_id, 'draft', 1, admin_id, now() - interval '2 days', now() - interval '2 days'
    );
    sop_vendor := (SELECT id FROM public.sops WHERE title = 'Vendor Onboarding and Compliance Check' LIMIT 1);
    INSERT INTO public.sop_versions (sop_id, version_number, title, content, change_description, created_by, created_at)
    VALUES (sop_vendor, 1, 'Vendor Onboarding and Compliance Check', '<h2>Purpose</h2><p>Ensure vendors meet compliance and security requirements.</p><h2>Steps</h2><ol><li>Collect vendor company details and tax information.</li><li>Run the compliance questionnaire.</li><li>Review insurance certificates and liability coverage.</li><li>Obtain contract sign-off from legal.</li></ol>', 'Initial draft', admin_id, now() - interval '2 days');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sops WHERE title = 'Incident Escalation for Outages') THEN
    INSERT INTO public.sops (title, summary, content, category, department_id, status, current_version, created_by, created_at, updated_at)
    VALUES (
      'Incident Escalation for Outages',
      'Severity levels and escalation paths for production outages.',
      '<h2>Purpose</h2><p>Reduce time-to-escalation for production incidents.</p><h2>Steps</h2><ol><li>Classify the incident severity (S1 to S3).</li><li>Page the on-call engineer for S1 incidents.</li><li>Open the incident channel and assign a scribe.</li><li>Send customer updates every 30 minutes for S1.</li><li>Run a post-incident review within 48 hours.</li></ol>',
      'Security', it_id, 'rejected', 1, employee_id, now() - interval '15 days', now() - interval '12 days'
    );
    sop_incident := (SELECT id FROM public.sops WHERE title = 'Incident Escalation for Outages' LIMIT 1);
    INSERT INTO public.sop_versions (sop_id, version_number, title, content, change_description, created_by, created_at)
    VALUES (sop_incident, 1, 'Incident Escalation for Outages', '<h2>Purpose</h2><p>Reduce time-to-escalation for production incidents.</p><h2>Steps</h2><ol><li>Classify the incident severity (S1 to S3).</li><li>Page the on-call engineer for S1 incidents.</li><li>Open the incident channel and assign a scribe.</li><li>Send customer updates every 30 minutes for S1.</li><li>Run a post-incident review within 48 hours.</li></ol>', 'Initial version', employee_id, now() - interval '15 days');
    INSERT INTO public.approval_requests (sop_id, requested_by, reviewer_id, status, decision_note, decided_at, created_at)
    VALUES (sop_incident, employee_id, manager_id, 'rejected', 'Escalation timelines conflict with the current on-call policy. Please align and resubmit.', now() - interval '12 days', now() - interval '13 days');
  END IF;

  -- ===== Activity logs =====
  INSERT INTO public.activity_logs (actor_id, action, sop_id, detail, created_at)
  SELECT p.id, 'created', s.id, 'Created SOP "' || s.title || '"', s.created_at
  FROM public.sops s JOIN public.profiles p ON p.id = s.created_by
  WHERE NOT EXISTS (SELECT 1 FROM public.activity_logs);

  INSERT INTO public.activity_logs (actor_id, action, sop_id, detail, created_at)
  SELECT p.id, s.status, s.id,
    CASE s.status WHEN 'approved' THEN 'Approved SOP "' ELSE 'Reviewed SOP "' END || s.title || '"',
    COALESCE(ar.decided_at, ar.created_at)
  FROM public.approval_requests ar
  JOIN public.sops s ON s.id = ar.sop_id
  JOIN public.profiles p ON p.id = COALESCE(ar.reviewer_id, ar.requested_by)
  WHERE ar.status IN ('approved', 'rejected', 'changes_requested');

  -- ===== Notifications =====
  INSERT INTO public.notifications (user_id, title, body, type, link_sop_id, created_at)
  SELECT ar.requested_by, 'SOP ' || ar.status,
    'Your SOP "' || s.title || '" was ' || ar.status || ' by the reviewer.',
    CASE ar.status WHEN 'approved' THEN 'success' WHEN 'rejected' THEN 'error' ELSE 'warning' END,
    s.id, COALESCE(ar.decided_at, now())
  FROM public.approval_requests ar JOIN public.sops s ON s.id = ar.sop_id
  WHERE ar.status IN ('approved', 'rejected', 'changes_requested')
  AND NOT EXISTS (SELECT 1 FROM public.notifications);

  INSERT INTO public.notifications (user_id, title, body, type, link_sop_id, created_at)
  SELECT p.id, 'New SOP awaiting review', '"' || s.title || '" was submitted for approval.', 'info', s.id, s.updated_at
  FROM public.sops s JOIN public.profiles p ON p.role IN ('manager', 'admin')
  WHERE s.status = 'pending'
  AND (SELECT count(*) FROM public.notifications) < 5;
END $$;