# School Digital Project: Attendance & School Management System + Official School Website

> **For Claude Code:** This file is the complete project brief. Read it fully before writing code.
> It describes two products for one school, every feature agreed so far, the design system, the
> recommended tech stack, the data model, milestones and open questions. When something is not
> covered here, make the best call yourself and record it in `docs/DECISIONS.md` (D-016). Keep this file updated as decisions are made.
>
> **Feature tracking:** `docs/FEATURES.md` is the master feature checklist. **Rule changed by Ayush on 2026-12-10:**
> "Do whatever you feel best, don't ask my approval." Claude decides open design points itself (records them in
> `docs/DECISIONS.md`), and ticks a feature `[x] ✅` once it is built, covered by tests and checked in the running app.
> Ayush can reopen anything. Still ask before destructive or outward-facing actions (force-push, deleting data, sending messages).

---

## 0. Quick summary

| Item | Detail |
| --- | --- |
| Developer / owner | **Ayush Kathrotiya**, former student of the school (**Batch of 2022**) |
| Client | **Pravinkumar G. Vora School**, run by **Sai Kiran Charitable Trust** (Founder Trustee: Pravinkumar G. Vora) |
| Address | Mira Road (E), Thane – 401 107, Maharashtra |
| Phone / email | 022 2811 0819 · 022 2812 6375 · pgvoraschool@gmail.com |
| Motto | "Knowledge is Strength Supreme" |
| Board & sections | **Maharashtra State Board (SSC)**. Sections: **Pre-primary, Primary and Secondary** (exact class list to confirm: Nursery/Jr. KG/Sr. KG to Std 10) |
| Logo | Provided by Ayush on 2026-12-10 (`docs/assets/school-logo-original.png`, watermark removed). Web versions: `public/logo.png` (full, with motto) and `public/logo-emblem.png` (emblem + trust ribbon, used for icons and headers). Re-generate icons with `node scripts/generate-icons.mjs`. |
| School contact | Vaishali Ma'am (teacher at the school; first point of contact) |
| Region | Mira Road, Thane, **Maharashtra**, India (parents use English, Hindi and Gujarati) |
| Product 1 | **Digital Attendance & School Management System** (Proposal 1) |
| Product 2 | **Official School Website** (Proposal 2) |
| Status | Proposal sent, first in-person meeting done, school shared requirements. Development starting. |
| Priority order | 1) Attendance + parent notifications → 2) other system features → 3) website (website can run in parallel). **Fees/payments on hold** (Ayush, 2026-12-11, D-025). |

---

## 1. Background and why this exists

- Attendance is taken **manually**: calling names and writing in **physical registers**. It is slow, registers can be lost, and finding a student's past attendance is hard.
- Parents get updates through scattered channels (WhatsApp groups, diaries, circulars).
- The school has **no official website**. When the school's name is searched on Google, a **JustDial listing appears where the school's own website should be**. That listing is not controlled by the school, may show outdated details, and shows other listings too.
- Goal: give the school a simple, low-cost, modern digital system, built by an alumnus who stays reachable for support.

---

## 2. Requirements shared by the school (MUST HAVE)

These came directly from the school after the meeting. Each must be fully delivered.

| # | School's requirement | How we deliver it | Product |
| --- | --- | --- | --- |
| R1 | **Simple student absent notification** | Parents are notified automatically as soon as the teacher saves attendance. | System |
| R2 | **Present/absent notification to parents** | Every parent gets a daily status (Present or Absent). School can choose: notify both, or only absent. | System |
| R3 | **Notifications regarding events, exams, etc.** | Office/teachers create a notice once; all target parents receive it in their chosen language. | System |
| R4 | **Photos of each event + upcoming and past events photo data** | Event albums: upcoming events with date/time/details; past events archived with photos. Parents see in app; approved photos shown on website gallery. | System + Website |
| R5 | **Online fee payment, with current issues resolved** | Online payment via a trusted gateway (UPI, cards, net banking), instant receipts, office tracking, reminders. First investigate the school's current fee-payment problems and design around them. | System |
| R6 | **Examination result as soft copy (PDF)** | Each student's result available as a downloadable PDF, visible only to that student's parents; notification on publish. | System |

---

## 3. Product 1: Digital Attendance & School Management System

### 3.1 Users and roles

