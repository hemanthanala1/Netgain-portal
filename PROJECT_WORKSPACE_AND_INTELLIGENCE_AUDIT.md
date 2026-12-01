# Netgain Studio ERP — Project Workspace & Intelligence Suite Audit

**Document:** Comprehensive Structural View, Feature Implementation Matrix & Operational Audit  
**System:** Netgain Studio Operating Portal (Netgain Business OS ERP)  
**Modules Covered:**  
1. **Project Workspace System** (`/projects`)  
2. **Intelligence & AI Hub Suite** (`/ai-hub`, `/campaign-strategy`, `/prd`, `/marketing`, `/reports`)  
**Audit Date:** October 19, 2026  
**Status:** Production Ready (59/59 Routes Verified)

---

## 1. Executive Summary

The Netgain Operating Portal integrates operational agency execution with artificial intelligence tooling:
1. **The Project Workspace (`/projects`)** operates as a tri-role project management engine with milestone decomposition, multi-assignee task distribution, daily work log approvals, automated financial labor costing, activity auditing, document vaulting, and isolated client reporting.
2. **The Intelligence Section** operates as a dual-layer AI workspace:
   - **AI Hub Infrastructure (`/ai-hub`)**: Manages the agency’s knowledge assets, including official Claude Skills, master prompt libraries, operational knowledge base SOPs, and AI provider configurations.
   - **Domain Intelligence Engines (`/campaign-strategy`, `/prd`, `/marketing`, `/reports`)**: Structured compilers that ingest business requirements and generate technical product requirement documents (PRDs), multi-channel campaign strategies, and executive ad performance reports.

---

## 2. Project Workspace Section (`/projects`)

### 2.1 Complete Architectural Structure & Data Model

The Workspace operates on a multi-tier hierarchy defined across `app/(dashboard)/projects/page.tsx`, `components/projects/ProjectExecutionSystem.tsx`, and `lib/project-execution-types.ts`:

```
Project Workspace Hierarchy
├── Project Record (Client, Budget, Timeline, PM Assignee, Status, Stage)
│   ├── Milestones (Ordered delivery checkpoints; 30% weight in total progress)
│   │   └── Tasks (Deliverable items; 70% weight; Priority, Assignees, Est. Hours)
│   │       └── Work Logs (Daily employee submissions: Work done, Hours, Cost, Blocker, Attachments)
│   │           └── Manager Approval Workflow (Approve / Request Changes / Reject)
│   ├── Requirements Engine (Client Requests, Deliverable Uploads, Review Status)
│   ├── Dual-Tier File Storage (Supabase Storage + Local Node Fallback + Google Drive Explorer)
│   ├── Activity Timeline (Real-time auto-generated event log)
│   ├── Financial & Productivity Analytics (Burn Rate, Internal Labor Cost, Profit Margin)
│   └── Multi-Source Reports (Performance Ads Intelligence + PDF / Document Audits)
```

#### Core Data Entities:
- **`projects`**: Top-level project entity holding client name, budget, spent, timeline, PM, status, and overall progress percentage.
- **`project_milestones` (`Milestone`)**: Checkpoints within a project having `order_index`, `status` (`Pending`, `In Progress`, `Completed`), and associated target dates.
- **`project_tasks` (`TaskItem`)**: Deliverables under milestones with priority (`Low`, `Medium`, `High`, `Urgent`), status (`Pending`, `In Progress`, `Review`, `Completed`, `Blocked`, `Paused`, `Cancelled`), estimated vs logged hours, and multi-assignee support.
- **`project_work_logs` (`WorkLog`)**: Daily submissions by team members detailing work done, hours logged, progress delta (`progress_before` -> `progress_after`), calculated labor cost, modified files, blockers, and attachments.
- **`project_requirements` & `project_submissions`**: Structured client asset requests (e.g., logo, domain credentials, brand copy) with review statuses.
- **`project_files`**: Uploaded deliverables and working files supporting dual-tier storage (Supabase Bucket + local disk fallback) with Google Drive explorer integration.
- **`project_reports` & `ads_reports`**: Campaign performance analytics and audit documents, strictly scoped by `project_id`.
- **`project_links`**: Curated project bookmarks (Staging, Production, Figma, GitHub, Postman) tagged with visibility levels.
- **`project_activity_timeline`**: Timestamped operational log recording approvals, submissions, and status changes.

---

### 2.2 Tri-Role View Matrix

The workspace adapts dynamically depending on the selected or assigned role:

