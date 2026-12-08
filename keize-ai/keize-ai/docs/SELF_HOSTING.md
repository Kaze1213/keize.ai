# KEIZE.AI self-hosting migration

## Target architecture

- Next.js application: Docker container on your server.
- Database, authentication and file storage: self-hosted Supabase stack (PostgreSQL, GoTrue Auth, PostgREST and Storage).
- AI: Google Gemini API. Its key remains server-side.
- Public traffic: HTTPS reverse proxy in front of the app and backend services.

The app uses Supabase Auth, session cookies, PostgREST queries, Storage, service-role operations, database RPC functions and pgvector. Plain PostgreSQL is not a drop-in replacement. Keeping the Supabase-compatible API while self-hosting avoids a risky rewrite of the frontend and data layer.

## Phase 1: Containerize the existing app

This phase adds a production Docker image and Compose service. It does not yet remove the current Supabase project or move its data.

1. Provision an Ubuntu 24.04 LTS server with Docker Engine and the Docker Compose plugin.
2. Clone this repository and enter keize-ai/keize-ai.
3. Copy .env.example to .env.production. Fill in the current backend URL/keys and Gemini API key. Keep SUPABASE_SERVICE_ROLE_KEY private.
4. Build and start:

   ```bash
   docker compose up -d --build
   docker compose ps
   docker compose logs -f keize-ai
   ```

5. The app listens on 127.0.0.1:3000 on the host. Put an HTTPS reverse proxy such as Caddy or Nginx in front. Do not expose the raw app port publicly.
6. Verify /api/health, then test guest Gemini chat, login, conversation history and file upload.

The Compose service binds only to localhost. It is not a public HTTPS deployment by itself.

## Phase 2: Move the backend under your control

1. Back up the current Supabase database and Storage objects before changing anything.
2. Deploy the official self-hosted Supabase Docker stack on the server or a separate private server.
3. Configure its public API URL, JWT secrets, anon key, service-role key, SMTP and Storage.
4. Restore the database and migrate Storage objects. Verify pgvector, extensions, triggers, RPC functions, RLS policies and auth users.
5. Update NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY on the app server.
6. Re-test signup, email confirmation, login/logout, password reset, chat persistence, document upload/RAG, credits, admin access and billing webhooks.
7. Keep the old Supabase project intact until the new stack passes testing and a rollback window has elapsed.

Use the official Supabase self-hosting guide and Docker Compose files for the backend. Do not replace the schema with a minimal database: the project relies on Supabase Auth and Storage behavior too.

## Repository notes

- There is currently no package lockfile. Docker uses npm install for now. Commit a lockfile and switch to npm ci before treating builds as reproducible.
- Rate limiting falls back to in-memory counters when Upstash is absent. This is not shared across multiple app replicas. Configure shared Redis before horizontal scaling.
- Keep provider secrets server-side. NEXT_PUBLIC values are intentionally browser-visible.