| Role | Device | Can do |
| --- | --- | --- |
| **Admin / Office staff** | Laptop/tablet (dashboard) + phone | Manage students, classes, teachers, houses; send notices; upload results & event photos; manage fees; view all attendance; download reports. |
| **Principal** | Laptop/tablet + phone | Everything Admin can view; whole-school dashboard; approve photos for public website (optional). |
| **Teacher** (class teacher / subject teacher) | Phone | Mark attendance for assigned classes; view student list & profiles; upload study materials & homework; send class notices. |
| **Parent / Guardian** | Phone | View **only their own children**: attendance, alerts, notices, event photos, fees & receipts, results PDF, study materials. Choose language. Contact class teacher. One parent can have **multiple children** in the school. |
| **Student** (optional, later) | Phone | View study materials, homework, notices, events. May use parent's login initially. |

**Strict rule:** a parent must never see another child's data. Teachers see only their assigned classes (configurable). Enforce in the database (row-level security), not just the UI.

### 3.2 Feature list

#### A. Digital attendance (core)
- Teacher opens app → sees **today's classes** → taps a class → sees the student list.
- **Everyone is Present by default**; the teacher taps only the **absent** students; then **Save Attendance**.
- Target: a full class marked in **under 30 seconds**.
- Summary counters on the marking screen: Present / Absent / Total.
- After saving: confirmation screen ("Attendance saved! took 28 seconds"), absent list, note that parents were notified, "Saved to school records. No register needed."
- Support **day-wise** attendance (default) and optionally **period-wise** (school to decide; see Open Questions).
- Teacher home screen: greeting, class & date, counters (periods today / marked / pending), list of today's classes with status (Done / Mark now / Later), quick actions (Mark Attendance, Upload Material, My Students, Send Notice).
- Allow edits to the same day's attendance (with audit log of who changed what and when).
- Absence reason tags (office/teacher can set later): Sick leave, Informed, Not informed.
- Must work on slow mobile data; keep payloads tiny. Offline marking with later sync is a **nice-to-have only**; do not promise it unless built.

#### B. Parent notifications (R1, R2)
- Triggered automatically when attendance is saved.
- Example messages:
  - Present: *"Aarav Patel was marked Present in Class 7-B today at 7:32 am."*
  - Absent: *"Ananya Joshi was marked Absent in Class 7-B today. Please contact the school if this is unexpected."*
- Channels:
  1. **App push notification** (free, default) via web push (PWA).
  2. **SMS** (optional, paid): approx. ₹0.11–₹0.25 per SMS + 18% GST; requires DLT registration and approved templates in India.
  3. **WhatsApp** (optional, paid): Meta utility message ~₹0.115 per message + GST + provider (BSP) fee.
- School setting: send **present + absent**, or **absent only**. Recommended default: push for both, SMS/WhatsApp for absent only (cost control).
- Messages in the parent's chosen language (EN / HI / GU).
- Lock-screen style alerts (as in mockups): "✅ Aarav reached school", "📝 New homework", "📢 Notice from school".
- Parent can toggle notification types: Attendance alerts, New homework, School notices.

#### C. Notices for events, exams, holidays, meetings (R3)
- Created by Admin/Teacher: title, body, category (**Event, Exam, Holiday, Circular, Meeting, Admissions**), target (whole school / class / section), optional **PDF attachment**, publish date.
- Parents receive a push notification; notices list with category tags and dates; "View PDF".
- Shown in parent's chosen language (store translations per notice: EN required, HI and GU optional; fall back to EN).
- Notices can optionally also appear on the public website (Notices & Events page), entered only once.

#### D. Event photos (R4)
- Events have: title, date/time, venue, description, status (**upcoming / past**), cover photo, album.
- **Upcoming events:** listed with date/time/details; reminder notification to parents.
- **Past events:** each keeps its photo album, building a multi-year archive.
- Upload by Admin/Teacher (multiple photos at once; compress/resize on upload).
- **Privacy:** albums in the app are visible only to logged-in parents. Only photos **approved** by the school are shown publicly on the website (`is_public` flag per photo or album).

#### E. Online fee payment (R5)
- Parent sees fee due per child (term/installment), pays via **UPI, debit/credit card or net banking** through a payment gateway (recommend **Razorpay**; alternatives PayU, Cashfree, PhonePe PG).
- **Auto-generated receipt** (PDF) stored in app.
- Office view: paid / pending / overdue per student and per class; **one-tap reminders**; export.
- Verify payments via **gateway webhooks** (never trust client-side success alone); idempotent handling; reconciliation report.
- **Investigate current problems first** (see Open Questions) and design to avoid them.
- Gateway charges a per-transaction fee as per provider rates (school decides who bears it).

