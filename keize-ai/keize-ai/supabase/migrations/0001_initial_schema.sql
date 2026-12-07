-- =============================================================================
-- KEIZE AI — Initial PostgreSQL + pgvector Schema
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 1. Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  theme_preference TEXT NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system')),
  default_model_id TEXT,
  custom_instructions TEXT,
  memory_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Conversation',
  project_folder TEXT,
  model_id TEXT,
  summary TEXT,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_last_msg
  ON public.conversations(user_id, last_message_at DESC);

-- 3. Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  model_id TEXT,
  provider TEXT,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages(conversation_id, created_at ASC);

-- 4. Files
CREATE TABLE IF NOT EXISTS public.files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  storage_path TEXT NOT NULL UNIQUE,
  extracted_text TEXT,
  page_count INTEGER,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('processing', 'ready', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_files_user_created
  ON public.files(user_id, created_at DESC);

-- 5. Document Chunks (pgvector RAG)
CREATE TABLE IF NOT EXISTS public.document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  page_number INTEGER,
  content TEXT NOT NULL,
  embedding vector(768),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_chunks_file
  ON public.document_chunks(file_id, chunk_index ASC);

CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding
  ON public.document_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- 6. User Memories
CREATE TABLE IF NOT EXISTS public.user_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'preference',
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, key)
);

-- 7. Usage Logs
CREATE TABLE IF NOT EXISTS public.usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_id UUID NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0,
  credits_charged INTEGER NOT NULL DEFAULT 0,
  tool_used TEXT,
  status TEXT NOT NULL CHECK (status IN ('success', 'error', 'aborted')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_user_created
  ON public.usage_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created
  ON public.usage_logs(created_at DESC);

-- 8. User Credits
CREATE TABLE IF NOT EXISTS public.user_credits (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance_credits INTEGER NOT NULL DEFAULT 100 CHECK (balance_credits >= 0),
  monthly_allowance INTEGER NOT NULL DEFAULT 100,
  credits_used_this_month INTEGER NOT NULL DEFAULT 0,
  daily_requests_count INTEGER NOT NULL DEFAULT 0,
  last_reset_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Credit Transactions
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('grant', 'usage', 'refund', 'subscription', 'admin_adjustment')),
  description TEXT NOT NULL,
  reference_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, reference_id, type)
);

-- 10. Subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_tier TEXT NOT NULL DEFAULT 'FREE' CHECK (plan_tier IN ('FREE', 'PLUS', 'PRO')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'cancelled', 'trialing')),
  razorpay_subscription_id TEXT,
  razorpay_customer_id TEXT,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Model Configs
CREATE TABLE IF NOT EXISTS public.model_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'openai', 'anthropic')),
  capabilities JSONB NOT NULL DEFAULT '["chat"]'::jsonb,
  min_plan_tier TEXT NOT NULL DEFAULT 'FREE' CHECK (min_plan_tier IN ('FREE', 'PLUS', 'PRO')),
  input_cost_per_1m NUMERIC(10, 4) NOT NULL DEFAULT 0.15,
  output_cost_per_1m NUMERIC(10, 4) NOT NULL DEFAULT 0.60,
  max_output_tokens INTEGER NOT NULL DEFAULT 8192,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Feedback
CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating IN (-1, 1)),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, message_id)
);

