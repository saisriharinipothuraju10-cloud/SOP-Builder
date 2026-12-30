# Project memory

## Product intent & audience

- SOP Builder for Teams Productivity: centralized platform to create, manage, approve, update, and share Standard Operating Procedures; audience is organizations/teams across roles (Admin, Manager, Employee).
- Full workflow app, production-quality demo: dashboard, SOP library, rich-text editor, approval queue, versioning, comments, notifications, PDF export, admin panel.
- Stack: Vite + React, Tailwind, lucide-react icons, `@/` path alias. Realistic seed data (4 departments, 6 SOPs across workflow stages).

## Brand personality & voice

- Professional, polished SaaS product feel; helpful and team-oriented.
- Demo accounts for the three roles; sign-in screen offers one-click credential cards (credentials stored securely, never in memory).

## Visual design & UX direction

- Emerald-and-slate SaaS aesthetic with light/dark mode; responsive mobile → desktop.
- Dashboard: stat cards (total/approved/pending/rejected/draft), status breakdown chart, recent activity, recently updated SOPs. Watch icon contrast on pale backgrounds.
- Library: keyword search plus filters (status, department, category) and sorting; rows open detail.
- Editor: rich text (headings, bold, numbered steps, quotes, undo) via Tailwind typography plugin; title, summary, department, category.
- Detail: version history with side-by-side version compare, threaded comments.
- Live notification bell with unread badge + notifications page.

## Decisions, constraints & rationale

- Approval workflow: employees submit drafts; managers/admins approve, reject, or request changes with a note; rejected/changes-requested SOPs can be revised and resubmitted (re-enters queue).
- Every save creates a new version with a change description; versions keep author, date, change note.
- Approved SOPs export as formatted PDF (download/share).
- Admin panel (admin only): user role changes, department assignment, add/remove departments.
- Toast system: component renamed `ToastStack` so `Toast` type name stays free.
- App.tsx rebuilt cleanly after a syntax error; build and typecheck currently pass.
- Auth exists (sign-in, three role-based demo accounts); keep credentials in secure storage, never in code/memory.
- Runtime click-through not yet verified — only build/DB setup confirmed.

## Open questions & assumptions

- Any further features desired (e.g., search within SOP bodies, approval delegation, audit log)?
- Dark mode default preference and exact brand palette refinement?
- Whether PDF export needs templating/branding customization.