#### F. Examination results as PDF (R6)
- Office uploads result PDFs per student (bulk upload with roll-number file naming, e.g. `7B_12.pdf`), or later generate PDFs from marks.
- Parent sees and downloads only their child's result. Push notification on publish.
- Store in private storage; serve via short-lived signed URLs.

#### G. Student profiles (teacher/office view)
Fields shown when a teacher taps a student:
- Name, photo/initials avatar, **Roll No.**, **Class & Section**, **House** (Red / Blue / Green / Yellow, colour-coded), Date of birth, Blood group, Admission No.
- Parents/Guardian: names, relation, phone numbers with **call button**.
- Address.
- Stats: Attendance %, last result, awards.
- **Attendance history:** present/absent counts, overall %, **month-wise bar chart**, recent absences with reason tags, **Download report (PDF)**.
- Class list: search by name/roll no., **filter by house**, house colour pill next to each student.

#### H. Study materials
- Organised by **class → subject → chapter**.
- Types: **Notes (PDF), Video (YouTube link), Homework, Test**.
- Teacher upload screen: Class, Subject, Title, Type, file picker, toggle "Notify parents & students", "Upload & Share".
- Subject grid (e.g. English, Maths, Science, Social Studies, Gujarati, Hindi) with file counts; "Recently added".
- Parent/student view: "Due this week" homework list, "New from teachers", in-app PDF viewer with Download / Share.

#### I. Multi-language (EN / हिंदी / ગુજરાતી)
- Every parent screen switchable between **English, Hindi and Gujarati**; choice saved per user.
- UI strings via i18n files (`en.json`, `hi.json`, `gu.json`). User-generated content (notices) has optional translations.
- All Hindi/Gujarati strings must be **reviewed by a native speaker** before launch.
- Use fonts that render Devanagari and Gujarati correctly (e.g. Noto Sans Devanagari, Noto Sans Gujarati).

#### J. Office / Principal dashboard (desktop)
- Sidebar: Dashboard, Attendance, Students, Teachers, Study Materials, Notices, Events & Photos, Fees, Results, Reports, Settings.
- KPI cards: Students present today (e.g. 582/620, 93.9%), Absent today (parents notified), Classes marked (15/15, time completed), Teachers present.
- **Class-wise attendance today** table with progress bars and Marked/Pending status.
- **House-wise attendance** bars (Red, Blue, Green, Yellow).
- **Absent 3+ days this month** list (chronic absence alert).
- Global search: student, class or teacher.
- Reports: daily/monthly attendance per class/student (PDF/Excel export), fee collection, notices sent.

#### K. Contact class teacher
- Parent profile screen shows class teacher's name/subject with a message or call action (decide: in-app message vs WhatsApp link vs phone; see Open Questions).

### 3.3 Non-functional requirements
- **Works on any phone:** mobile-first **PWA** (installable from browser, "Add to Home Screen"). No app-store dependency. Native Android app on Play Store is optional later (one-time developer fee ~₹2,200).
- **Simple for non-technical teachers:** "as simple as WhatsApp". Large tap targets, minimal typing.
- **Security:** role-based access, row-level security, HTTPS, hashed passwords (password-based login), audit logs for attendance edits and fee records.
- **Privacy law:** handle children's data per India's **Digital Personal Data Protection (DPDP) Act, 2023** (parental consent, purpose limitation, minimal data, deletion on request).
- **Data ownership:** the school owns all data, code, domain and accounts. Register domain/hosting/gateway in the **school's name** where possible, with Ayush as manager.
- **Backups:** automatic daily database backups.
- **Low running cost:** target roughly ₹7,000–₹15,000 per year total for both products; use free tiers where possible.
- **Performance:** attendance screen loads in < 2 s on 4G; images compressed.

---

## 4. Product 2: Official School Website

### 4.1 Audiences
| Visitor | Looks for |
| --- | --- |
| New parents (admissions) | About, facilities, admission process, eligibility, enquiry, contact |
| Current parents | Notices, events, holidays, **Parent Login** link to the system |
| Students | Events, achievements, photo gallery, academic updates |
| Alumni & community | News, events, achievements |

