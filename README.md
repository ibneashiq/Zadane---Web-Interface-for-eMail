# Fire Risk Assessment Web Interface (Phase 1 POC)

A lightweight, mobile-first, dark-mode **Fire Risk Assessment** web form built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS v4**. Field assessors complete property details on any device and submit to dispatch a clean, readable HTML (+ plain-text) report via **Resend**.

## Phase 1 Scope (Live Now)

- **Clean Dark-Mode Responsive Form:** Mobile-first single-column card (`#0F0F12` canvas, `#18181D` card, `#2A2A32` inputs) with safe-area insets for notched phones and touch-friendly controls across phone, tablet, and desktop.
- **All Assessment Fields & Validation (`React Hook Form` + `Zod`):**
  - `Client` with browser-local **Contacts Book** autocomplete (remembers submitted client names, ranks prefix matches first, supports keyboard + touch selection and removal).
  - `Address`
  - `Property Type` (`Residential/HMO`, `Commercial`, `Industrial`, `Other`)
  - `Roof Type` (`Flat roof`, `Pitched roof`, `Mono-pitched roof`, `Sawtooth roof`, `Curved/barrel-vaulted roof`, `Mixed/combination roof`, `Other`, `Unknown/not accessible`) with conditional description input for `Mixed/combination roof` / `Other`.
  - `Layout`
  - Dedicated **Final Fire Exit Points** section (`Number of Final Fire Exits`, `Comments`).
  - Dedicated **Number of Staircases** section (`Total`, `Internal`, `External` with live sum check + validation, `Protection status` radio cards, `Additional comments and observations`).
  - `Present`, `Not Present / Needs Fixing`, `Notes`, and optional `Recipient Email` override.
- **Email Delivery (`Resend`):** Formats all fields into a structured HTML + plain-text email delivered to `RECIPIENT_EMAIL` (with optional UI override).
- **Clear Submission States:** Loading spinner during submission, confirmation summary screen with report reference and delivered recipient(s), and actionable error alerts.

## Phase 2 (Deferred — Hook Ready)

- Photo uploads will be stored in dedicated per-client **Google Drive** folders, and the folder link will be included automatically in the report email.
- The codebase keeps an optional `driveFolderUrl` hook in:
  - [assessment.ts](src/types/assessment.ts) (`AssessmentSubmissionPayload` & `AssessmentReport`)
  - [schema.ts](src/lib/schema.ts) (`assessmentSubmissionSchema`)
  - [route.ts](src/app/api/submit/route.ts) (`TODO (Phase 2)` plug-in point)
  - [email.ts](src/lib/email.ts) (automatically renders an **Open Client Google Drive Folder** button when `driveFolderUrl` is populated; shows a clean Phase 2 note otherwise).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure Resend:
   ```bash
   cp .env.example .env.local
   ```
   Required variables:
   - `RESEND_API_KEY`
   - `RESEND_FROM_EMAIL`
   - `RECIPIENT_EMAIL` (test with your own email first, then swap to the client's email)
3. Start the development server:
   ```bash
   npm run dev
   ```

## Verification Scripts

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Deploying to Vercel

1. Add `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `RECIPIENT_EMAIL` (plus optional `NEXT_PUBLIC_SHOW_RECIPIENT_FIELD=true`) under **Vercel → Project Settings → Environment Variables**.
2. Redeploy so the live site picks up the variables.
3. Note: With Resend's sandbox sender (`onboarding@resend.dev`), emails can only be sent to your Resend account email until you verify a custom domain.
