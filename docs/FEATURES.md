# Feature Checklist: School Digital Project

The master list of everything the two products will do. It contains the features Ayush asked for,
the school's six requirements (R1–R6), and the basics every school management system and school website needs.

## How this checklist works

| Mark | Meaning |
| --- | --- |
| `- [ ]` | Not started |
| `- [ ] 🔨` | In progress |
| `- [ ] 🟡` | **Built, waiting for Ayush's approval** (demo or screenshots shared) |
| `- [x] ✅` | **Approved by Ayush.** Only Ayush's explicit "approved" earns a tick |

**Priority tags:** **[R1]–[R6]** = requirement from the school (must ship) · **MUST** = needed for launch ·
**SHOULD** = planned for launch, can slip to just after · **LATER** = after launch / Phase 2.

Each feature has an ID (e.g. `ATT-03`) so we can refer to it in chat, commits and approvals.
When a feature is approved, add the date: `- [x] ✅ ATT-03 … (approved 2027-01-12)`.

---

## Progress summary

| Module | ✅ Approved | 🟡 Awaiting approval | 🔨 In progress | Total |
| --- | --- | --- | --- | --- |
| 0. Foundation & infrastructure | 0 | 11 | 3 | 16 |
| 1. Accounts, login & roles | 0 | 13 | 1 | 16 |
| 2. School setup & master data | 0 | 7 | 3 | 14 |
| 3. Digital attendance (core) | 0 | 16 | 0 | 19 |
| 4. Parent notifications | 0 | 10 | 1 | 16 |
| 5. Notices & circulars | 0 | 0 | 0 | 12 |
| 6. Events & photo albums | 0 | 0 | 0 | 12 |
| 7. Online fee payment | 0 | 0 | 0 | 20 |
| 8. Exam results (PDF) | 0 | 0 | 0 | 10 |
| 9. Student profiles | 0 | 0 | 0 | 10 |
| 10. Study materials & homework | 0 | 0 | 0 | 12 |
| 11. Parent app | 0 | 3 | 0 | 12 |
| 12. Teacher app | 0 | 2 | 1 | 8 |
| 13. Office / principal dashboard | 0 | 1 | 2 | 11 |
| 14. Reports & exports | 0 | 0 | 0 | 9 |
| 15. Multi-language (EN / हिंदी / ગુજરાતી) | 0 | 4 | 1 | 8 |
| 16. Security, privacy & compliance | 0 | 4 | 1 | 13 |
| 17. Official school website | 0 | 0 | 0 | 22 |
| 18. Website admin & SEO | 0 | 0 | 0 | 12 |
| 19. PWA, performance & quality | 0 | 4 | 0 | 11 |
| 20. Operations, launch & handover | 0 | 0 | 0 | 14 |
| **Total** | **0** | **75** | **13** | **277** |

---

## 0. Foundation & infrastructure
- [ ] 🟡 FND-01 **MUST** GitHub repo, branch strategy, README with setup steps
- [ ] 🟡 FND-02 **MUST** Next.js (App Router) + TypeScript (strict) + Tailwind project scaffold
- [ ] 🟡 FND-03 **MUST** Docker Compose for local dev: PostgreSQL 16, Redis 7, MinIO (S3)
- [ ] 🟡 FND-04 **MUST** Drizzle ORM schema + migrations workflow (`db:generate`, `db:migrate`)
- [ ] 🟡 FND-05 **MUST** Postgres Row Level Security setup: `withUser()` helper sets `app.user_id` / `app.role` per transaction
- [ ] 🟡 FND-06 **MUST** Redis client + BullMQ queues + separate `worker` process
- [ ] FND-07 **MUST** S3-compatible storage helper (private bucket, presigned upload/download URLs, public prefix)
- [ ] 🟡 FND-08 **MUST** Environment config with validation (`.env.example`, typed env)
- [ ] 🟡 FND-09 **MUST** Seed script with mockup data (Kavita Shah, Patel family, Class 7-B students, etc.)
- [ ] 🟡 FND-10 **MUST** Design tokens (colours, radius, fonts from brief §5) in Tailwind theme
- [ ] 🔨 FND-11 **MUST** Base UI kit: Button, Card, Pill/Tag, House badge, Avatar with initials, Input, Select, Toggle, Modal, Toast, Empty state, Skeleton loader
- [ ] 🔨 FND-12 **MUST** App shells: mobile layout with bottom tab bar (Home, Attendance, Materials, Notices, Profile); desktop admin layout with sidebar
- [ ] 🟡 FND-13 **MUST** Linting, formatting, type-check (ESLint, Prettier)
- [ ] 🔨 FND-14 **MUST** Test setup: unit (Vitest) + integration tests against real Postgres + E2E (Playwright)
- [ ] 🟡 FND-15 **MUST** CI on GitHub Actions: lint, type-check, tests on every push
- [ ] FND-16 **MUST** Production Docker images (`web`, `worker`) + Caddy reverse proxy with auto HTTPS