### 4.2 Pages
1. **Home:** hero (school photo/illustration, tagline, "Admissions 2027–28" + "Take a Tour" buttons), **latest news ticker**, quick links (Admissions, Notices, Events, Parent Portal), upcoming events, notice board, stats strip (students, teachers, years, results), About snippet, footer.
2. **About Us:** history, vision/mission, Principal's message, facilities, achievements.
3. **Academics:** sections offered (Pre-primary, Primary, Secondary; Maharashtra State Board, SSC), curriculum, school timings, academic calendar.
4. **Notices & Events:** filterable list (All, Exams, Holidays, Events, Circulars, Admissions) with dates, category tags and PDF downloads; month calendar marking events/holidays; upcoming event cards.
5. **Event Photo Gallery:** albums of past events (only school-approved photos), upcoming events listed.
6. **Admissions:** 4-step process (Enquire → Apply → Interaction → Confirm), class & age eligibility table, documents required (birth certificate, Aadhaar of child and parents, previous school leaving certificate & report card, passport photos), **online enquiry form** (student name, class, parent name, mobile, message) that notifies the office, prospectus download.
7. **Contact:** address with Google Map embed, phone, email, office timings, contact form.
8. **Parent Login:** link to the system (Product 1).

Top bar: phone, email, **language switch (English / हिंदी / ગુજરાતી)**. Main nav: Home, About Us, Academics, Notices & Events, Admissions, Gallery, Contact, **Parent Login** button.

### 4.3 Website features
- Mobile-friendly, fast, accessible.
- **Simple admin panel** so office staff can add notices, events and photos without technical knowledge. **Share the same database** with Product 1 so notices/events/photos are entered once and shown in both places.
- **SEO / Google presence:** proper titles/meta, sitemap, schema.org `School` structured data, submit to Google Search Console, set up/claim **Google Business Profile** pointing to the website, so the official site ranks above the JustDial listing.
- **Own domain and email** (e.g. `yourschool.in`, `info@yourschool.in`), registered in the school's name.
- HTTPS, regular backups, updates.
- Key pages in English, Hindi and Gujarati.

### 4.4 Design themes
Three website looks were mocked up for the school:
- **Option A, Classic Trust:** navy `#1B2F5E` + gold `#C9A227` on cream `#FBF8F1`; serif headings (Lora) + Source Sans 3 body; split navy hero with framed school image.
- **Option B, Bright & Friendly:** green `#178A55` + yellow `#FFC93C` on mint `#F3FBF6`; Poppins; rounded corners (22px), playful blobs, illustration hero.
- **Option C, Modern Minimal:** maroon `#8E1B3A` + coral `#FF6B4A` on white; Montserrat headings + DM Sans body; big bold typography ("Small school. Big dreams.").

**Chosen by Ayush (D-026, 2026-12-12): "School Blue", for the website AND the app (one theme, kept the same).** Option A rebuilt on the school's own signboard and logo colours. See §5 and `docs/design/THEME.md`. A, B and C were removed from the code.

---

## 5. Design system (app and website share ONE theme)

**Rule (Ayush, 2026-12-12): the app and the website use the same theme, "School Blue", and must stay the same.**
All tokens live once in `src/app/globals.css` (`--sb-*`); see `docs/design/THEME.md` for the rules. The blues
and gold continue the mock-ups shown to the school; headings moved to Lora to match the website.

| Token | Value |
| --- | --- |
| Brand blue (primary) | `#234E9A` |
| Deep blue (headers, hero) | `#16306A` |
| Sky blue (decoration) | `#5AA2D6` |
| Gold (buttons on deep blue) / gold line | `#F3C744` / `#C9A227` |
| Background tint / paper | `#F2F6FC` / `#FFFFFF` |
| Soft blue | `#E6EEFA` |
| Ink / muted text | `#1E2433` / `#5F6880` |
| Line | `#DDE4F0` |
| Success / Present | `#1F9D5C` |
| Danger / Absent | `#E5484D` |
| Houses | Red `#E5484D`, Blue `#2F6FE0`, Green `#1F9D5C`, Yellow `#E9B308` |
| Fonts | **Lora** headings, **Poppins** text; Noto Serif / Noto Sans Devanagari and Gujarati for Hindi and Gujarati |
| Radius | 10 / 14 / 18 px; pills fully rounded; avatars and icon chips use the emblem's octagon |

Mobile app bottom tab bar: **Home, Attendance, Materials, Notices, Profile**.