-- 13. Admin Logs
CREATE TABLE IF NOT EXISTS public.admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Configurable Plan Quotas
CREATE TABLE IF NOT EXISTS public.plan_configs (
  plan_tier TEXT PRIMARY KEY CHECK (plan_tier IN ('FREE', 'PLUS', 'PRO')),
  monthly_credits INTEGER NOT NULL,
  daily_request_limit INTEGER NOT NULL,
  max_storage_bytes BIGINT NOT NULL,
  max_file_size_bytes BIGINT NOT NULL,
  web_research_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  image_gen_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.plan_configs (plan_tier, monthly_credits, daily_request_limit, max_storage_bytes, max_file_size_bytes, web_research_enabled, image_gen_enabled)
VALUES
  ('FREE', 100, 30, 52428800, 10485760, TRUE, FALSE),
  ('PLUS', 1500, 250, 524288000, 26214400, TRUE, TRUE),
  ('PRO', 5000, 1000, 2147483648, 52428800, TRUE, TRUE)
ON CONFLICT (plan_tier) DO NOTHING;

-- Seed default configurable models (Google Gemini default)
INSERT INTO public.model_configs (model_id, display_name, provider, capabilities, min_plan_tier, input_cost_per_1m, output_cost_per_1m, max_output_tokens, is_enabled, is_default, sort_order)
VALUES
  ('gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite', 'google', '["chat","streaming","vision","document","research","coding","writing","json"]', 'FREE', 0.15, 0.60, 8192, TRUE, TRUE, 1),
  ('gemini-2.5-pro', 'Gemini 2.5 Pro', 'google', '["chat","streaming","reasoning","vision","document","research","coding","writing","json"]', 'PLUS', 1.25, 10.00, 16384, TRUE, FALSE, 2),
  ('gpt-4o-mini', 'GPT-4o Mini', 'openai', '["chat","streaming","vision","coding","writing","json"]', 'FREE', 0.15, 0.60, 8192, TRUE, FALSE, 3),
  ('gpt-4o', 'GPT-4o', 'openai', '["chat","streaming","reasoning","vision","coding","writing","json"]', 'PRO', 2.50, 10.00, 16384, TRUE, FALSE, 4),
  ('claude-3-5-haiku-latest', 'Claude 3.5 Haiku', 'anthropic', '["chat","streaming","coding","writing","json"]', 'PLUS', 0.80, 4.00, 8192, TRUE, FALSE, 5),
  ('claude-3-7-sonnet-latest', 'Claude 3.7 Sonnet', 'anthropic', '["chat","streaming","reasoning","vision","coding","writing","json"]', 'PRO', 3.00, 15.00, 16384, TRUE, FALSE, 6)
ON CONFLICT (model_id) DO NOTHING;

-- =============================================================================
-- Vector Search RPC (Strictly Scoped to Authenticated User)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_embedding vector(768),
  match_user_id UUID,
  match_file_ids UUID[] DEFAULT NULL,
  match_threshold FLOAT DEFAULT 0.5,
  match_count INT DEFAULT 6
)
RETURNS TABLE (
  id UUID,
  file_id UUID,
  filename TEXT,
  page_number INT,
  content TEXT,
  similarity FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    dc.id,
    dc.file_id,
    f.filename,
    dc.page_number,
    dc.content,
    1 - (dc.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks dc
  JOIN public.files f ON f.id = dc.file_id
  WHERE dc.user_id = match_user_id
    AND f.user_id = match_user_id
    AND (match_file_ids IS NULL OR dc.file_id = ANY(match_file_ids))
    AND dc.embedding IS NOT NULL
    AND 1 - (dc.embedding <=> query_embedding) >= match_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- =============================================================================
-- Transactional Credit Deduction RPC (Idempotent by request_id)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.deduct_user_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_request_id UUID,
  p_description TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance INTEGER;
BEGIN
  IF p_amount <= 0 THEN
    RETURN TRUE;
  END IF;

  -- Idempotency check: prevent duplicate deductions for the same request_id
  IF EXISTS (
    SELECT 1 FROM public.credit_transactions
    WHERE user_id = p_user_id AND reference_id = p_request_id AND type = 'usage'
  ) THEN
    RETURN TRUE;
  END IF;

  SELECT balance_credits INTO v_balance
  FROM public.user_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance IS NULL OR v_balance < p_amount THEN
    RETURN FALSE;
  END IF;

  UPDATE public.user_credits
  SET
    balance_credits = balance_credits - p_amount,
    credits_used_this_month = credits_used_this_month + p_amount,
    daily_requests_count = daily_requests_count + 1,
    updated_at = NOW()
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (user_id, amount, type, description, reference_id)
  VALUES (p_user_id, -p_amount, 'usage', p_description, p_request_id);

  RETURN TRUE;
END;
$$;

-- =============================================================================
-- Auto-Provision Profile, Credits & Free Subscription on Signup
-- =============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_credits (user_id, balance_credits, monthly_allowance)
  VALUES (NEW.id, 100, 100)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.subscriptions (user_id, plan_tier, status)
  VALUES (NEW.id, 'FREE', 'active')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