## 1. Accounts, login & roles
> Decision 2026-12-10: **password-based login for everyone** (no OTP, no SMS cost to log in).
- [ ] 🟡 AUTH-01 **MUST** Roles: Admin/Office, Principal, Teacher, Parent (Student role reserved for later)
- [ ] 🟡 AUTH-02 **MUST** Parents & teachers log in with **mobile number + password**
- [ ] 🟡 AUTH-03 **MUST** Admin/principal log in with **email or mobile + password**
- [ ] 🟡 AUTH-04 **MUST** Passwords hashed (scrypt/Argon2), minimum length rules, never stored or logged in plain text
- [ ] 🟡 AUTH-05 **MUST** Rate limiting + temporary lockout after repeated failed logins (Redis, per account + per IP)
- [ ] 🟡 AUTH-06 **MUST** Secure sessions (httpOnly cookies), "stay logged in" on phone, logout
- [ ] 🟡 AUTH-07 **MUST** Logout from all devices; office can force-logout a user
- [ ] 🟡 AUTH-08 **MUST** Role-based route protection (teacher can't open admin pages, etc.)
- [ ] 🟡 AUTH-09 **MUST** No public sign-up: only accounts created by the office can log in
- [ ] 🟡 AUTH-10 **MUST** One parent account linked to **multiple children**; both parents can have their own login
- [ ] 🟡 AUTH-11 **MUST** Admin creates/edits/deactivates user accounts
- [ ] 🔨 AUTH-12 **MUST** Office generates a **temporary password** for each new account + printable / WhatsApp-shareable **login slip** (EN/HI/GU), single or bulk (whole class) _(printable slips (single or whole class, siblings share one slip) built in English; HI/GU slip text + WhatsApp share pending)_
- [ ] 🟡 AUTH-13 **MUST** **Forced password change at first login**; users can change their own password any time
- [ ] 🟡 AUTH-14 **MUST** Forgot password: office resets to a new temporary password (reset is audited)
- [ ] AUTH-15 **SHOULD** First-login welcome + consent screen (links to DPDP consent, see SEC-08)
- [ ] AUTH-16 **LATER** Student logins

## 2. School setup & master data
- [ ] 🔨 SET-01 **MUST** School profile: name, logo, address, phone, email, board _(address/phone/email editable; logo & board editing pending)_
- [ ] SET-02 **MUST** Academic years (create, set current, year rollover)
- [ ] 🟡 SET-03 **MUST** Classes & sections with class teacher assignment
- [ ] 🟡 SET-04 **MUST** Houses (name + colour; default Red/Blue/Green/Yellow, editable)
- [ ] 🟡 SET-05 **MUST** Subjects
- [ ] 🟡 SET-06 **MUST** Teachers: add/edit, assign classes & subjects
- [ ] 🔨 SET-07 **MUST** Students: add/edit/deactivate (left school / transferred), admission no., roll no., house, DOB, blood group, address, photo _(all fields except photo (photo upload comes with file storage, FND-07))_
- [ ] 🟡 SET-08 **MUST** Guardians: add/edit, relation, phone(s), link to one or more students, primary contact
- [ ] 🟡 SET-09 **MUST** **Bulk import from Excel/CSV** (students, guardians, classes, teachers) with downloadable template, validation preview and error report _(students + parents and teachers (+ class-teacher/subject assignments); classes are created on the Classes page)_
- [ ] 🔨 SET-10 **MUST** School settings: attendance mode (day-wise / period-wise), notify present+absent vs absent-only, enabled channels _(present+absent vs absent-only done; period-wise waits for Open Question 4; channels come with SMS/WhatsApp)_
- [ ] 🟡 SET-11 **MUST** Holiday calendar / working days (attendance not expected on holidays & Sundays)
- [ ] SET-12 **SHOULD** Promote students to next class at year end (bulk), re-assign roll numbers
- [ ] SET-13 **SHOULD** Student photo bulk upload (file name = admission no.)
- [ ] SET-14 **LATER** Multiple schools/branches in one install

## 3. Digital attendance (core)
- [ ] 🟡 ATT-01 **MUST** Teacher sees **today's classes** with status: Done / Mark now / Later
- [ ] 🟡 ATT-02 **MUST** Student list for a class, sorted by roll no., with avatar + house colour
- [ ] 🟡 ATT-03 **MUST** **Everyone Present by default**; tap a student to mark Absent (tap again to undo)
- [ ] 🟡 ATT-04 **MUST** Live counters: Present / Absent / Total
- [ ] 🟡 ATT-05 **MUST** **Save Attendance**: session + records saved in one transaction
- [ ] 🟡 ATT-06 **MUST** Confirmation screen: time taken ("took 28 seconds"), absent list, "parents notified", "No register needed"
- [ ] 🟡 ATT-07 **MUST** Prevent duplicate sessions for same class + date (+ period)
- [ ] 🟡 ATT-08 **MUST** Edit same-day attendance; every change written to **audit log** (who, what, when)
- [ ] 🟡 ATT-09 **MUST** Correction after same day only by admin (with reason, audited)
- [ ] 🟡 ATT-10 **MUST** Statuses: Present, Absent, Late, Leave _(office can set all four; the teacher screen stays one-tap Present/Absent)_
- [ ] 🟡 ATT-11 **MUST** Absence reason tags: Sick leave, Informed, Not informed (set by teacher/office later)
- [ ] 🟡 ATT-12 **MUST** Teachers can only mark their assigned classes (enforced by RLS)
- [ ] 🟡 ATT-13 **MUST** Day-wise attendance
- [ ] ATT-14 **SHOULD** Period-wise attendance (if the school chooses it; see Open Question 4)
- [ ] 🟡 ATT-15 **MUST** Block marking on holidays / future dates
- [ ] 🟡 ATT-16 **MUST** Office can mark on behalf of an absent teacher (substitute)
- [ ] ATT-17 **MUST** Fast on slow data: tiny payload, loads < 2 s on 4G, full class marked < 30 s
- [ ] 🟡 ATT-18 **SHOULD** Retry-safe save (double-tap / network retry never creates duplicates)
- [ ] ATT-19 **LATER** Offline marking with sync when back online

## 4. Parent notifications [R1, R2]
- [ ] 🟡 NTF-01 **[R1]** **Absent alert** sent automatically when attendance is saved
- [ ] 🟡 NTF-02 **[R2]** **Present alert** to every parent (if school setting = present + absent)
- [ ] 🔨 NTF-03 **MUST** School setting: notify present + absent, or absent only
- [ ] 🟡 NTF-04 **MUST** Web push notifications (PWA, VAPID): subscribe, unsubscribe, multiple devices per parent
- [ ] 🟡 NTF-05 **MUST** Notification jobs processed by BullMQ worker with retries and back-off
- [ ] 🟡 NTF-06 **MUST** Idempotent sending: re-saving or editing attendance never double-alerts (sends a "correction" only if status changed)
- [ ] 🟡 NTF-07 **MUST** Message templates in **EN / HI / GU**, sent in each parent's chosen language
- [ ] 🟡 NTF-08 **MUST** In-app notification inbox (bell) with read/unread
- [ ] 🟡 NTF-09 **MUST** Parent toggles: Attendance alerts, Homework, School notices
- [ ] 🟡 NTF-10 **MUST** Delivery log per notification (queued / sent / failed, channel)
- [ ] 🟡 NTF-11 **SHOULD** Clean up expired push subscriptions automatically
- [ ] NTF-12 **SHOULD** SMS adapter (DLT-compliant provider, e.g. MSG91) behind a feature flag, for absent alerts
- [ ] NTF-13 **SHOULD** WhatsApp adapter (Business API via BSP) behind a feature flag
- [ ] NTF-14 **SHOULD** Fallback rule: no push subscription → SMS/WhatsApp (absent only, cost control)
- [ ] NTF-15 **SHOULD** Office view: who has not installed the app / enabled notifications
- [ ] NTF-16 **SHOULD** Monthly message-cost report (SMS/WhatsApp counts)

## 5. Notices & circulars [R3]
- [ ] NOT-01 **[R3]** Create notice: title, body, category (Event, Exam, Holiday, Circular, Meeting, Admissions)
- [ ] NOT-02 **[R3]** Target: whole school / specific classes / sections
- [ ] NOT-03 **[R3]** Push notification to all target parents on publish
- [ ] NOT-04 **MUST** Optional PDF/image attachment ("View PDF")
- [ ] NOT-05 **MUST** Translations per notice: EN required, HI/GU optional, fallback to EN
- [ ] NOT-06 **MUST** Schedule publish date/time; drafts
- [ ] NOT-07 **MUST** Parent notices list with category tags, dates, filter by category
- [ ] NOT-08 **MUST** Teachers send class notices (to their classes only)
- [ ] NOT-09 **MUST** "Show on website" toggle (entered once, appears on website)
- [ ] NOT-10 **MUST** Edit / unpublish / delete notice
- [ ] NOT-11 **SHOULD** Pin important notices to top; expiry date
- [ ] NOT-12 **SHOULD** Read count (how many parents opened it)

## 6. Events & photo albums [R4]
- [ ] EVT-01 **[R4]** Create event: title, date/time, venue, description, cover photo
- [ ] EVT-02 **[R4]** Upcoming events list with full details
- [ ] EVT-03 **[R4]** Past events archive with photo albums (multi-year, filter by year)
- [ ] EVT-04 **[R4]** Multi-photo upload with client-side compression/resizing
- [ ] EVT-05 **[R4]** Parents view albums in the app (logged-in only)
- [ ] EVT-06 **[R4]** Approve photos/albums for public website (`is_public`)
- [ ] EVT-07 **MUST** Event automatically moves from upcoming to past after it ends
- [ ] EVT-08 **MUST** Reminder notification to parents before an upcoming event
- [ ] EVT-09 **MUST** Thumbnails generated in background (worker) for fast loading
- [ ] EVT-10 **MUST** Full-screen photo viewer with swipe; download photo
- [ ] EVT-11 **SHOULD** Event visible only to targeted classes (e.g. Class 5 trip)
- [ ] EVT-12 **SHOULD** Delete/replace photos; reorder; set cover

## 7. Online fee payment [R5]
- [ ] FEE-00 **[R5]** **Investigate current fee-payment problems** with the office and write down design decisions
- [ ] FEE-01 **[R5]** Fee structures per class & academic year (terms / installments, due dates)
- [ ] FEE-02 **[R5]** Generate invoices per student; concessions / discounts / sibling discount
- [ ] FEE-03 **[R5]** Parent sees dues per child (pending, overdue, paid)
- [ ] FEE-04 **[R5]** Pay online via Razorpay: UPI, cards, net banking
- [ ] FEE-05 **[R5]** Server creates order; payment confirmed **only by verified webhook** (signature check)
- [ ] FEE-06 **[R5]** Idempotent webhook handling (duplicate events never double-credit)
- [ ] FEE-07 **[R5]** Auto-generated **PDF receipt** with receipt number; stored and downloadable
- [ ] FEE-08 **[R5]** Parent + office notified on successful payment
- [ ] FEE-09 **[R5]** Office view: paid / pending / overdue per student and per class
- [ ] FEE-10 **[R5]** One-tap reminders (single student / whole class)
- [ ] FEE-11 **MUST** Scheduled automatic reminders before/after due date
- [ ] FEE-12 **MUST** Record offline payments (cash / cheque / bank transfer) by office, with receipt
- [ ] FEE-13 **MUST** Late fee rule (optional per school)
- [ ] FEE-14 **MUST** Daily reconciliation job: match gateway settlements against our records
- [ ] FEE-15 **MUST** Handle failed / pending / abandoned payments clearly for parents ("payment pending, don't pay again")
- [ ] FEE-16 **MUST** Refund recording
- [ ] FEE-17 **MUST** Payment history per student; audit log of fee changes
- [ ] FEE-18 **MUST** Export fee collection report (Excel/PDF)
- [ ] FEE-19 **SHOULD** Partial payments

## 8. Exam results (PDF) [R6]
- [ ] RES-01 **[R6]** Bulk upload result PDFs; auto-match by file name (e.g. `7B_12.pdf` or admission no.)
- [ ] RES-02 **[R6]** Review screen: matched / unmatched files, fix manually
- [ ] RES-03 **[R6]** Publish per exam/class; parents notified on publish
- [ ] RES-04 **[R6]** Parent sees only their own child's results (RLS)
- [ ] RES-05 **[R6]** Download via short-lived presigned URL (private storage)
- [ ] RES-06 **MUST** In-app PDF viewer
- [ ] RES-07 **MUST** Results history across exams and years
- [ ] RES-08 **MUST** Unpublish / replace a wrong PDF
- [ ] RES-09 **SHOULD** Withhold result for a specific student (e.g. pending fees, school's choice)
- [ ] RES-10 **LATER** Generate result PDFs from entered marks

## 9. Student profiles
- [ ] STU-01 **MUST** Profile: name, photo/initials, roll no., class & section, house pill, DOB, blood group, admission no.
- [ ] STU-02 **MUST** Guardians with relation, phone numbers and **call button**
- [ ] STU-03 **MUST** Address
- [ ] STU-04 **MUST** Stats: attendance %, last result, awards
- [ ] STU-05 **MUST** Attendance history: present/absent counts, overall %, **month-wise bar chart**
- [ ] STU-06 **MUST** Recent absences with reason tags
- [ ] STU-07 **MUST** Download attendance report (PDF)
- [ ] STU-08 **MUST** Class list with search (name / roll no.) and **filter by house**
- [ ] STU-09 **SHOULD** Awards / achievements entry by teacher/office
- [ ] STU-10 **SHOULD** Notes on student (visible to staff only)

## 10. Study materials & homework
- [ ] MAT-01 **MUST** Organise by class → subject → chapter
- [ ] MAT-02 **MUST** Types: Notes (PDF), Video (YouTube link), Homework, Test
- [ ] MAT-03 **MUST** Teacher upload: class, subject, title, type, file, due date (homework)
- [ ] MAT-04 **MUST** "Notify parents & students" toggle on upload
- [ ] MAT-05 **MUST** Subject grid with file counts; "Recently added"
- [ ] MAT-06 **MUST** Parent view: "Due this week" homework, "New from teachers"
- [ ] MAT-07 **MUST** In-app PDF viewer with Download / Share
- [ ] MAT-08 **MUST** YouTube video opens embedded
- [ ] MAT-09 **MUST** Edit / delete own uploads
- [ ] MAT-10 **MUST** File type and size limits; virus-safe handling (no executable files)
- [ ] MAT-11 **SHOULD** Search materials
- [ ] MAT-12 **LATER** Homework submission by students

## 11. Parent app
- [ ] 🟡 PAR-01 **MUST** Home: all children as cards (switch between children)
- [ ] 🟡 PAR-02 **MUST** Today's status per child (Present / Absent / Not yet marked)
- [ ] PAR-03 **MUST** Attendance calendar (monthly, colour-coded) + attendance %
- [ ] PAR-04 **MUST** Notices (in chosen language)
- [ ] PAR-05 **MUST** Event photos & upcoming events
- [ ] PAR-06 **MUST** Fees: dues, pay, receipts
- [ ] PAR-07 **MUST** Results PDFs
- [ ] PAR-08 **MUST** Study materials & homework
- [ ] 🟡 PAR-09 **MUST** Profile & settings: language, notification toggles, logout
- [ ] PAR-10 **MUST** **Contact class teacher** (method per Open Question 10: call / WhatsApp link / in-app)
- [ ] PAR-11 **MUST** School contact info & office timings
- [ ] PAR-12 **SHOULD** Leave request / absence note to class teacher

## 12. Teacher app
- [ ] 🟡 TCH-01 **MUST** Home: greeting, date, counters (periods today / marked / pending)
- [ ] 🔨 TCH-02 **MUST** Quick actions: Mark Attendance, Upload Material, My Students, Send Notice
- [ ] TCH-03 **MUST** My classes & student lists
- [ ] TCH-04 **MUST** Reminder push if attendance not marked by a set time
- [ ] 🟡 TCH-05 **MUST** Set absence reasons for own class
- [ ] TCH-06 **MUST** Class attendance summary (today, this month)
- [ ] TCH-07 **SHOULD** View/approve parent leave requests
- [ ] TCH-08 **SHOULD** Teacher's own profile & language setting

## 13. Office / principal dashboard
- [ ] DSH-01 **MUST** Sidebar navigation: Dashboard, Attendance, Students, Teachers, Study Materials, Notices, Events & Photos, Fees, Results, Reports, Settings
- [ ] 🔨 DSH-02 **MUST** KPI cards: students present today, absent today (parents notified), classes marked, teachers present
- [ ] 🟡 DSH-03 **MUST** Class-wise attendance today (progress bars, Marked / Pending)
- [ ] DSH-04 **MUST** House-wise attendance bars
- [ ] DSH-05 **MUST** **Chronic absence alert**: absent 3+ days this month
- [ ] DSH-06 **MUST** Global search: student, class, teacher
- [ ] DSH-07 **MUST** Live updates as classes are marked (SSE + Redis pub/sub)
- [ ] DSH-08 **MUST** Fee collection summary card
- [ ] DSH-09 **MUST** Principal role: whole-school read access + photo approvals
- [ ] 🔨 DSH-10 **SHOULD** Classes not marked by X am: list + nudge teacher button _("not marked yet" list on the office Attendance page; nudge button pending)_
- [ ] DSH-11 **SHOULD** Teacher staff attendance (mark teachers present)

## 14. Reports & exports
- [ ] REP-01 **MUST** Daily attendance report (school / class), PDF + Excel
- [ ] REP-02 **MUST** Monthly attendance register per class (looks like the paper register)
- [ ] REP-03 **MUST** Student attendance report (date range)
- [ ] REP-04 **MUST** Low-attendance list (below X %)
- [ ] REP-05 **MUST** Fee collection & dues report
- [ ] REP-06 **MUST** Notices sent / notification delivery report
- [ ] REP-07 **MUST** Heavy reports generated in the background (worker) with download link
- [ ] REP-08 **SHOULD** Student & guardian data export (Excel)
- [ ] REP-09 **SHOULD** Admission enquiries report

## 15. Multi-language (EN / हिंदी / ગુજરાતી)
- [ ] 🟡 I18N-01 **MUST** i18n framework (`next-intl`) with `en.json`, `hi.json`, `gu.json`
- [ ] 🟡 I18N-02 **MUST** Language switch on every parent screen; saved per user
- [ ] I18N-03 **MUST** No hard-coded user-facing strings (lint check)
- [ ] 🟡 I18N-04 **MUST** Fonts: Poppins + Noto Sans Devanagari + Noto Sans Gujarati
- [ ] 🔨 I18N-05 **MUST** Dates, numbers and currency (₹) formatted per locale
- [ ] 🟡 I18N-06 **MUST** Notification & SMS templates in all three languages
- [ ] I18N-07 **MUST** Native-speaker review of all Hindi & Gujarati text before launch
- [ ] I18N-08 **SHOULD** Teacher & admin screens also translatable

## 16. Security, privacy & compliance
- [ ] 🟡 SEC-01 **MUST** RLS: parent can read only their own children's data (tested)
- [ ] 🟡 SEC-02 **MUST** RLS: teacher limited to assigned classes (tested)
- [ ] 🟡 SEC-03 **MUST** Server-side authorisation checks in addition to RLS
- [ ] SEC-04 **MUST** HTTPS everywhere, secure headers (CSP, HSTS)
- [ ] 🟡 SEC-05 **MUST** Input validation (Zod) on every server action / API
- [ ] SEC-06 **MUST** Private files only through short-lived presigned URLs
- [ ] 🔨 SEC-07 **MUST** Audit log: attendance edits, fee changes, user/role changes, data exports _(attendance edits (with note), user/account changes, student/class changes, imports, settings done; fees & exports later)_
- [ ] SEC-08 **MUST** **DPDP Act 2023**: parental consent capture, purpose notice, consent record
- [ ] SEC-09 **MUST** Privacy policy & terms pages (EN/HI/GU)
- [ ] SEC-10 **MUST** Data export and deletion on request (process + admin tool)
- [ ] SEC-11 **MUST** Photo consent: students marked "no public photos" are never shown on website
- [ ] SEC-12 **MUST** Secrets never in repo; dependency vulnerability scanning
- [ ] SEC-13 **MUST** Rate limiting on public endpoints (enquiry form, login, webhooks)

## 17. Official school website
- [ ] WEB-01 **MUST** Theme system with design tokens; 3 themes switchable (A Classic Trust / B Bright & Friendly / C Modern Minimal)
- [ ] WEB-02 **MUST** Top bar: phone, email, language switch
- [ ] WEB-03 **MUST** Main nav + mobile menu + **Parent Login** button
- [ ] WEB-04 **MUST** Home: hero with tagline, Admissions + Take a Tour buttons
- [ ] WEB-05 **MUST** Home: latest news ticker
- [ ] WEB-06 **MUST** Home: quick links, upcoming events, notice board
- [ ] WEB-07 **MUST** Home: stats strip, About snippet
- [ ] WEB-08 **MUST** Footer: address, contact, quick links, social, privacy policy
- [ ] WEB-09 **MUST** About Us: history, vision/mission, Principal's message, facilities, achievements
- [ ] WEB-10 **MUST** Academics: classes offered, board/curriculum, timings, academic calendar
- [ ] WEB-11 **MUST** Notices & Events: filterable list (All, Exams, Holidays, Events, Circulars, Admissions), PDF downloads
- [ ] WEB-12 **MUST** Month calendar with events/holidays
- [ ] WEB-13 **[R4]** Event photo gallery: albums of past events (approved photos only), upcoming events
- [ ] WEB-14 **MUST** Admissions: 4-step process, eligibility table, documents required, prospectus download
- [ ] WEB-15 **MUST** **Online admission enquiry form**: saved to DB + office notified (email/push)
- [ ] WEB-16 **MUST** Contact: address, Google Map, phone, email, office timings, contact form
- [ ] WEB-17 **MUST** Spam protection on forms (honeypot + rate limit, captcha if needed)
- [ ] WEB-18 **MUST** Key pages in English, Hindi and Gujarati
- [ ] WEB-19 **MUST** Fully responsive and accessible (WCAG AA contrast, keyboard, alt text)
- [ ] WEB-20 **MUST** Custom 404 page
- [ ] WEB-21 **SHOULD** Achievements / news section
- [ ] WEB-22 **SHOULD** Alumni section

## 18. Website admin & SEO
- [ ] WAD-01 **MUST** Office edits website content (home text, about, principal's message, facilities, timings) without code
- [ ] WAD-02 **MUST** Notices/events/photos shared with the school system (entered once)
- [ ] WAD-03 **MUST** Admission enquiries inbox: status (New / Contacted / Closed), notes, export
- [ ] WAD-04 **MUST** Contact form messages inbox
- [ ] WAD-05 **MUST** Page titles, meta descriptions, Open Graph images
- [ ] WAD-06 **MUST** `sitemap.xml` and `robots.txt`
- [ ] WAD-07 **MUST** schema.org `School` structured data (name, address, phone, geo)
- [ ] WAD-08 **MUST** Google Search Console verified + sitemap submitted
- [ ] WAD-09 **MUST** Google Business Profile claimed and linked to website (beat JustDial listing)
- [ ] WAD-10 **MUST** Own domain + `info@` email in the school's name
- [ ] WAD-11 **MUST** Lighthouse: Performance, SEO, Accessibility ≥ 90 on mobile
- [ ] WAD-12 **SHOULD** Privacy-friendly analytics (visits, enquiry conversions)

## 19. PWA, performance & quality
- [ ] 🟡 PWA-01 **MUST** Web app manifest, icons, splash, theme colour
- [ ] PWA-02 **MUST** Install prompt / "Add to Home Screen" guide (Android + iPhone)
- [ ] PWA-03 **MUST** Service worker: offline app shell + "You are offline" screen
- [ ] PWA-04 **MUST** Push works on Android Chrome and iPhone (iOS 16.4+, installed PWA)
- [ ] 🟡 PWA-05 **MUST** Large tap targets, minimal typing ("as simple as WhatsApp")
- [ ] PWA-06 **MUST** Image optimisation (Next/Image, compressed uploads)
- [ ] PWA-07 **MUST** Redis caching for dashboard counts and hot lists
- [ ] 🟡 PWA-08 **MUST** Tests: attendance save + notification enqueue
- [ ] 🟡 PWA-09 **MUST** Tests: RLS (parent cannot read other children)
- [ ] PWA-10 **MUST** Tests: payment webhook signature + idempotency
- [ ] PWA-11 **SHOULD** E2E tests for main flows (mark attendance, parent views status, pay fee)

## 20. Operations, launch & handover
- [ ] OPS-01 **MUST** Production VPS setup (Docker Compose: web, worker, postgres, redis, caddy)
- [ ] OPS-02 **MUST** Automatic nightly Postgres backups to object storage (30 daily + 12 monthly)
- [ ] OPS-03 **MUST** Backup restore tested and documented
- [ ] OPS-04 **MUST** Error monitoring (e.g. Sentry free tier) + uptime monitoring
- [ ] OPS-05 **MUST** Health check endpoint; worker/queue health in admin
- [ ] OPS-06 **MUST** Deployment script / CI deploy with zero-downtime migrations
- [ ] OPS-07 **MUST** Staging environment for demos and approvals
- [ ] OPS-08 **MUST** Real school data imported and verified with office
- [ ] OPS-09 **MUST** **Pilot**: 1–2 classes for ~2 weeks, feedback collected and fixed
- [ ] OPS-10 **MUST** 1-page teacher guide; parent guide in EN / HI / GU
- [ ] OPS-11 **MUST** In-person teacher training session
- [ ] OPS-12 **MUST** Whole-school go-live
- [ ] OPS-13 **MUST** Handover doc: credentials, accounts in school's name, how to run/backup/restore
- [ ] OPS-14 **MUST** 1 month free bug-fix period tracked

---

## Phase 2 (not in current scope; quoted separately)
- Timetable · Exam marks entry & auto report cards · Transport / GPS tracking · Library · Staff payroll / HR ·
  Biometric / RFID attendance · Native Android / iOS store apps · Full parent–teacher chat · Online admission form with document upload & fees

---

## Milestone 1 (2026-12-10): ready for review
Foundation, password login, teacher attendance marking, automatic parent alerts (EN/HI/GU), parent home, profile, and a basic office view.
Screenshots: `docs/screenshots/milestone-1/`. Items marked 🟡 above are waiting for Ayush's approval.

## Milestone 2 (2026-12-10): office setup & accounts, backend first
Built backend-first with plain HTML office screens (as Ayush asked: "focus on the backend… make the basic html working"):
accounts (create, edit, reset password, deactivate, log out everywhere), printable login slips, classes & subject teachers,
students & parents (siblings share one login by mobile number), Excel/CSV import with a validation preview, school settings
(alert mode, houses, subjects, holidays), office attendance for any class/day with required note for past days,
absence reasons (teacher same day, office any day), and an audit log screen. Office write access is enforced by RLS
(migration `0003_staff_writes.sql`) as well as server checks; 27 new integration tests in `tests/office.test.ts`.

## Approval log
| Date | Feature IDs | Approved by | Notes |
| --- | --- | --- | --- |
| | | | |