### Reference screens (from the mockups shown to the school)
1. Teacher home → Mark attendance → Attendance saved.
2. Class list (house filter) → Student profile → Attendance history.
3. Study materials: Subjects → Inside a subject → Teacher upload.
4. Parent app: Child's attendance → Notices in Gujarati → Study materials.
5. Office dashboard (desktop).
6. Parent view: Lock-screen alerts → Parent home (multiple children) → Attendance calendar.
7. Parent view: Notices in Hindi → Open study notes (PDF viewer) → Profile & language settings.

Dummy data used in mockups (use as seed data): teacher **Mrs. Kavita Shah** (Class Teacher 7-B, English), **Mr. Nilesh Patel** (Maths); parent **Rajesh Patel** (father) and **Meena Patel** (mother); children **Aarav Patel** (7-B, Roll 12, Blue House) and **Riya Patel** (3-A, Roll 8, Green House); students Diya Shah (Red), Kabir Mehta (Green), Ananya Joshi (Yellow), Vihaan Desai (Red), Isha Parmar (Blue), Rohan Trivedi (Green), Saanvi Rana (Yellow), Arjun Chauhan (Blue), Myra Bhatt (Red); Dev Solanki (9-A, Red), Riya Thakkar (4-A, Green).

---

## 6. Tech stack (confirmed by Ayush, 2026-12-10)

**Decision:** Supabase is **not** used. We use self-managed **PostgreSQL** plus **Redis** where it helps.
Every replacement for a Supabase feature is listed below. See `docs/DECISIONS.md`.

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend (system + website) | **Next.js (App Router) + TypeScript + Tailwind CSS** | One codebase for PWA, admin dashboard and public website; SSR for SEO. |
| PWA | `next-pwa` or Serwist; Web Push (VAPID) | Installable app, free push notifications. |
| Database | **PostgreSQL 16** + **Drizzle ORM** (`drizzle-kit` migrations) | Typed queries, plain SQL migrations. Postgres **Row Level Security** still enforces "parent sees only own child": each request runs in a transaction with `SET LOCAL app.user_id / app.role`, and policies read those settings. Server-side checks run as well. |
| Auth | **Own auth module** (`src/lib/auth/`, see D-006), **password-based login for everyone** (decided 2026-12-10): parents & teachers log in with **mobile number + password**, admin/principal with email or mobile + password. **No OTP / no SMS needed to log in.** | Replaces Supabase Auth. The office creates every account and prints a login slip with a **one-time setup code**; the user chooses their own (simple) password with it. Forgot password → request from the login screen, the office issues a new setup code (D-015). Passwords are hashed (scrypt/Argon2). Sessions are stored in Postgres and cached in Redis. |
| Redis | **Redis 7** + **BullMQ** | Rate limiting and lockout after failed logins; rate limiting on the enquiry form; job queues (notification dispatch, PDF generation, fee reminders, photo processing, scheduled jobs); dashboard cache; pub/sub for live dashboard updates. |
| File storage | **S3-compatible object storage**, e.g. **Cloudflare R2** (10 GB free, no egress fees) | Replaces Supabase Storage. Private bucket; short-lived **presigned URLs** for results, receipts and materials; separate public prefix for approved website photos. |
| Background worker | Separate Node process (`worker/`) running BullMQ consumers + repeatable jobs | Replaces Edge Functions and cron. |
| Realtime | Server-Sent Events backed by Redis pub/sub | Replaces Supabase Realtime (live office dashboard). |
| i18n | `next-intl` (`createTranslator`) with `messages/en.json`, `hi.json`, `gu.json`; locale = user's saved preference (D-008) | Language switch everywhere. |
| Payments | **Razorpay** (Payment Links / Checkout + webhooks) | UPI/cards/netbanking, common in India. |
| SMS (optional) | DLT-compliant provider (e.g. MSG91) | Absent alerts for non-app parents. |
| WhatsApp (optional) | WhatsApp Business API via a BSP | Utility-message alerts. |
| PDFs | Upload PDFs to private storage; generate receipts/reports with `@react-pdf/renderer` or similar | Results, receipts, attendance reports. |
| Charts | Recharts | Month-wise attendance, dashboard bars. |
| Hosting | **One small VPS** (2 vCPU / 4 GB, e.g. Hetzner, DigitalOcean or a Hostinger VPS, ~₹500–900/month) running **Docker Compose**: `web` (Next.js), `worker`, `postgres`, `redis`, `caddy` (automatic HTTPS) | The long-running worker and Redis don't fit Vercel's serverless model; one VPS keeps the cost predictable. *(Deferred: Ayush will decide later. Alternative: Vercel + managed Postgres such as Neon + managed Redis.)* |
| Backups | Nightly `pg_dump` (BullMQ repeatable job or cron) → encrypted upload to object storage; keep 30 daily + 12 monthly | Replaces Supabase backups. Test restores every month. |
| Local dev | `docker compose up` for Postgres + Redis (+ MinIO for S3) | Same services as production. |
| Domain | `.in` or `.com` (~₹800–1,200/year) | In the school's name. |
| Image handling | Client-side compression before upload; Next/Image | Event photos on slow networks. |

