-- Keep privileged RPCs behind Edge Functions/admin clients. Supabase may grant
-- EXECUTE directly to API roles, independently of PostgreSQL's PUBLIC grant.
-- Target the nine functions reported by the production Security Advisor.
BEGIN;

REVOKE EXECUTE ON FUNCTION
  public.ban_user(UUID, TEXT, INTEGER, TEXT),
  public.unban_user(UUID, TEXT),
  public.check_and_log_request(UUID, TEXT, INTEGER, INTEGER, TEXT, TEXT),
  public.log_api_request(TEXT, TEXT),
  public.cleanup_old_api_requests(),
  public.flag_suspicious_uploads(UUID),
  public.manage_card_population_cron_jobs(),
  public.populate_cards_for_game(TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.ban_user(UUID, TEXT, INTEGER, TEXT),
  public.unban_user(UUID, TEXT),
  public.check_and_log_request(UUID, TEXT, INTEGER, INTEGER, TEXT, TEXT),
  public.log_api_request(TEXT, TEXT),
  public.cleanup_old_api_requests(),
  public.flag_suspicious_uploads(UUID),
  public.manage_card_population_cron_jobs(),
  public.populate_cards_for_game(TEXT)
TO service_role;

-- Installed triggers still execute normally; API roles never call these directly.
REVOKE EXECUTE ON FUNCTION
  public.refresh_community_league_estimates_on_suspicion_change()
FROM PUBLIC, anon, authenticated, service_role;

-- These defaults apply to functions created by this migration role (normally
-- postgres). PUBLIC's built-in default must be revoked globally: a schema-only
-- revoke cannot remove it. Also remove any global/schema grants to API roles.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS
  FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS
  FROM PUBLIC, anon, authenticated;

-- The registry is intentionally accessible only inside owner-executed identity
-- helpers. Make the existing default-deny RLS behavior explicit without adding
-- table grants. A restrictive policy also blocks accidental permissive policies.
ALTER TABLE public.community_contributor_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_contributor_identities FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.community_contributor_identities
  FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS deny_direct_identity_access
  ON public.community_contributor_identities;
CREATE POLICY deny_direct_identity_access
  ON public.community_contributor_identities
  AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (false)
  WITH CHECK (false);

COMMENT ON POLICY deny_direct_identity_access
  ON public.community_contributor_identities
  IS 'Private identity registry: direct access is denied; SECURITY DEFINER identity helpers maintain bindings.';

COMMIT;
