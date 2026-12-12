# CampusConnect — Enterprise Multi-Tenant Campus Grievance, Helpdesk & Department Operations SaaS

**Document Type:** Academic Project Report (PL Review) & Commercial SaaS Product Brief  
**Product Name:** CampusConnect  
**Version:** 1.0 (Production-Ready)  
**Target Audience:** College Project Leads (PL), Academic Evaluators, University Administrators, EdTech Buyers & Institutional Clients  

---

## 1. Executive Summary

**CampusConnect** is a production-grade, **multi-tenant SaaS web application** built for universities, colleges, and educational groups to digitize and govern every student complaint, help request, and campus communication channel.

Instead of relying on physical office queues, scattered WhatsApp groups, or unorganized email threads—where complaints from different branches and departments get mixed up or ignored—CampusConnect provides **one unified platform** with strict data isolation at three levels:

1. **Institution-Level Isolation:** Multiple colleges/campuses run safely on the same platform without ever seeing or accessing each other's data.
2. **Department-Level Routing:** Every student request routes automatically to the right service desk (Academic, Examination, Accounts, Hostel, Transport, Library, Placement, IT Support, Administration).
3. **Sub-Department & Branch Isolation (Hierarchical Oversight):** Large departments (such as *Academic → CSE, CSE AI & ML, ECE, Mechanical*) can create dedicated sub-departments with separate **Department Portal login credentials**. Each branch HOD/in-charge only sees and resolves their own branch's tickets, while the **Main Department Head** retains complete visibility and authority to monitor, solve, or re-route tickets across all sub-departments underneath them.

---

## 2. Problem Statement (Why Colleges Need This)

Educational institutions typically suffer from five operational bottlenecks:
- **Branch & Department Cross-Mixing:** In multi-branch colleges, complaints for CSE, ECE, IT, or specific hostel blocks all land in one shared inbox—causing privacy leaks, confusion, and delayed accountability.
- **Zero Tracking & Accountability:** Students visiting administrative windows receive verbal promises with no ticket ID, SLA timer, or written resolution trail.
- **Unsecured Shared Credentials:** Generic department logins make it impossible to trace which officer accepted, updated, or resolved a case.
- **Manual Onboarding Friction:** Legacy college ERP modules take months to configure and lack modern self-service admin tools, brand customization, or OTP recovery.
- **High Infrastructure Cost:** Most campus ERPs require expensive dedicated servers rather than running efficiently on modern cloud/serverless infrastructure.

---

## 3. Core Architecture & User Portals

CampusConnect intentionally keeps onboarding simple with **three unified login portals**, dynamically scoped by **Institution ID** and role-based JWT tokens:

### A. Student Portal (`role: 'student'`)
- **Submit Complaints & Help Requests:** Select target department and (when configured) exact sub-department/branch, attach image/document evidence, and track status live.
- **Real-Time Audited Timeline:** View every stage (`Pending` → `Assigned` → `In Progress` → `Resolved` → `Closed` / `Rejected`) with timestamps and official remarks.
- **Feedback & Reopen Governance:** Rate resolved tickets (1–5 stars + remarks) or reopen unresolved issues with mandatory justification.
- **Targeted Announcements & Alerts:** Receive institution-wide and department-specific announcements plus real-time in-app notifications.

### B. Department & Sub-Department Portal (`role: 'staff'`)
- **Two-Tier Hierarchical Access (Using One Clean Portal):**
  - **Main Department Head:** Views **all** tickets across the main department and every sub-department beneath it; filters by sub-unit; creates/edits/disables sub-departments; issues or resets one-time portal credentials; re-routes misfiled tickets between sub-units; and can directly resolve or assign any sub-unit's ticket.
  - **Sub-Department Head / Branch Desk:** Logs into the **exact same Department Portal** with their own unit username or official email. Strictly locked (`HTTP 403` enforced on backend) to **only** tickets and notifications belonging to their assigned sub-department.
- **Operational Controls:** Update priority (`Low`, `Medium`, `High`, `Urgent`), assign staff officers, record public remarks, save private staff-only internal notes, publish department announcements, and export reports.

### C. Institution Admin Portal (`role: 'superadmin'`)
- **Institution Branding & Profile:** Manage college name, logo (upload or SSRF-safe website auto-fetch), address, contacts, and social links; includes a double-confirmed **Permanent Institution Delete** workflow that cleanly cascades across all 10 collections.
- **Department & Sub-Department Management:** Configure the 9 pre-seeded service departments or custom departments, create sub-departments with auto-generated strong passwords, and view one-time credential handoff cards.
- **Staff & Student Lifecycle Management:** Enroll/edit/bulk-import/disable students and staff, reset passwords, unlock accounts after failed login attempts, and bind staff to specific sub-departments.
- **Analytics & Security Audit Logs:** Live resolution metrics, SLA queue tracking, department workload distribution, and immutable timestamped audit trails of administrative actions.