Suggested repo layout (monorepo or single Next.js app with route groups):
```
/app
  /(public)        → website pages (Home, About, Academics, Notices, Gallery, Admissions, Contact)
  /(app)/teacher   → teacher PWA screens
  /(app)/parent    → parent PWA screens
  /(app)/admin     → office/principal dashboard
  /api             → webhooks (Razorpay), notification dispatch, cron
/lib               → db (drizzle client, withUser() RLS helper), auth, redis, queue, storage, i18n, notifications, payments
/db                → schema.ts, migrations/, rls.sql, seed.ts
/worker            → BullMQ workers + scheduled jobs (notifications, PDFs, reminders, backups)
/messages          → en.json, hi.json, gu.json
/docs              → FEATURES.md (master checklist), DECISIONS.md
docker-compose.yml → postgres, redis, minio (dev); web, worker, caddy (prod)
```

---

## 7. Data model (first draft)

```
schools(id, name, logo_url, address, phone, email, settings jsonb)
academic_years(id, school_id, name, start_date, end_date, is_current)
houses(id, school_id, name, color)                 -- Red, Blue, Green, Yellow (names may change)
classes(id, school_id, name, section, class_teacher_id)   -- e.g. "7", "B"
subjects(id, school_id, name)
users(id, role[admin|principal|teacher|parent|student], name, phone, email, preferred_language[en|hi|gu])
teachers(id, user_id, subjects[], classes[])
students(id, school_id, admission_no, roll_no, first_name, last_name, dob, blood_group,
         class_id, house_id, address, photo_url, status)
guardians(id, user_id, relation)                  -- father, mother, guardian
student_guardians(student_id, guardian_id, is_primary)
attendance_sessions(id, class_id, date, period nullable, marked_by, marked_at, duration_seconds)
attendance_records(id, session_id, student_id, status[present|absent|late|leave], reason, updated_by, updated_at)
attendance_audit(id, record_id, old_status, new_status, changed_by, changed_at)
notices(id, school_id, category, title_en, body_en, title_hi, body_hi, title_gu, body_gu,
        attachment_url, target_type[school|class], target_ids[], show_on_website, published_at, created_by)
events(id, school_id, title, description, venue, starts_at, ends_at, cover_url, show_on_website)
event_photos(id, event_id, url, is_public, uploaded_by, created_at)
materials(id, class_id, subject_id, chapter, title, type[notes|video|homework|test], file_url, video_url,
          due_date, uploaded_by, created_at)
fee_structures(id, class_id, academic_year_id, name, amount, due_date)
fee_invoices(id, student_id, fee_structure_id, amount, status[pending|paid|overdue], due_date)
payments(id, invoice_id, gateway, gateway_order_id, gateway_payment_id, amount, status, paid_at, receipt_url, raw jsonb)
results(id, student_id, exam_name, academic_year_id, pdf_url, published_at)
notifications(id, user_id, type, title, body, data jsonb, channel[push|sms|whatsapp], status, sent_at)
push_subscriptions(id, user_id, endpoint, keys jsonb)
admission_enquiries(id, student_name, class_applying, parent_name, mobile, message, created_at, status)
```
RLS essentials: parents → rows linked via `student_guardians`; teachers → their classes; admin/principal → school-wide.

---

## 8. Key flows

**Attendance → notification**
1. Teacher marks and saves → `attendance_session` + `attendance_records` written in one transaction.
2. In the same request, after the transaction commits, the server adds **one BullMQ job per session** (`attendance.notify`). The job carries an idempotency key, so a re-save never sends alerts twice. The job applies the school setting (all vs absent-only) and parent preferences.
3. The worker sends web push. For absent students whose parents have no push subscription (or where the school enabled it), it sends SMS/WhatsApp. Each send is recorded in `notifications`.
4. The server publishes to the Redis channel `school:{id}:attendance`, and the office dashboard updates live over SSE.

