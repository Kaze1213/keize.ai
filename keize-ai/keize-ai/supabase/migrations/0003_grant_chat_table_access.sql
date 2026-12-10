-- KEIZE AI: grant authenticated users the table privileges required by chat APIs.
-- Row Level Security remains enabled and continues to enforce per-user ownership.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messages TO authenticated;
