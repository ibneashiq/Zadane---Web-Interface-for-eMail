# Project Specification: Fire Risk Assessment Web Interface

## 1. Project Overview & Objectives

### Summary
Build a lightweight, mobile-first, dark-themed web form application for conducting **Fire Risk Assessments** on-site. Field assessors will complete property details, attach an **unlimited number of photos** directly from their mobile devices or desktop, and submit the form to automatically dispatch a structured report via email.

### Core Objectives
- **Clean, Distraction-Free UI:** Match the dark-mode, single-column card layout from the reference design for high readability in varied lighting conditions (e.g., on-site inspections).
- **Truly Unlimited Image Uploads:** Remove all arbitrary frontend file count caps. Support uploading dozens or hundreds of high-resolution site photos without crashing the browser or hitting server payload limits.
- **Reliable Email Delivery:** Deliver all form fields (text inputs, textareas, and dropdowns) alongside the uploaded images in a clean, professional email format without triggering email provider attachment size rejections.
- **Mobile-First Ergonomics:** Optimize for touchscreens, mobile camera roll multi-select, and unstable cellular connections.

---

## 2. Functional Requirements

### 2.1 UI & Design System
- **Theme:** Dark mode by default (Deep charcoal canvas `#0F0F12`, elevated card surface `#18181D`, input surface `#2A2A32`, subtle borders `#32323C`, crisp white headings `#FFFFFF`, muted labels/placeholders `#9CA3AF`).
- **Header:** Centered title (`Fire Risk Assessment`) with subtitle (`Complete all fields to generate your report`).
- **Container:** Single-column centered card (`max-w-2xl`) titled `Project Information`.

### 2.2 Form Fields & Validation Rules

| Field Label | Input Type | Placeholder / Options | Validation Rules |
| :--- | :--- | :--- | :--- |
| **Client** | Text Input | `Enter client name` | Required, min 2 chars, max 150 chars |
| **Address** | Textarea (2–3 rows) | `Enter full address` | Required, min 5 chars, max 500 chars |
| **Property Type** *(Extensible Dropdown)* | Select / Dropdown | `Residential`, `Commercial`, `Industrial`, `HMO`, `Other` | Required (default: empty/placeholder) |
| **Overall Risk Rating** *(Extensible Dropdown)* | Select / Dropdown | `Low`, `Medium`, `High`, `Critical` | Optional or Required per client preference |
| **Layout** | Textarea (3 rows) | `Describe property layout` | Required, max 2,000 chars |
| **Present** | Textarea (3 rows) | `List items present` | Required, max 2,000 chars |
| **Not Present / Needs Fixing** | Textarea (3 rows) | `List missing items or repairs required` | Required, max 2,000 chars |
| **Notes** | Textarea (3 rows) | `Enter additional notes` | Optional, max 3,000 chars |
| **Recipient Email** *(Optional/Hidden)* | Email Input | Pre-configured via `.env` or editable | Valid email format |
| **Images** | Custom Multi-Uploader | `Tap to upload images` / `Select multiple photos` | Optional or Min 1; **No maximum count** |

### 2.3 Unlimited Image Upload Workflow
1. **Selection:** Support both click/tap-to-browse (`<input type="file" multiple accept="image/*" />`) and drag-and-drop onto the dashed dropzone.
2. **Immediate Feedback:** As soon as files are selected, display them in a responsive thumbnail grid below the dropzone.
3. **Upload Progress:** Each image displays an individual status badge/progress bar (`Compressing` → `Uploading 0–100%` → `Uploaded` or `Retry`).
4. **Management:**
   - **Remove:** One-tap delete button (`×`) on each thumbnail (cancels in-flight upload or removes from submission list).
   - **Reorder (Optional):** Drag-and-drop handle or up/down arrows to organize photo sequence for the final report.
5. **Submission State:** Disable the "Submit Report" button while images are actively uploading, or show a clear counter (e.g., `Uploading 14 of 42 images...`).

### 2.4 Email Output Requirements
- Upon submission, an automated HTML email is sent to the configured recipient(s).
- **Email Body:** Clean, responsive HTML table containing all text fields, dropdown selections, submission timestamp, and total image count.
- **Image Handling in Email:**
  - *Smart Attachment Strategy:* Standard email providers (Gmail, Outlook, Resend, SendGrid) enforce a strict **10MB–25MB total attachment limit**.
  - **If total compressed image size ≤ 15MB:** Attach images directly *and* include inline links.
  - **If total size > 15MB (Unlimited Mode):** Embed compressed thumbnail previews in the HTML email body, each linking directly to the full-resolution image hosted in cloud storage, plus a **"View Full Photo Gallery / Download All"** link.