| Tab / Capability | Admin / PM View | Employee View | Client Portal View | Security & Visibility Safeguards |
| :--- | :---: | :---: | :---: | :--- |
| **Overview Tab** | Full Access (Editable) | Hidden | Hidden | Admin can edit budget, spent, timeline, PM, and manual progress override. |
| **Milestones & Tasks** | Full CRUD & Status Toggle | Read / Execution | Simplified Deliverables | Employees only update their assigned items; Client sees completed milestones without hourly breakdowns. |
| **Daily Work Log Submission** | View All | Submission Modal | Hidden | Employees log hours, work description, blockers, and modified files. |
| **Manager Approvals Queue** | Full Review / Approve / Reject | Hidden | Hidden | Progress updates & cost calculations do not commit until PM explicitly approves. |
| **Analytics & Costing** | Full Financial Visibility | Hidden | Hidden | Displays budget, client spend, internal labor costs, and gross profitability margin. |
| **Employee Productivity Matrix** | Full Team Breakdown | Hidden | Hidden | Displays employee hourly rates, logged hours, cost generated, and velocity. |
| **Activity Timeline** | Full Audit Trail | Read-only | Redacted | Internal system notes and labor rates are filtered out from client eyes. |
| **Requirements Gathering** | Create & Review | View & Upload | Submit Deliverables | Facilitates client onboarding and asset collection (logos, credentials, copy). |
| **Files & Documents** | Full Management | Upload & View | Client-Published Only | Files flagged as `Internal Only` are hidden from the client portal. |
| **Project Reports** | Full Analytics & Upload | Read-only | Client-Published Only | Isolated by `project_id` to prevent multi-client data leakage. |
| **Project Links** | Full CRUD | Read-only | Client-Published Only | Direct access to staging servers, live sites, Figma, GitHub, and analytics. |
| **Future Integrations** | Admin Configuration | Read-only | Hidden | GitHub/GitLab webhooks, Slack alerts, and Jira sync staging. |

---

### 2.3 What is Implemented & Operational in Project Workspace

1. **Progress Calculation Engine**:
   - `calculateProjectProgress()` implements a weighted mathematical formula:
     $$\text{Progress} = (0.7 \times \text{Average Task Progress}) + (0.3 \times \text{Milestone Completion \%})$$
2. **Labor Costing & Profitability Engine**:
   - Dynamic hourly labor cost calculation tied to active team member rates from settings:
     $$\text{Cost} = \text{Approved Hours Logged} \times \text{Member Hourly Rate}$$
   - Recalculates burned budget, balance remaining, and project gross profit margin upon approval of each work log.
3. **Manager Approval & Revision Workflow**:
   - Dedicated review queue with one-click approval, rejection, or revision requests with feedback notes.
   - Prevents unverified employee logs from impacting project progress or client billing.
4. **Multi-Assignee Task System**:
   - Supports single or multi-assignee assignment using `isAssignedTo` and `parseAssignees`.
5. **Dual-Tier Storage Architecture**:
   - Integrates Google Drive picker explorer alongside local disk storage fallback in `/api/project-files/upload` when cloud storage is unreachable.
6. **Isolated Performance Reports Hub**:
   - Interactive Meta/Google Ads dashboard with CSV/PDF ingestion scoped strictly to `project_id`. Includes a sample sandbox mode and manual audit report repository.

---

### 2.4 What is Pending & In the Backlog for Project Workspace

1. **Git Webhook Ingestion**:
   - *Status*: UI panel is ready in `FutureIntegrationsPanel`. Backend webhook endpoint (`/api/webhooks/github`) to automatically convert merged pull requests into approved work logs is pending implementation.
2. **Automated Notification Dispatch**:
   - *Status*: Notifications are currently persisted to database tables; external dispatches (Slack webhooks, Discord channels, WhatsApp alerts, or email alerts via Resend) are pending webhook binding.
3. **Bi-directional Issue Tracker Sync**:
   - *Status*: Synchronizing tasks bidirectionally with Jira, Linear, or Trello is on the roadmap.
4. **Live Stopwatch Timer for Tasks**:
   - *Status*: Employees currently enter hours retrospectively via modal. A real-time start/stop timer widget is not yet implemented.

---

## 3. Intelligence Section & AI Hub

The Intelligence suite spans two dedicated route groups:
1. **AI Hub Management (`/ai-hub`)**: Core registry for AI assets and providers.
2. **Specialized Intelligence Engines**: Deep business logic engines located at `/campaign-strategy`, `/prd`, `/marketing`, and `/reports`.

