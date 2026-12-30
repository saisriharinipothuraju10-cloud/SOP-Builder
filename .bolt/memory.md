# Project memory

## Product intent & audience

- SOP Builder for Teams Productivity: centralized platform to create, manage, approve, update, and share SOPs; audience is teams/organizations across roles (Admin, Manager, Employee).
- Full workflow app: dashboard, SOP library, rich-text editor, approval queue, versioning, comments, notifications, PDF export, admin panel.
- Stack: Vite + React + TypeScript, Tailwind, lucide-react, `@/` path alias. Backend is Supabase (PostgreSQL + auth + server-side policies/RLS) — real DB operations, not static screens.
- User's broader ambition: full-stack, production-grade app (not just visual demo); pasted review suggested Java Spring Boot + MySQL — rejected as impossible in this browser-only environment; Supabase covers that backend role.

## Brand personality & voice

- Professional, polished SaaS feel; helpful and team-oriented.
- Sign-in offers one-click demo credential cards for the three roles (credentials live in secure storage only, never in code/memory).

## Visual design & UX direction

- Emerald-and-slate SaaS aesthetic with light/dark mode; responsive mobile → desktop.
- Dashboard: stat cards (total/approved/pending/rejected/draft), status breakdown chart, recent activity, recently updated SOPs. Watch icon contrast on pale backgrounds.
- Library: keyword search plus filters (status, department, category) and sorting.
- Editor: rich text via Tailwind typography plugin; title, summary, department, category.
- Detail: version history with side-by-side compare, threaded comments, PDF export.
- Live notification bell with unread badge + notifications page.

## Decisions, constraints & rationale

- Approval workflow: employees submit drafts; managers/admins approve, reject, or request changes with a note; rejected SOPs can be revised and resubmitted.
- Every save creates a new version with author, date, change note.
- Admin panel: role changes, department assignment, add/remove departments.
- Backend enforced via Supabase: DB functions restricted to auth context (not web-callable), audit-log insert policy tightened — security review reports zero findings; do not reintroduce permissive policies.
- Demo accounts were recreated after sign-in failed ("Database error finding user"); passwords meet auth requirements (min 12 chars, no breached passwords). Never store credentials in memory.
- Friendly client-side error messages for auth failures; signup creates profile row via DB trigger (verified working with a test user).
- Toast component named `ToastStack` to keep `Toast` type name free.
- Build and typecheck pass; runtime sign-in still awaiting user verification in preview.

## Open questions & assumptions

- User may still push for Java backend — reiterate environment constraint if raised.
- Advanced features from pasted plan (AI SOP generator, quality scoring, interactive execution, assessments, change impact analysis, analytics) not yet built — candidates for next work.
- PDF export templating/branding needs? Dark mode default and palette refinement?
- Automated tests: no test suite yet.