---

## 3. Architecture & Handling "No Image Limit"

Uploading 50–200+ mobile photos (often 5MB–12MB each) through a standard Node.js/Vercel API route will immediately fail due to serverless body size limits (e.g., Vercel's 4.5MB limit), request timeouts, and browser RAM exhaustion.

### Architectural Strategy

```text
[User Browser / Mobile]
   │
   ├── 1. Client-Side Compression (Web Worker: max 1920px, ~80% JPEG/WebP)
   ├── 2. Request Presigned Upload URLs (POST /api/upload-url)
   ├── 3. Direct-to-Cloud Upload (Concurrency Queue: 4 files at a time)
   │        └──> [Cloudflare R2 / AWS S3 / Supabase Storage]
   │
   └── 4. Submit Form Data + Array of Uploaded Image URLs (POST /api/submit)
            └──> [Next.js API Route] ──> [Resend Email API] ──> [Client Inbox]
```

### Key Safeguards
1. **Direct-to-Cloud Uploads (Bypassing Backend Payload Limits):**
   - Never send raw image binaries to your web server.
   - Use **Presigned URLs** (Cloudflare R2 or AWS S3) or direct client SDK uploads (Supabase Storage). Your backend only handles lightweight JSON payloads containing form text and image URLs.
2. **Client-Side Compression & Resizing:**
   - Use `browser-image-compression` (runs in a Web Worker to avoid freezing the UI) before uploading.
   - Resize photos to a maximum dimension of `1920px` and compress to `0.8` quality. A 10MB iPhone photo shrinks to ~300KB–500KB with zero noticeable loss for inspection reports.
3. **Concurrency Queue:**
   - If a user selects 100 photos at once, do **not** fire 100 simultaneous HTTP requests.
   - Use a lightweight queue (e.g., `p-limit`) to upload **3 to 5 images concurrently**. This prevents mobile network saturation and browser socket exhaustion.
4. **Browser Memory Management:**
   - Generate lightweight object URLs (`URL.createObjectURL(compressedBlob)`) for previews rather than Base64 data strings.
   - Always call `URL.revokeObjectURL()` when a user deletes an image or unmounts the component to prevent mobile Safari/Chrome memory crashes.
5. **Lazy-Loaded / Paginated Previews:**
   - Apply `loading="lazy"` and `decoding="async"` on all thumbnail `<img>` tags.
   - If a user uploads >30 images, render thumbnails in a scrollable container or paginate/show-more in batches of 24 to keep DOM node count low.

---

## 4. Recommended Tech Stack & Folder Structure

### Recommended Lightweight Stack
- **Framework:** **Next.js (App Router)** + **TypeScript** (Single repo for frontend UI and lightweight API routes).
- **Styling:** **Tailwind CSS** + **Lucide React** (Icons).
- **Form & Validation:** **React Hook Form** + **Zod**.
- **Image Compression:** `browser-image-compression` + `p-limit` (upload concurrency).
- **Drag & Drop / Reorder:** `react-dropzone` + `@dnd-kit/core` (optional for reordering).
- **Cloud Storage:** **Cloudflare R2** (S3-compatible, zero egress fees, generous free tier) *or* **Supabase Storage**.
- **Email Service:** **Resend** (Developer-friendly API, supports React Email templates).
- **Hosting:** **Vercel** (Zero-config deployment).

### VS Code-Ready Folder Structure

```text
fire-risk-assessment/
├── .env.local                  # API keys (R2/S3, Resend, Recipient Email)
├── next.config.ts              # Image domains & build config
├── package.json
├── tailwind.config.ts
├── tsconfig.json
└── src/
    ├── app/
    │   ├── layout.tsx          # Dark mode root layout & metadata
    │   ├── page.tsx            # Main Fire Risk Assessment form page
    │   ├── globals.css         # Tailwind directives & custom scrollbar
    │   └── api/
    │       ├── upload-url/
    │       │   └── route.ts    # Generates presigned R2/S3 upload URLs
    │       └── submit/
    │           └── route.ts    # Validates payload & triggers Resend email
    ├── components/
    │   ├── AssessmentForm.tsx  # Main form container (React Hook Form + Zod)
    │   ├── FormField.tsx       # Reusable dark-themed input/textarea/select
    │   ├── ImageUploader.tsx   # Dropzone, compression, & concurrency queue
    │   └── ImageThumbnail.tsx  # Preview card with progress, retry, & delete
    ├── lib/
    │   ├── schema.ts           # Shared Zod validation schema (client & server)
    │   ├── storage.ts          # S3/R2 client & presigned URL helper
    │   ├── compress.ts         # Client-side image compression utility
    │   └── email.ts            # Resend client & HTML email template builder
    └── types/
        └── assessment.ts       # TypeScript interfaces for form & upload states
```

---

## 5. Implementation Steps

### Phase 1: Project Setup
- [ ] Initialize Next.js + TypeScript + Tailwind CSS project (`npx create-next-app@latest`).
- [ ] Install dependencies: `react-hook-form`, `@hookform/resolvers`, `zod`, `lucide-react`, `browser-image-compression`, `p-limit`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `resend`.
- [ ] Configure `.env.local` with storage bucket credentials, Resend API key, and target recipient email.

### Phase 2: Form UI & Validation
- [ ] Build the dark-mode layout matching the reference screenshot (`#0F0F12` background, `#18181D` card).
- [ ] Define the Zod schema in `src/lib/schema.ts` for all text fields, textareas, and dropdowns.
- [ ] Implement `AssessmentForm.tsx` with inline validation error messages and accessible labels.

### Phase 3: Unlimited Image Uploader
- [ ] Build `ImageUploader.tsx` with drag-and-drop and mobile multi-select support.
- [ ] Integrate `browser-image-compression` to resize/compress images on selection.
- [ ] Implement the `p-limit` upload queue (max 4 concurrent uploads) with per-file progress tracking, error states, and retry buttons.
- [ ] Add thumbnail preview grid with delete functionality and memory cleanup (`URL.revokeObjectURL`).
- [ ] *(Optional)* Add drag-to-reorder using `@dnd-kit/sortable`.

### Phase 4: Backend & Cloud Storage
- [ ] Configure CORS policy on the Cloudflare R2 / S3 bucket to allow `PUT` requests from the app domain.
- [ ] Build `POST /api/upload-url` to validate file MIME types and return short-lived presigned upload URLs.
- [ ] Build `POST /api/submit` to validate the final JSON payload (form fields + array of uploaded image URLs).

### Phase 5: Email Output
- [ ] Create a clean, responsive HTML email template in `src/lib/email.ts`.
- [ ] Map all text fields, dropdowns, and image thumbnails/links into the email body.
- [ ] Implement the smart attachment fallback (attach if total size ≤ 15MB; otherwise use cloud links + inline previews).

### Phase 6: Testing & Deployment
- [ ] Stress-test uploading 50+ high-resolution images on both desktop and mobile (iOS Safari & Android Chrome).
- [ ] Test form submission with 0 images, 1 image, and 50+ images.
- [ ] Verify email rendering across Gmail, Outlook, and Apple Mail.
- [ ] Deploy to Vercel and configure production environment variables.

---

## 6. Edge Cases & Performance Checklist

- **Duplicate Files:** Generate a lightweight fingerprint (`${file.name}-${file.size}-${file.lastModified}`) on selection to warn or skip accidental duplicate selections.
- **Huge File Sizes (20MB+ Raw/DSLR):** Handle gracefully via client-side downscaling before upload; set a generous per-file raw limit (e.g., 50MB) with a clear toast notification if exceeded.
- **Unsupported Formats (HEIC/HEIF from iOS):**
  - Mobile Safari automatically converts HEIC to JPEG when `accept="image/*"` is used in most cases, but desktop users uploading `.heic` files may need `heic2any` fallback or explicit format validation (`image/jpeg`, `image/png`, `image/webp`).
- **Mobile Camera Uploads & EXIF Orientation:** Ensure `browser-image-compression` preserves or normalizes EXIF orientation so portrait photos don't appear rotated sideways in the email report.
- **Unstable On-Site Connectivity:** Implement automatic retry (up to 2 retries with exponential backoff) for failed chunk/file uploads, plus a manual "Retry Failed" button.
- **Accidental Tab Close:** Warn the user (`beforeunload` event) if they attempt to close or refresh the page while form fields are dirty or images are actively uploading.
- **Orphaned Cloud Files:** Configure a lifecycle rule on the R2/S3 bucket (e.g., auto-delete unsubmitted/temporary uploads after 30–90 days, or tag submitted files) to keep storage costs near zero.