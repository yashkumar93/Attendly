# Attendease — Attendance Management, Analytics & Classroom Engagement Suite

[![Next.js 16](https://img.shields.io/badge/Next.js-16.3.5-black?style=flat&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.2.8-blue?style=flat&logo=react)](https://react.dev/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-blue?style=flat&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat&logo=tailwindcss)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_·_Postgres_·_Realtime-emerald?style=flat&logo=supabase)](https://supabase.com/)
[![Chrome Extension](https://img.shields.io/badge/Chrome_Extension-Manifest_V3_(v1.1.0)-green?style=flat&logo=googlechrome)](https://developer.chrome.com/docs/extensions/mv3/)

**Attendease** is a full-stack attendance management, live synchronization, reporting, and classroom engagement platform built for educational institutions. It pairs a **Next.js 16 + Supabase** web application with an **AI attendance assistant**, **Google Sheets / CSV export engine**, an interactive **Fortune Wheel + Phone Remote**, and a **Manifest V3 Chrome Extension** that automates attendance syncing between the **CCBP Instructor Platform**, **Attendease**, and the **eFlow Geeta University ERP**.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Features & Modules](#features--modules)
  - [1. Role-Based Portal & Authentication](#1-role-based-portal--authentication)
  - [2. Automated Daily Period Scheduling (IST)](#2-automated-daily-period-scheduling-ist)
  - [3. Attendance Marking, Live Sync & Audit Trail](#3-attendance-marking-live-sync--audit-trail)
  - [4. Admin Master Data & Bulk CSV Import](#4-admin-master-data--bulk-csv-import)
  - [5. Analytics Dashboard & Natural-Language AI Queries](#5-analytics-dashboard--natural-language-ai-queries)
  - [6. AI Attendance Chatbot (Quick Mark)](#6-ai-attendance-chatbot-quick-mark)
  - [7. Export Engine (CSV & Google Sheets)](#7-export-engine-csv--google-sheets)
  - [8. Fortune Wheel, Phone Remote & History](#8-fortune-wheel-phone-remote--history)
  - [9. Site-Wide Dark Mode](#9-site-wide-dark-mode)
  - [10. Chrome Extension (CCBP & eFlow Sync)](#10-chrome-extension-ccbp--eflow-sync)
- [Database Schema](#database-schema)
- [Application Routes & API Endpoints](#application-routes--api-endpoints)
- [Project Structure](#project-structure)
- [Environment Variables](#environment-variables)
- [Local Development & Deployment](#local-development--deployment)
- [Chrome Extension Setup & Usage](#chrome-extension-setup--usage)
- [Troubleshooting](#troubleshooting)

---

## Architecture Overview

```
┌──────────────────────────────────┐
│     CCBP Instructor Platform     │
│  (niat-instructor-platform)      │
└────────────────┬─────────────────┘
                 │ 1. Extension scrapes absentees from "Review Attendance"
                 │    (POST /api/extension/submit or direct Supabase REST fallback)
                 ▼
┌──────────────────────────────────┐      ┌──────────────────────────────┐
│        Attendease Web App        │◄────►│        Supabase Cloud        │
│   Next.js 16 App Router + SSR    │      │ Auth · Postgres RLS ·        │
│  (Dashboard, AI Chat, Analytics, │      │ Realtime Broadcast/Presence  │
│   Sheets Export, Fortune Wheel)  │      └──────────────┬───────────────┘
└────────────────┬─────────────────┘                     │
                 │                                       │
    Phone Remote │ (Realtime Broadcast/Presence)         │ 2. Extension fetches
    (< 768px)    ▼                                       │    period absentees
┌──────────────────────────────────┐                     ▼
│     Projector Fortune Wheel      │      ┌──────────────────────────────┐
│   /dashboard/wheel/[periodId]    │      │   eFlow Geeta University ERP │
└──────────────────────────────────┘      │   (attendance_workbench)     │
                                          └──────────────┬───────────────┘
                                                         │ 3. Auto-clicks Absent
                                                         ▼
                                               Instructor reviews & submits
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend & Routing** | Next.js `16.3.5` (App Router), React `19.2.8`, TypeScript `5`, Tailwind CSS `4` |
| **Auth & Database** | Supabase (`@supabase/ssr`, `@supabase/supabase-js`) — Postgres with RLS, Cookie SSR auth, Realtime |
| **AI Providers** | Google Generative AI (`@google/generative-ai`, default `gemini-3.1-flash-lite`) & Groq (`groq-sdk`, default `openai/gpt-oss-20b`) |
| **Spreadsheets & Parsing** | `googleapis` (Google Sheets API v4 & Drive API v3), `papaparse` |
| **Browser Extension** | Chrome Extension Manifest V3 (`popup.html`, `popup.js`, `content.js`, `eflow-content.js`) |

---

## Features & Modules

### 1. Role-Based Portal & Authentication
- **Supabase Auth + Request Proxy:** [`src/proxy.ts`](src/proxy.ts) refreshes Supabase auth cookies, protects `/dashboard/*` routes, returns `401 JSON` for unauthenticated `/api/*` calls, and enforces `admin`-only access on `/dashboard/admin/*`.
- **Roles (`profiles.role`):**
  - `admin` — Full access to attendance, daily schedules, students, instructors, classes, subjects, analytics, audit trail, exports, and wheel tools.
  - `instructor` — Instructor attendance portal, quick mark, analytics, audit trail, exports, and Fortune Wheel.
- **Session Timeout & Profile Modal:** [`SessionTimeout.tsx`](src/components/auth/SessionTimeout.tsx) enforces an inactivity timeout (30 min redirect to `/login?timeout=true`), and [`ProfileModal.tsx`](src/components/ui/ProfileModal.tsx) lets staff inspect profile details and update passwords.

### 2. Automated Daily Period Scheduling (IST)
- **Standard Timetable ([`src/lib/period-config.ts`](src/lib/period-config.ts)):** Configured in IST (`UTC+5:30`) for Monday–Saturday (`ACTIVE_DAYS = [1..6]`):
  - **Period 1:** `09:20 – 10:10 AM`
  - **Period 2:** `10:10 – 11:00 AM`
  - **Period 3:** `11:00 – 11:50 AM`
  - **Period 4:** `11:50 AM – 12:40 PM` *(Lunch break: `12:40 – 01:30 PM`)*
  - **Period 5:** `01:30 – 02:20 PM`
  - **Period 6:** `02:20 – 03:10 PM`
  - **Period 7:** `03:10 – 04:00 PM`
- **Auto-Creation:** [`ensureDailyPeriods`](src/app/actions/auto-schedule.ts) and [`GET /api/cron/create-periods`](src/app/api/cron/create-periods/route.ts) (secured via `CRON_SECRET`) automatically ensure all 7 periods exist per class for today and upcoming days.

### 3. Attendance Marking, Live Sync & Audit Trail
- **Period Attendance Register ([`src/app/dashboard/attendance/[periodId]/page.tsx`](src/app/dashboard/attendance/[periodId]/page.tsx)):**
  - Fast default-present workflow: tap absent students and submit, or batch-edit an already-submitted period.
  - Individual student status toggles with mandatory/optional **remarks** (`+ Remark`).
  - Filter tabs (`All`, `Present`, `Absent`, `Remarks`) and search across student name, roll number, and remark text.
  - **Live Multi-User Sync:** Subscribes to Supabase `postgres_changes` on `attendance` plus `broadcast` events (`attendance-period-{periodId}` and `audit-trail-sync` via `httpSend`) so all connected admins and instructors stay in sync.
- **Audit Trail ([`src/app/dashboard/audit/page.tsx`](src/app/dashboard/audit/page.tsx)):**
  - Logs every initial mark, batch correction, and single-student update in `attendance_history` with actor (`changed_by`), timestamp, previous/new status, and remark.
  - Filterable by class, date, search query, status changes, or remarks.

### 4. Admin Master Data & Bulk CSV Import
Located under `src/app/dashboard/admin/` and backed by [`src/app/actions/master-data.ts`](src/app/actions/master-data.ts):
- **Students ([`students/page.tsx`](src/app/dashboard/admin/students/page.tsx)):** Add, edit, activate/deactivate (`active` / `inactive`), and bulk-import students from CSV (`name`, `roll_number`, `class_id`, `contact`) using `PapaParse`.
- **Instructors ([`instructors/page.tsx`](src/app/dashboard/admin/instructors/page.tsx)):** Create auth users + staff profiles via `createAdminClient()` and manage active status.
- **Classes ([`classes/page.tsx`](src/app/dashboard/admin/classes/page.tsx))**, **Subjects ([`subjects/page.tsx`](src/app/dashboard/admin/subjects/page.tsx))**, and **Schedule ([`schedule/page.tsx`](src/app/dashboard/admin/schedule/page.tsx)):** Manage cohorts, subjects, and custom/daily period schedules.

### 5. Analytics Dashboard & Natural-Language AI Queries
- **Analytics ([`src/app/dashboard/analytics/page.tsx`](src/app/dashboard/analytics/page.tsx) & [`src/app/actions/analytics.ts`](src/app/actions/analytics.ts)):**
  - Filterable across `today`, `7d`, `30d`, and `all` ranges, plus class filtering.
  - **AI Query Assistant (`askAnalyticsAIAction`):** Ask natural-language questions about attendance trends, chronic absentees, and period summaries.

### 6. AI Attendance Chatbot (Quick Mark)
- **Floating Assistant ([`ChatBubble.tsx`](src/components/ui/ChatBubble.tsx), [`ChatPanel.tsx`](src/components/ui/ChatPanel.tsx), [`src/app/actions/chatbot.ts`](src/app/actions/chatbot.ts)):**
  - Accessible from the floating action button or the **Quick Mark** sidebar action (`open-quick-mark` event).
  - Stateful conversational flow supporting class & period selection, "all present" shortcuts, absent student parsing with 3-tier fuzzy name matching ([`src/lib/fuzzy-match.ts`](src/lib/fuzzy-match.ts)), ambiguity resolution, confirmation cards, and quick analytics queries.

### 7. Export Engine (CSV & Google Sheets)
- **Endpoint & Helpers:** [`POST /api/export`](src/app/api/export/route.ts), [`src/lib/google/sheets.ts`](src/lib/google/sheets.ts), [`src/app/actions/export.ts`](src/app/actions/export.ts), [`src/app/dashboard/export/page.tsx`](src/app/dashboard/export/page.tsx).
- **Three Export Formats:**
  - `csv` — Direct `.csv` file download for a period, date, or date range.
  - `sheets` — Formatted single-tab Google Sheet export via Google Service Account (into `GOOGLE_SPREADSHEET_ID` or newly created/shared sheet).
  - `sheets_bulk` — Generates **7 session sub-sheets** (`1st Session` through `7th Session`) in a continuous date-matrix layout across a date or range, recording each export in `export_logs`.

### 8. Fortune Wheel, Phone Remote & History
- **Canvas Wheel ([`FortuneWheel.tsx`](src/components/ui/FortuneWheel.tsx)):**
  - High-DPI HTML5 Canvas wheel with metallic rim, animated bulbs, flapper spring physics, Web Audio API flapper ticks, and custom MP3 reveal audio ([`public/sounds/fahhhhh.mp3`](public/sounds/fahhhhh.mp3)).
  - **Fairness Engine ([`src/lib/wheel/algorithm.ts`](src/lib/wheel/algorithm.ts)):**
    - `Smart fair` — Cryptographically random weighted selection (`W0 = 1.0`, penalty `P = 0.20`, recovery `R = 0.25`, floor `W_MIN = 0.02`, small-pool 10% minimum cap, and `CROSS_SESSION_MEMORY = 5`).
    - `Random` — Uniform random picks.
    - `Round robin` — Cycles through all present students before repeating.
  - **Zero-Lag In-Memory Spins:** All spins, weight updates, and undos happen in memory during class and batch-save once when the session closes (via `saveWheelSession` in [`src/app/actions/wheel.ts`](src/app/actions/wheel.ts) or `navigator.sendBeacon` fallback to [`POST /api/wheel/save`](src/app/api/wheel/save/route.ts)).
  - **Customize ("Modify wheel"):** Switch selection mode, spin duration (`3.0s – 10.0s`), sound toggle, and **Wheel labels** (`Roll no.` vs `First name` — automatically skipping leading `MD` / `MD.` prefixes so the second name is displayed, auto-scaled to fit each slice).
  - **Outcome Tagging:** Tag winners as `Answered`, `Skipped`, `Confused`, or `No response`, or click `Undo` to restore weights.
- **Standalone Projector Route:** [`/dashboard/wheel/[periodId]`](src/app/dashboard/wheel/[periodId]/page.tsx) opens directly into a fullscreen wheel without the dashboard sidebar.
- **Phone Remote Controller:**
  - [`WheelRemote.tsx`](src/components/ui/WheelRemote.tsx), [`/dashboard/wheel-remote`](src/app/dashboard/wheel-remote/page.tsx), and [`/dashboard/wheel-remote/[periodId]`](src/app/dashboard/wheel-remote/[periodId]/page.tsx).
  - Screens `< 768px` auto-detect as remote controllers; larger screens act as the projector display.
  - Uses Supabase Realtime Broadcast & Presence (`remoteTypes.ts`) so the instructor can trigger spins, set outcomes, undo, and change wheel settings directly from their phone while the classroom projector animates live.
- **Wheel History:** [`/dashboard/wheel-history`](src/app/dashboard/wheel-history/page.tsx) groups wheel sessions by date and time and lazily fetches spin details (`getSessionSpins`) only when a session is expanded.

### 9. Site-Wide Dark Mode
- **Zero-Flash Theme System:** [`ThemeProvider.tsx`](src/components/ui/ThemeProvider.tsx) (using `useSyncExternalStore`) + pre-paint `<head>` script in [`src/app/layout.tsx`](src/app/layout.tsx) + `:root.dark` CSS variables and Tailwind v4 `@custom-variant dark` in [`src/app/globals.css`](src/app/globals.css).
- **Accessible Everywhere:** [`ThemeToggle.tsx`](src/components/ui/ThemeToggle.tsx) is available in the desktop sidebar footer, the mobile top bar, and the [`/login`](src/app/login/page.tsx) header, persisting across reloads and tabs via `localStorage` (`attendease-theme`).

### 10. Chrome Extension (CCBP & eFlow Sync)
- **Manifest V3 Extension ([`extension/`](extension/manifest.json)):**
  - **CCBP Mode (`niat-instructor-platform.ccbp.in`):** Scrapes absent names from the CCBP "Review Attendance" modal ([`content.js`](extension/content.js)), allows manual chip edits, auto-detects the active IST period, submits via `POST /api/extension/submit` (with direct Supabase REST fallback), and provides a **Spin the Wheel** button on the results screen that opens `/dashboard/wheel/{periodId}` directly.
  - **eFlow Mode (`eflow.geetauniversity.com`):** Fetches absent students for the active period from Attendease and auto-marks them absent on the eFlow Attendance Workbench ([`eflow-content.js`](extension/eflow-content.js)) using fuzzy name + roll-suffix matching, leaving final submission to the instructor.

---

## Database Schema

All application tables live in the `public` schema on Supabase Postgres with Row-Level Security (RLS) enabled:

| Table | Description |
| :--- | :--- |
| `profiles` | Staff metadata linked to `auth.users` (`id`, `role`, `full_name`, `contact`, `subjects_qualified`, `is_active`) |
| `classes` | Cohorts / classes (`id`, `class_name`) |
| `subjects` | Subject catalog (`id`, `subject_name`) |
| `students` | Student roster (`id`, `name`, `roll_number`, `class_id`, `contact`, `status`) |
| `periods` | Scheduled daily lecture/lab slots (`id`, `date`, `class_id`, `subject_id`, `instructor_id`, `period_number`, `start_time`, `end_time`, `period_type`, `created_by`) |
| `attendance` | Attendance records per student & period (`period_id`, `student_id`, `status`, `marked_by`, `marked_at`, `last_modified_by`, `last_modified_at`, `remark`) |
| `attendance_history` | Immutable audit trail (`attendance_id`, `period_id`, `student_id`, `previous_status`, `new_status`, `changed_by`, `changed_at`, `remark`) |
| `export_logs` | Log of CSV / Google Sheets exports (`scope_description`, `google_sheet_url`, `exported_by`, `exported_at`) |
| `wheel_sessions` | Completed Fortune Wheel sessions (`date`, `period_id`, `class_id`, `subject_id`, `teacher_id`, `fairness_mode`) |
| `wheel_spins` | Recorded spins per session (`session_id`, `spin_no`, `winner_student_id`, `candidate_ids`, `weights_snapshot`, `outcome_tag`, `undone`) |
| `student_fair_weights` | Cross-session student fairness weights (`class_id`, `subject_id`, `student_id`, `weight`, `pick_count`, `last_picked_at`) |

---

## Application Routes & API Endpoints

### Web Routes
| Route | Access | Description |
| :--- | :--- | :--- |
| `/` | Public | Redirects to `/dashboard` if signed in, otherwise `/login` |
| `/login` | Public | Staff sign-in page with dark mode toggle |
| `/dashboard` | Authenticated | Role-aware dashboard overview & quick links |
| `/dashboard/instructor` | Instructor | Instructor home redirect / overview |
| `/dashboard/instructor/attendance` | Instructor | Daily period cards & attendance launcher |
| `/dashboard/admin/attendance` | Admin | Multi-class daily attendance overview |
| `/dashboard/admin/schedule` | Admin | Period timetable & schedule management |
| `/dashboard/admin/students` | Admin | Student CRUD & CSV bulk import |
| `/dashboard/admin/instructors` | Admin | Instructor account & profile management |
| `/dashboard/admin/classes` | Admin | Class management |
| `/dashboard/admin/subjects` | Admin | Subject management |
| `/dashboard/attendance` | Authenticated | Attendance index |
| `/dashboard/attendance/[periodId]` | Authenticated | Period register, remarks, live sync, export & Fortune Wheel launcher |
| `/dashboard/analytics` | Authenticated | Attendance analytics & AI query interface |
| `/dashboard/audit` | Authenticated | Global attendance modification & remark audit log |
| `/dashboard/export` | Authenticated | CSV & Google Sheets export center (`/dashboard/admin/export` redirects here) |
| `/dashboard/wheel/[periodId]` | Authenticated | Standalone fullscreen Fortune Wheel (no sidebar) |
| `/dashboard/wheel-history` | Authenticated | Date/time-grouped wheel sessions with lazy-loaded spin history |
| `/dashboard/wheel-remote` | Authenticated | Auto-discovery page for connecting a phone remote to an active projector |
| `/dashboard/wheel-remote/[periodId]` | Authenticated | Direct-link phone remote controller for a period |

### API Endpoints
| Endpoint | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/cron/create-periods` | `Bearer CRON_SECRET` (if set) | Auto-creates daily period slots (`?days=2` default) |
| `POST /api/export` | Authenticated (`admin` \| `instructor`) | Generates `csv`, `sheets`, or `sheets_bulk` (7-session matrix) exports |
| `GET/POST /api/extension/submit` | `x-extension-key` (`SUPABASE_SERVICE_ROLE_KEY`) | Fetches schedule metadata (`GET`) or submits CCBP-scraped absences (`POST`) |
| `POST /api/wheel/save` | Authenticated session cookie | Beacon/keepalive fallback to persist in-memory wheel spins on tab close |

---

## Project Structure

```text
attendance_management/
├── extension/                       # Chrome Extension (Manifest V3, v1.1.0)
│   ├── manifest.json
│   ├── popup.html / popup.css / popup.js
│   ├── content.js / content.css     # CCBP scraper
│   ├── eflow-content.js             # eFlow auto-marker
│   └── icons/
├── public/
│   ├── attendance-register.webp
│   └── sounds/fahhhhh.mp3           # Fortune Wheel reveal audio
├── src/
│   ├── proxy.ts                     # Auth session refresh & route/role guards
│   ├── app/
│   │   ├── globals.css              # Design tokens, light/dark themes, utility classes
│   │   ├── layout.tsx               # Root layout, FOUC-free theme script & ThemeProvider
│   │   ├── login/                   # Staff login page
│   │   ├── api/                     # cron, export, extension, wheel save routes
│   │   ├── actions/                 # Server Actions (attendance, analytics, chatbot, export, master-data, schedule, wheel, auto-schedule)
│   │   └── dashboard/               # All authenticated pages + standalone wheel layout
│   ├── components/
│   │   ├── auth/SessionTimeout.tsx
│   │   └── ui/                      # Sidebar, ThemeProvider, ThemeToggle, FortuneWheel, WheelRemote, ChatBubble, ChatPanel, Modal, ProfileModal, ToastProvider, EmptyState, RegisterMark
│   └── lib/
│       ├── constants/staff.ts
│       ├── fuzzy-match.ts           # Student name/roll matching & aliases
│       ├── google/sheets.ts         # Google Sheets & Drive integration
│       ├── period-config.ts         # IST period timings & helpers
│       ├── supabase/                # client.ts, server.ts, admin.ts
│       ├── types/                   # database.ts, chatbot-types.ts
│       └── wheel/                   # algorithm.ts, remoteTypes.ts, saveSession.ts
├── attendease-extension-v1.1.0.zip  # Packaged Chrome extension archive
├── package.json
└── tsconfig.json
```

---

## Environment Variables

Create a `.env.local` file in the project root:

```env
# Required — Supabase
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Optional — AI Chatbot & Analytics AI
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.1-flash-lite
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b

# Optional — Google Sheets Export
GOOGLE_SERVICE_ACCOUNT_EMAIL=your_service_account_email
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_SPREADSHEET_ID=your_master_spreadsheet_id_or_url
GOOGLE_SHEETS_SHARE_EMAIL=your_email_to_share_created_sheets_with

# Optional — Scheduled Cron Auth
CRON_SECRET=your_cron_bearer_secret
```

---

## Local Development & Deployment

### Prerequisites
- **Node.js** v20+ (v24 recommended) and **npm**

### Commands

```bash
# 1. Install dependencies
npm install

# 2. Start development server (http://localhost:3000)
npm run dev

# 3. Type-check & lint
npx tsc --noEmit --project tsconfig.json
npm run lint

# 4. Build & start production server
npm run build
npm run start
```

---

## Chrome Extension Setup & Usage

### Installation
1. Open `chrome://extensions/` in Google Chrome (or any Chromium browser).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select either:
   - the [`extension/`](extension/) directory directly, or
   - the extracted contents of `attendease-extension-v1.1.0.zip`.
4. Pin **Attendease – CCBP & eFlow Sync** to your toolbar.

> After pulling extension changes, click **Reload (↻)** on the extension card in `chrome://extensions/`.

### Workflow A — CCBP Scrape + Spin the Wheel
1. Open your lecture on `https://niat-instructor-platform.ccbp.in` and open the **Review Attendance** modal.
2. Click the **Attendease** extension icon; it switches to the **Absent** tab, scrapes names into editable chips, and auto-selects the active IST period.
3. Click **Submit Attendance**.
4. From the results screen, click **Spin the Wheel** to open `/dashboard/wheel/{periodId}` directly in fullscreen projector mode, or **Open Period in Attendease** to view the register.

### Workflow B — eFlow Auto-Mark
1. Open `https://eflow.geetauniversity.com/academic_v2/attendance_workbench` and load your batch grid.
2. Click the **Attendease** extension icon (it detects eFlow and switches to **eFlow Sync** mode).
3. Confirm the class/period and fetched absent list, then click **Auto-Mark Absent**.
4. Review the marked cards on eFlow and click **All Done** on the eFlow page to submit.

---

## Troubleshooting

- **Extension says "Unsupported Page":** Make sure the active tab URL is on `niat-instructor-platform.ccbp.in` or `eflow.geetauniversity.com`.
- **Google Sheets export fails with quota or permission error:** Google Service Accounts have 0 Drive storage quota; set `GOOGLE_SPREADSHEET_ID` in `.env.local` to an existing Google Sheet and share it with `GOOGLE_SERVICE_ACCOUNT_EMAIL` as **Editor**.
- **Wheel shows "At least 2 students must be present":** Submit attendance for the period first so at least two students are marked `Present`.
- **Admin pages redirect to `/dashboard`:** Ensure the user's row in `public.profiles` has `role = 'admin'` (and refresh/re-login if recently updated).