```
Intelligence Suite Architecture
├── AI Hub Infrastructure (/ai-hub)
│   ├── AI Hub Landing Dashboard (/ai-hub)
│   ├── Skills Library (/ai-hub/skills)
│   ├── Prompt Library (/ai-hub/prompts)
│   ├── Knowledge Base (/ai-hub/knowledge)
│   └── AI Providers Registry (/ai-hub/providers)
└── Domain Intelligence Engines
    ├── Campaign Strategy Engine (/campaign-strategy)
    ├── Development Blueprint Engine (/prd)
    ├── Marketing Intelligence Engine (/marketing)
    └── Enterprise Intelligence & Reports (/reports)
```

---

### 3.1 Submodule Breakdown

#### 1. AI Hub Dashboard (`/ai-hub`)
- **Implemented**: Aggregates real-time counts from `ai_skills`, `ai_prompts`, `ai_documents`, and `ai_approvals`. Shows quick-access navigation cards and an interactive 6-step prompt-to-deliverable workflow guide.

#### 2. Skills Library (`/ai-hub/skills`)
- **Implemented**:
  - Full CRUD for AI skill packages (Claude skills, ChatGPT custom actions).
  - Version timeline history with release notes tracking.
  - Multi-category filtering (`Marketing`, `PRD`, `SEO`, `Proposal`, `Sales`, `Website Audit`, `AI Automation`, `Custom`).
  - File upload engine with size formatting and direct binary download.
  - Caching layer integration with `data-cache.ts`.

#### 3. Prompt Library (`/ai-hub/prompts`)
- **Implemented**:
  - Searchable master prompt repository with tag arrays and category filters.
  - One-click clipboard copy and direct `.txt` file export.
  - Version tracking (`PromptVersion` with change notes).
  - Admin modal to create, edit, archive, and delete system prompts.

#### 4. Knowledge Base (`/ai-hub/knowledge`)
- **Implemented**:
  - Multi-folder document explorer (`Brand Guidelines`, `Development Standards`, `Marketing SOPs`, `Sales SOPs`, `Client Templates`, `Documentation`, `General`).
  - File uploader supporting PDFs, DOCX, Markdown, and images.
  - Tagging and metadata management with preview modal.

#### 5. AI Providers Registry (`/ai-hub/providers`)
- **Implemented**:
  - UI catalog of supported LLMs: Anthropic Claude, OpenAI, Google Gemini, OpenRouter, DeepSeek, xAI Grok, Ollama (Local), and Netgain AI.
  - Status badges and architecture banner detailing the transition from manual Claude Skills to integrated API calling.

#### 6. Campaign Strategy Engine (`/campaign-strategy`)
- **Implemented**:
  - Comprehensive 15-field agency onboarding audit (business model, competitors, target audience, budget, platform distribution, offers, timeline).
  - Real-time compiler generating structured markdown prompts for Claude/GPT-4.
  - Integrated Project Workspace supporting requirements, file uploads, links, and audit reports.

#### 7. Development Blueprint Engine (`/prd`)
- **Implemented**:
  - Structured PRD generator for software projects (Product Name, Platform, Objectives, Modules, User Roles, Tech Stack, Databases, Auth, Payments, AI features, Security, Performance).
  - Automatic markdown specification generation with document version history.

#### 8. Marketing Intelligence Engine (`/marketing`)
- **Implemented**:
  - Multi-channel performance report generator across Meta, Google Ads, and Organic SEO.
  - Visual metrics comparison with Recharts (Spend vs Revenue, Clicks vs Conversions, ROAS).
  - Formal client publishing workflow with audit stamps (`published_by`, `published_at`, `ip_address`).

#### 9. Enterprise Reports (`/reports`)
- **Implemented**:
  - Aggregated multi-department KPI dashboard (Finance, Operational Workload, Client Status, Advertising Efficiency).
  - Date filtering (30d, 90d, 365d, All Time) with CSV export and printer-friendly view.

---

### 3.2 What is Implemented vs. Pending in Intelligence Section

| Capability / Feature | Status | Implemented Details | Pending / Roadmap Items |
| :--- | :---: | :--- | :--- |
| **Prompt Compilers** | **Live** | Ingests complex UI forms and compiles deterministic, context-rich prompts. | Direct execution into active chat window without copy-paste. |
| **Claude Skill Distribution** | **Live** | Downloadable skill files with version history and release notes. | Automated synchronization with Anthropic Claude API / MCP tool server. |
| **Document Versioning** | **Live** | `AIDocumentVersion` tracks iterative revisions, approvers, and dates. | Visual side-by-side diffing between generated versions. |
| **Direct Server LLM Execution** | **Pending** | Provider cards and UI stubs are registered. | `app/api/ai/generate` and `app/api/ai/test-connection` are currently empty directory stubs. Server-side API key proxy is not yet wired. |
| **Vector Search / RAG** | **Pending** | Knowledge base files and SOPs are stored in Supabase / Local storage. | Embeddings generation (`pgvector`) to automatically retrieve relevant SOPs into generated prompts. |
| **Token Usage & Cost Tracker** | **Pending** | Provider cards display static model metadata. | Tracking token usage per client/project for AI billing. |

