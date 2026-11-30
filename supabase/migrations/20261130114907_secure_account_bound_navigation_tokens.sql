CREATE TABLE IF NOT EXISTS public.secure_navigation_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id bigint NOT NULL REFERENCES public.user_sessions(id) ON DELETE CASCADE,
  resource_type text NOT NULL,
  resource_id text NOT NULL,
  destination_path text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT secure_navigation_token_expiry_check CHECK (expires_at > issued_at),
  CONSTRAINT secure_navigation_destination_check CHECK (destination_path LIKE '/%')
);

CREATE INDEX IF NOT EXISTS secure_navigation_tokens_owner_session_idx
  ON public.secure_navigation_tokens (user_id, session_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS secure_navigation_tokens_expiry_idx
  ON public.secure_navigation_tokens (expires_at);

ALTER TABLE public.secure_navigation_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.secure_navigation_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.secure_navigation_tokens TO service_role;

UPDATE storage.buckets SET public = false WHERE id = 'past-papers';
