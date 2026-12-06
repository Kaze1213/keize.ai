# KEIZE AI

**One Workspace. Limitless Intelligence.**

KEIZE AI is a production-oriented, multi-provider AI assistant platform built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **Vercel AI SDK**, and **Supabase (PostgreSQL + pgvector + Auth + Storage)**.

## Features

- **Adaptive Design System**: White & electric-blue light theme and Graphite & electric-blue dark theme with persistent Light / Dark / System preferences.
- **Provider-Independent AI Engine**: Unified Vercel AI SDK integration for **Google Gemini** (default), **OpenAI**, and **Anthropic**, with an intelligent cost-aware Model Router and automatic fallback chain.
- **Live Web Research**: Interchangeable `SearchProvider` architecture powered by Gemini Google Search Grounding with clickable citations.
- **Document Intelligence (RAG)**: Upload PDF, DOCX, TXT, MD, CSV, and images to private Supabase Storage, extract & chunk text, generate embeddings, and query via `pgvector` cosine similarity.
- **AI Creation Workspace (`/tools`)**: Writing Assistant, Coding Assistant, Image Generation Studio (Imagen 3 / DALL-E 3 with pre-operation credit checks), and Voice Studio (TTS/STT).
- **Security & Cost Governance**: Strict Row Level Security (RLS) on all 14 tables, per-user storage isolation, atomic credit accounting (`deduct_user_credits`), global daily spending ceiling, prompt-injection sanitization, Upstash Redis rate limiting, and Razorpay HMAC-SHA256 webhook verification.
- **Protected Admin Console (`/admin`)**: Real-time usage metrics, model enable/disable & pricing governance, user status/tier management, and audit logs.

---

## 1. Prerequisites

- **Node.js 18.20+** (Node 22+ recommended)
- **Supabase** project with PostgreSQL `pgvector` extension enabled
- At least one AI provider key (**Google Gemini** recommended as default)

## 2. Installation & Database Setup

```bash
git clone <your-repo-url> keize-ai
cd keize-ai
npm install
```

### Apply Supabase Migrations

1. Open your Supabase Dashboard → **SQL Editor**.
2. Run `supabase/migrations/0001_initial_schema.sql` (creates all 14 tables, `pgvector` index, `match_document_chunks`, `deduct_user_credits`, and `handle_new_user` trigger).
3. Run `supabase/migrations/0002_rls_policies.sql` (enables RLS on every table and creates the private `user-documents` storage bucket with per-user folder isolation).

## 3. Environment Variables

Copy `.env.example` to `.env.local` and configure:

```bash
cp .env.example .env.local
```

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only admin key (never exposed to browser) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Yes (default) | Google Gemini chat, embeddings, search grounding, Imagen 3 |
| `OPENAI_API_KEY` | Optional | OpenAI GPT-4o / GPT-4o-mini, DALL-E 3, Whisper STT, TTS |
| `ANTHROPIC_API_KEY` | Optional | Claude 3.7 Sonnet / Claude 3.5 Haiku |
| `UPSTASH_REDIS_REST_URL` | Optional | Distributed rate limiting in production |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Upstash Redis token |
| `RAZORPAY_KEY_ID` | Optional | Razorpay checkout key |
| `RAZORPAY_KEY_SECRET` | Optional | Razorpay secret & payment signature verification |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | Razorpay webhook HMAC-SHA256 secret |
| `ADMIN_EMAILS` | Optional | Comma-separated admin emails allowed in `/admin` |
| `GLOBAL_DAILY_SPEND_LIMIT_USD` | Optional | Emergency daily platform spend cap (default `50.00`) |

> **Frontend preview note:** The Vercel preview can be deployed without provider keys, but AI chat, authentication, storage, billing, and other backend-dependent features will remain unavailable until their required services and environment variables are configured.

## 4. Local Development & Testing

```bash
# Start development server
npm run dev

# Typecheck & lint
npm run typecheck
npm run lint

# Run unit & security tests (Vitest)
npm test

# Run E2E tests (Playwright)
npx playwright install chromium
npm run test:e2e
```

## 5. Deployment (Vercel)

1. Push the repository to GitHub/GitLab.
2. Import the project in **Vercel**.
3. Add all environment variables from `.env.local` in **Vercel Project Settings → Environment Variables**.
4. Configure your Razorpay Webhook URL to `https://<your-domain>/api/billing/webhook` (subscribed to `payment.captured`).
5. Deploy.