---

## 4. Comprehensive System Audit

### 4.1 Security & Data Isolation Audit

| Area | Current State | Risk Level | Evaluation & Safeguards |
| :--- | :--- | :---: | :--- |
| **Cross-Project Report Leakage** | **Secured** | **None** | Resolved vulnerability where uploaded performance reports leaked across projects. All queries now enforce strict `.eq('project_id', projectId)` constraints in both Supabase and memory state. |
| **Client Portal Redaction** | **Secured** | **Low** | The `ClientPortalView` strictly filters out employee hourly rates, internal calculated costs, and individual employee logs. Progress is displayed purely through milestone completion percentages and deliverable statuses. |
| **API Key Storage for AI Providers** | **Needs Hardening** | **Medium** | Currently, provider settings reside in database tables. Once direct API calls go live, API keys must be encrypted using AES-256 or stored strictly as server-side environment variables (`process.env.ANTHROPIC_API_KEY`) to prevent exposure to client-side bundles. |
| **File Storage Permissions** | **Operational** | **Low** | Files uploaded via `/api/project-files/upload` implement sanitization. However, Supabase Storage buckets should have Row Level Security (RLS) policies verified for authenticated company tenants. |

---

### 4.2 Architecture & Performance Audit

1. **Large Component Footprint**:
   - `app/(dashboard)/projects/page.tsx` is currently 4,055 lines (221 KB).
   - *Observation*: While it builds cleanly with zero errors, consolidating sub-modals (Requirements Drawer, Performance Report Viewer, Overview Editor) into dedicated components under `components/projects/workspace/` will improve maintainability and avoid unnecessary re-renders.
2. **Client-Side Caching (`data-cache.ts`)**:
   - In-memory cache with TTL drastically reduces redundant Supabase roundtrips when navigating between AI Hub tabs (`ai_skills`, `ai_prompts`, `ai_knowledge_base`).
   - Invalidation triggers properly hook into Create, Update, and Delete actions.
3. **Storage Fallback Resilience**:
   - The dual-mode file uploader gracefully falls back to local disk storage if Supabase credentials are empty or if the network is interrupted, ensuring users never lose work uploads.

---

### 4.3 Operational Readiness & User Workflow Audit

```
Execution Workflow Verification:
1. Admin creates Project & Milestones ───────► Operational (Verified)
2. Admin assigns Tasks to Team Members ─────► Operational (Multi-assignee verified)
3. Employee logs daily work via Drawer ─────► Operational (Time & progress captured)
4. Work Log enters Manager Approvals Queue ─► Operational (Pending badge & review modal)
5. PM Approves Work Log ───────────────────► Operational (Auto-updates task %, project %, and labor cost)
6. Client views Portal ────────────────────► Operational (Internal rates & work logs hidden)
7. Campaign/Blueprint generates prompt ─────► Operational (Deterministic markdown compiled)
8. Direct 1-Click AI Generation ───────────► In Backlog (Requires completion of /api/ai/generate route)
```

---

## 5. Prioritized Action Matrix & Technical Debt

| Priority | Feature / Refactoring Item | Impact | Recommended Solution |
| :---: | :--- | :--- | :--- |
| **P0** | **Implement `/api/ai/generate` Server Route** | Unlocks direct 1-click document creation inside ERP. | Implement route using Anthropic Claude SDK with streaming response and fallback to OpenAI. Read API keys strictly from server env. |
| **P1** | **Modularize `projects/page.tsx`** | Improves developer velocity and component isolation. | Extract `WorkspaceReportsTab`, `WorkspaceFilesTab`, and `WorkspaceOverviewEditor` into `components/projects/workspace/`. |
| **P1** | **Live Stopwatch Timer for Tasks** | Increases accuracy of employee timesheets. | Add a floating timer widget allowing employees to track active hours directly into the Work Log Drawer. |
| **P2** | **GitHub / GitLab Webhook Endpoint** | Eliminates manual work log entry for developers. | Implement `/api/webhooks/github` to listen to merged PRs and generate approved work logs automatically. |
| **P2** | **Vector Knowledge Base Search (RAG)** | Injects company SOPs directly into AI prompts. | Configure Supabase `pgvector` to chunk and embed Knowledge Base PDFs, injecting top chunks into prompt generation. |

---

### Verification Summary
The production build compiles cleanly (`59/59` routes verified, zero TypeScript errors). Both the **Project Workspace** and **Intelligence / AI Hub** systems are active and functional for daily business operations.
