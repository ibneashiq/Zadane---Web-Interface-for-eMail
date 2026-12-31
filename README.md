# Fire Risk Assessment Web Interface

A lightweight, mobile-first, dark-mode **Fire Risk Assessment** web form built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS v4**. Field assessors can complete property details, upload an **unlimited number of photos** directly to cloud storage with client-side compression and concurrency throttling, and automatically dispatch a structured HTML report via **Resend**.

## Key Features

- **Dark-Mode Mobile-First Form** — Single-column card UI (`#0F0F12` canvas, `#18181D` card, `#2A2A32` inputs) with `React Hook Form` + `Zod` shared client/server validation, accessible error announcements, the `Property Type` dropdown (`Residential/HMO`, `Commercial`, `Industrial`, `Other`), a `Roof Type` dropdown with conditional description input (`Mixed/combination roof` / `Other`), dedicated **Final Fire Exit Points** and **Number of Staircases** sections, and a **Client Contacts Book** autocomplete (remembers saved client names locally and syncs across devices via R2/S3).
- **Truly Unlimited Image Uploads** — No artificial photo count cap. Supports drag-and-drop, mobile multi-select, and direct camera capture (`capture="environment"`).
- **Non-Blocking Upload Pipeline**:
  - Client-side Web Worker compression (`browser-image-compression`: max `1920px`, `0.8` quality, EXIF orientation normalized).
  - Direct-to-cloud `PUT` uploads via presigned S3/R2 URLs (bypasses Vercel's 4.5 MB request body limit).
  - Concurrency queue (`p-limit(4)`) with per-image determinate progress bars, automatic retry with exponential backoff, manual Retry / Retry Failed, cancel-on-delete, drag-and-drop + arrow reordering, duplicate detection, and batched preview pagination (24 at a time).
  - Proper `URL.revokeObjectURL()` cleanup to avoid mobile Safari/Chrome memory crashes.
- **Smart Email Delivery (`Resend`)**:
  - If total compressed image size is **≤ 15 MB**: attaches images directly **and** embeds cloud-linked thumbnails.
  - If total compressed image size is **> 15 MB (Unlimited Mode)**: embeds inline cloud-linked previews plus a **"View Full Photo Gallery"** button pointing to the hosted `/gallery/[reportId]` page backed by the report manifest in cloud storage.

## Tech Stack

- **Framework:** Next.js 15 (App Router) + TypeScript
- **Styling:** Tailwind CSS v4 + Lucide React
- **Forms & Validation:** React Hook Form + Zod
- **Uploads & Drag/Drop:** `react-dropzone`, `browser-image-compression`, `p-limit`, `@dnd-kit/core`, `@dnd-kit/sortable`
- **Cloud Storage:** Cloudflare R2 / AWS S3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- **Email:** Resend

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the environment template and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Cloudflare R2 / S3 Configuration

### CORS Policy
Allow browser `PUT` uploads from localhost and your Vercel domain:
```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://your-app.vercel.app"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### Lifecycle Rule (Recommended)
Configure an object lifecycle rule on the `assessments/` prefix (e.g. expire objects after 30–90 days) so orphaned or temporary uploads do not accumulate storage costs.

## Verification Scripts

```bash
npm run typecheck
npm run lint
npm run build
```

## Deploying to Vercel

1. Push this repository to GitHub and import it in **Vercel**.
2. Add all variables from `.env.example` under **Project Settings → Environment Variables**.
3. Set `NEXT_PUBLIC_APP_URL` to your production Vercel URL (or custom domain) so emailed gallery links resolve cleanly.
4. Ensure your sender domain is verified in **Resend** (`RESEND_FROM_EMAIL`).