---

## 4. Technical Stack & Engineering Highlights (For PL / Technical Review)

| Layer | Technology / Implementation |
|---|---|
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Motion, Responsive Light & Dark Mode |
| **Backend API** | Node.js, Express.js, TypeScript (`server.ts`), Modular DB & Security Services |
| **Database** | MongoDB Atlas (Mongoose 9) across 10 indexed multi-tenant collections + local JSON development mode |
| **Authentication** | JWT (`HttpOnly` secure cookies + Bearer header support), `bcryptjs` password hashing, OTP email password recovery |
| **Deployment** | Vercel-ready full-stack bundle (`vite build` + `esbuild` serverless API bundle in `vercel.json` / `api/index.js`) |
| **Email Engine** | Resend API & Nodemailer integration for OTPs, ticket updates, and credential notifications |

### Database Collections (All Tenant-Scoped by `institutionId`)
`institutions` · `departments` · `subdepartments` · `staffs` · `students` · `requests` · `notifications` · `announcements` · `auditlogs` · `otps`

### Enterprise Security Engineering
1. **Strict Multi-Tenant & Sub-Unit Scoping:** Every query and mutation verifies `institutionId` and `subDepartmentId` server-side—blocking cross-campus or cross-branch access at the API level (`403`/`404`).
2. **Hardened Auth & Session Controls:** Strong JWT secret validation in production, brute-force lockout protection (5 consecutive failed admin attempts), forced temporary-password rotation, and zero plain-text password storage or API leakage.
3. **XSS, CSRF & SSRF Defenses:** Helmet security headers, double-submit CSRF cookie protection, rate limiting on authentication/API routes, and DNS/socket-pinned SSRF protection when fetching institution logos from external URLs.
4. **Cloud Connection Efficiency:** Tuned serverless MongoDB pooling (`maxPoolSize: 3`, `minPoolSize: 0`, `maxIdleTimeMS: 30000`) paired with visibility-aware, staggered dashboard syncing to minimize database overhead and run smoothly even on free/low-cost cloud tiers.

---

## 5. Automated Testing & Quality Assurance

CampusConnect includes **11 automated test suites** (`npm test`) and strict TypeScript type-checking (`npm run lint`) verifying business rules and security boundaries without touching production data:
- Storage & configuration validation
- Tenant & student deletion cascade security
- JWT configuration & demo-credential security
- Application security headers, CSRF & SSRF protection
- Resilience, analytics & load benchmarking
- Institution provisioning & admin student management
- **Sub-Department Isolation & Main-Department Oversight Suite** (verifies unit credential issuance, email/username login, strict `HTTP 403` cross-unit blocking, ticket re-routing, and password reset)

---

## 6. Commercial Pitch & SaaS Value Proposition (For Selling to Colleges)

### Why Institutions Buy CampusConnect
- **Zero Per-College Setup Hassle:** New institutions can be provisioned in minutes with 9 ready-to-use departments, custom branding, and isolated admin credentials.
- **Solves Real Campus Politics & Friction:** Branch HODs love having private dashboards for their students, Deans/Principals love top-down oversight and SLA analytics, and NAAC/NBA accreditation reviews benefit from auditable grievance logs.
- **Ultra-Low Hosting Cost:** Built to run on serverless infrastructure (Vercel + MongoDB Atlas), allowing high profit margins per institutional license.

### Suggested Commercial Packaging
- **Standard Campus Plan (Single College):** Unlimited student tickets, 9+ departments, branch sub-departments, OTP recovery, audit logs, and custom college branding.
- **University / Group Plan (Multi-Campus):** Isolated tenant workspaces for every sister institute under one shared deployment, centralized provisioning CLI, and priority SLA support.
- **Add-On Services (High Margin):** Custom domain mapping (`helpdesk.college.edu`), branded SMTP/Resend setup, bulk student CSV onboarding, and annual maintenance contract (AMC).

---

## 7. Quick Demo Flow (3-Minute Live Walkthrough for PL or Client)

1. **Multi-Tenant Sign-In Screen:** Show institution selection, clean 3-tab gateway (`Student`, `Department`, `Admin`), and dark/light theme toggle.
2. **Admin Portal:** Show Institution Profile branding, **Manage Sub-Departments** with 1-click credential generation (`CSE`, `CSE AI & ML`, etc.), Staff/Student management, and Audit Logs.
3. **Student Ticket Submission:** Submit a complaint routed to `Academic → CSE AI & ML` with an attachment and show the live tracking timeline.
4. **Sub-Department Isolation vs. Main Head Oversight:**
   - Log in as `CSE AI & ML` → sees *only* its own ticket (sibling branches are invisible).
   - Log in as Main `Academic` Head → sees *all* sub-department tickets, re-routes or resolves directly, and manages units cleanly.