**Fee payment**
Parent taps Pay → server creates Razorpay order → Checkout → webhook `payment.captured` verified by signature → invoice marked paid → receipt PDF generated → parent + office notified.

**Result publish**
Office bulk-uploads PDFs → matched to students by roll no./admission no. → office reviews → Publish → parents notified.

**Notice**
Create (with optional translations + PDF) → choose target → publish → push to target parents → optionally appears on website.

---

## 9. Milestones and rollout

Timeline estimates shared with the school (keep realistic, add buffer):

| Stage | Scope | Approx. time |
| --- | --- | --- |
| 1. Requirements | Meetings with Principal, office and teachers; collect data and current fee issues | Week 1 |
| 2. Design | Screen designs approved by the school (theme chosen for website) | Week 2 |
| 3. Build: attendance & alerts | Auth/roles, students/classes/houses import, attendance marking, parent notifications, student profiles | Weeks 3–5 |
| 4. **Pilot** | Attendance used in **1–2 classes for ~2 weeks**; collect feedback | Weeks 5–6 |
| 5. Build: other features | Notices, event photos, fees, results PDF, study materials, dashboard, reports | Weeks 6–8 |
| 6. Training & launch | Train every teacher in person + **1-page user guide**; whole-school go-live | Weeks 8–9 |
| Website | Content & design (wk 1) → build pages + admin (wks 2–3) → review & launch on Google (wk 4) | ~4 weeks, can run in parallel |

### Development checklist for Claude Code
- [x] Confirm stack (Next.js + Tailwind + PostgreSQL + Redis; no Supabase)
- [x] Scaffold project + docker-compose (Postgres, Redis, MinIO)
- [x] Design tokens (section 5, shared with the website) and base UI components (cards, pills, house badges, avatar initials, tab bar)
- [ ] i18n setup (en/hi/gu) with language switch persisted per user
- [ ] Auth: password login (mobile + password for parents/teachers, email/mobile + password for admin), one-time setup codes (D-015), forgot-password requests, role assignment
- [ ] DB migrations + RLS policies + seed data (section 5 dummy data)
- [ ] CSV/Excel import for students, guardians, classes, teachers, houses
- [ ] Teacher: home, class list, mark attendance, saved screen
- [ ] Notifications: web push subscription, dispatcher, present/absent templates in 3 languages, school setting (all vs absent-only)
- [ ] Optional SMS/WhatsApp adapters behind a feature flag
- [ ] Student profile + attendance history + PDF report
- [ ] Parent: home (multiple children), attendance calendar, notices, settings (language, notification toggles), contact teacher
- [ ] Admin dashboard: KPIs, class-wise, house-wise, chronic absentees, search, reports export
- [ ] Notices (categories, targets, translations, PDF attachment, website toggle)
- [ ] Events & photo albums (upcoming/past, public approval)
- [ ] Study materials (class/subject/chapter, notes/video/homework/test, PDF viewer, due this week)
- [ ] Fees (structures, invoices, Razorpay checkout, webhooks, receipts, reminders, office report)
- [ ] Results PDF (bulk upload, match, publish, signed URLs, notify)
- [ ] Audit logs (attendance edits, fee changes)
- [ ] Website pages (section 4.2), admin panel reuse, SEO, sitemap, structured data, enquiry form
- [ ] PWA manifest, icons, offline shell, install prompt
- [ ] Daily backups, error monitoring, basic analytics
- [ ] DPDP: consent capture, privacy policy page, data export/delete process
- [ ] User guides: 1-page teacher guide, parent guide (EN/HI/GU)

### Working notes (learned while building)
- Next.js 16 with **Cache Components**: anything reading cookies/session must sit inside `<Suspense>`. Read `node_modules/next/dist/docs/` before using unfamiliar APIs.
- `getCurrentUser()` is memoised per request. After changing the user (e.g. password) **don't `redirect()` from the server action**; return `{ ok, redirectTo }` and navigate in the client.
- Under `withUser()` always select explicit columns from `users` (`school_app` cannot read `password_hash`).
- Previous routes stay mounted but hidden (React Activity). In Playwright use `:visible` selectors.
- Files: always through `src/lib/storage.ts` and serve them via `/files/<kind>/<id>` (RLS-checked), never public URLs (D-020).
- Raw `sql` subqueries in a select: write the outer column as `"table"."column"`; `${table.col}` renders unqualified and can silently match the inner table.
- PDF text goes through `latin()` automatically (fonts from `newDoc()`); standard fonts cannot draw Hindi/Gujarati (D-021).
- Operations, backups and restore: `docs/OPERATIONS.md`.
- Track progress in `docs/FEATURES.md` (🔨 in progress, 🟡 verifying, ✅ done once tested and checked; no approval wait).

