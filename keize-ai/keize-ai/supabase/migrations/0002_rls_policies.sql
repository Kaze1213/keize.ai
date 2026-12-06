-- =============================================================================
-- KEIZE AI — Row Level Security (RLS) & Storage Security Policies
-- =============================================================================

-- Enable RLS on ALL exposed tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_configs ENABLE ROW LEVEL SECURITY;

-- 1. Profiles: users read/update own safe fields (role/status changes blocked via server-only check or trigger)
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. Conversations: strict owner isolation
CREATE POLICY "conversations_all_own" ON public.conversations
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Messages: strict owner isolation
CREATE POLICY "messages_all_own" ON public.messages
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4. Files: strict owner isolation
CREATE POLICY "files_all_own" ON public.files
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. Document Chunks: strict owner isolation
CREATE POLICY "document_chunks_all_own" ON public.document_chunks
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. User Memories: strict owner isolation
CREATE POLICY "user_memories_all_own" ON public.user_memories
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 7. Usage Logs: read-only for owner; writes happen exclusively via service_role
CREATE POLICY "usage_logs_select_own" ON public.usage_logs
  FOR SELECT USING (auth.uid() = user_id);

-- 8. User Credits: read-only for owner; NO client INSERT/UPDATE/DELETE allowed
CREATE POLICY "user_credits_select_own" ON public.user_credits
  FOR SELECT USING (auth.uid() = user_id);

-- 9. Credit Transactions: read-only for owner
CREATE POLICY "credit_transactions_select_own" ON public.credit_transactions
  FOR SELECT USING (auth.uid() = user_id);

-- 10. Subscriptions: read-only for owner; updated via verified Razorpay webhook / service_role
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id);

-- 11. Model Configs: authenticated users can read enabled models
CREATE POLICY "model_configs_select_enabled" ON public.model_configs
  FOR SELECT TO authenticated USING (is_enabled = TRUE);

-- 12. Plan Configs: authenticated users can read plan tiers
CREATE POLICY "plan_configs_select_all" ON public.plan_configs
  FOR SELECT TO authenticated USING (TRUE);

-- 13. Feedback: owner can create/read/update own feedback
CREATE POLICY "feedback_all_own" ON public.feedback
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 14. Admin Logs: NO client access (service_role only)
-- Intentionally no SELECT/INSERT/UPDATE/DELETE policy for anon or authenticated roles.

-- =============================================================================
-- Supabase Storage Bucket & Per-User Folder Isolation
-- =============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('user-documents', 'user-documents', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "storage_user_documents_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_user_documents_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_user_documents_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