### Coding conventions
- TypeScript strict; small, readable components; server actions or route handlers for mutations.
- All user-facing strings through i18n, never hard-coded.
- All access control enforced by RLS + server checks.
- Write tests for: attendance save + notification enqueue, RLS (parent cannot read other children), payment webhook verification/idempotency.
- Keep a `docs/DECISIONS.md` log for choices made with the school.

---

## 10. Support, ownership and handover
- **1 month free bug fixes** after each launch.
- **Yearly support plan** after that: hosting, domain, backups, security updates, small changes.
- School owns code, domain and data; never lock the school in. Keep credentials documented and shared with the school.
- What the school provides: student & class lists with parents' phone numbers, teacher list with classes, logo, photos & details for website, info on current fee process and its issues, one office contact person.

---

## 11. Business context (for Ayush's reference; not shown in the app)

Pricing plan prepared for the client (approximate, INR, before 18% GST if applicable):

| Item | Market value (shown) | Alumni quote | Lowest acceptable (private) |
| --- | --- | --- | --- |
| School website | ₹35,000 | ₹25,000 | ₹18,000 |
| Attendance system + parent portal (3 languages, notices) | ₹60,000 | ₹45,000 | ₹32,000 |
| **Bundle (both)** | **₹95,000** | **₹65,000** | **₹48,000** |
| Yearly hosting, domain, backups, support | ₹18,000/yr | ₹15,000/yr | ₹10,000/yr |
| SMS/WhatsApp alerts | at actual cost | at actual cost | at actual cost |

- Market reference: freelancer websites ~₹10k–₹50k; ready-made school apps charge ~₹49–₹100+ per student per year (e.g. 500 students × ₹75 = ₹37,500 every year); one-time school software sold from ~₹35k.
- Payment terms: **40% advance, 40% on delivery, 20% after 1 month** of smooth use.
- Included: design, development, setup, teacher training, 1-page guide, 1 month bug fixes. Not included: new features later, SMS/WhatsApp costs, yearly support after year 1.
- Free 2-week pilot offered in 1–2 classes. Features beyond scope (fee module was added by school request; timetable, exam marks entry, transport/GPS, etc.) are **Phase 2** and quoted separately.
- Note: the school's added requirements (fees online, results PDF, event photos) expand the original scope; the final quote should reflect them.
- Estimated effort: website 40–60 h; system 150–250 h (more with fees/results/photos).

---

## 12. Out of scope for now (Phase 2 ideas)
> Exam marks entry, auto report cards and year-end promotion were moved into scope by Ayush on 2026-12-10 (D-017, D-018); quote them separately if needed.
Timetable, transport/GPS tracking, library, staff payroll/HR, biometric/RFID attendance, native iOS/Android store apps, chat between parents and teachers beyond simple contact.

---

## 13. Open questions (confirm with the school before/during build)
1. ~~School name, address, logo, board~~ (known: see §0). Still needed: exact **class list per section** (e.g. Nursery, Jr. KG, Sr. KG, Std 1–10) and number of divisions, school website domain wish.
1a. ~~Marathi as a 4th language?~~ Not now (Ayush, 2026-12-10). The i18n setup can add it later.
2. Number of **students, classes/sections and teachers**.
3. **House names** (are they just Red/Blue/Green/Yellow or named houses?).
4. **Day-wise or period-wise** attendance? Who marks it (class teacher only or every subject teacher)?
5. Send **present and absent** alerts, or **absent only**? Use SMS/WhatsApp, and who pays message costs?
6. What exactly are the **current online fee payment issues**? Current gateway/bank? Fee structure and installments? Who bears gateway charges?
7. Result format: do they already have PDFs per student, or should the system generate them from marks?
8. Parent language preference mix (confirm English, Hindi, Gujarati) and who will review translations.
9. Should students get their own logins?
10. Contact-teacher method: in-app message, WhatsApp link, or phone call only?
11. Photo consent policy for showing students on the public website.
12. ~~Which website theme?~~ School Blue for website and app, chosen by Ayush 2026-12-12 (D-026).
13. Domain name preference and who holds the accounts (school's name).
