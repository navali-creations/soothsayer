-- Privileged functions stay off the client API; identity bindings remain private.
BEGIN;

-- Role-switching assertions need pgTAP even when new functions default to private.
-- These grants cover only pgTAP members and roll back with this test.
DO $$
BEGIN
  EXECUTE (
    SELECT string_agg(format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', d.objid::regprocedure), ';')
    FROM pg_depend d
    WHERE d.classid = 'pg_proc'::regclass AND d.refclassid = 'pg_extension'::regclass
      AND d.deptype = 'e' AND d.refobjid = (SELECT oid FROM pg_extension WHERE extname = 'pgtap')
  );
END;
$$;

SELECT plan(63);

CREATE TEMP TABLE restricted_functions (signature TEXT, service_callable BOOLEAN);
INSERT INTO restricted_functions VALUES
  ('public.ban_user(uuid,text,integer,text)', true),
  ('public.unban_user(uuid,text)', true),
  ('public.check_and_log_request(uuid,text,integer,integer,text,text)', true),
  ('public.log_api_request(text,text)', true),
  ('public.cleanup_old_api_requests()', true),
  ('public.flag_suspicious_uploads(uuid)', true),
  ('public.manage_card_population_cron_jobs()', true),
  ('public.populate_cards_for_game(text)', true),
  ('public.refresh_community_league_estimates_on_suspicion_change()', false);

SELECT ok(
  NOT has_function_privilege(api_role, signature, 'EXECUTE'),
  format('%s cannot execute %s', api_role, signature)
)
FROM restricted_functions
CROSS JOIN (VALUES ('anon'), ('authenticated')) AS roles(api_role);

SELECT is(
  has_function_privilege('service_role', signature, 'EXECUTE'),
  service_callable,
  format('service_role execution matches the intended boundary for %s', signature)
)
FROM restricted_functions;

SELECT ok(
  has_function_privilege(api_role, 'public.get_latest_snapshot_for_league(uuid)', 'EXECUTE'),
  format('%s retains access to the public SECURITY INVOKER snapshot RPC', api_role)
)
FROM (VALUES ('anon'), ('authenticated')) AS roles(api_role);

SELECT ok(
  (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
    WHERE oid = 'public.community_contributor_identities'::regclass),
  'identity bindings retain enabled and forced RLS'
);
SELECT policies_are('public', 'community_contributor_identities',
  ARRAY['deny_direct_identity_access'], 'identity bindings have an explicit deny policy');
SELECT ok(
  (SELECT NOT polpermissive AND polcmd = '*' AND polroles = ARRAY[0::oid]
      AND pg_get_expr(polqual, polrelid) = 'false'
      AND pg_get_expr(polwithcheck, polrelid) = 'false'
    FROM pg_policy
    WHERE polrelid = 'public.community_contributor_identities'::regclass
      AND polname = 'deny_direct_identity_access'),
  'identity policy explicitly denies reads and writes for every non-bypass role'
);
SELECT ok(
  NOT has_table_privilege(api_role, 'public.community_contributor_identities',
    'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  format('%s has no direct table grants on identity bindings', api_role)
)
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(api_role);

-- Exercise real newly-created function ACLs, including PUBLIC's global default.
CREATE FUNCTION public.security_advisor_default_privilege_probe()
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS 'SELECT 1';
SELECT ok(
  NOT has_function_privilege(api_role, 'public.security_advisor_default_privilege_probe()', 'EXECUTE'),
  format('new functions do not automatically grant EXECUTE to %s', api_role)
)
FROM (VALUES ('anon'), ('authenticated')) AS roles(api_role);
SELECT is_empty(
  $$SELECT 1 FROM pg_proc p,
      LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = 'public.security_advisor_default_privilege_probe()'::regprocedure
      AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'$$,
  'new functions do not inherit PostgreSQL global PUBLIC execution'
);

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.ban_user(NULL, 'abuse', NULL, 'security-advisor-client')$$,
  '42501', 'permission denied for function ban_user', 'anon cannot ban an identifier');
SELECT throws_ok($$SELECT public.unban_user(NULL, 'security-advisor-client')$$,
  '42501', 'permission denied for function unban_user', 'anon cannot remove a ban');
SELECT throws_ok($$SELECT public.check_and_log_request(NULL, 'security-advisor', 60, 10, NULL, 'security-advisor-client')$$,
  '42501', 'permission denied for function check_and_log_request', 'anon cannot fabricate rate-limit records');
SELECT throws_ok($$SELECT public.log_api_request('security-advisor', NULL)$$,
  '42501', 'permission denied for function log_api_request', 'anon cannot call the legacy logger');
SELECT throws_ok($$SELECT * FROM public.community_contributor_identities$$,
  '42501', 'permission denied for table community_contributor_identities', 'anon cannot read identity bindings');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.ban_user(NULL, 'abuse', NULL, 'security-advisor-client')$$,
  '42501', 'permission denied for function ban_user', 'authenticated cannot ban an identifier');
SELECT throws_ok($$SELECT public.unban_user(NULL, 'security-advisor-client')$$,
  '42501', 'permission denied for function unban_user', 'authenticated cannot remove a ban');
SELECT throws_ok($$SELECT public.check_and_log_request(NULL, 'security-advisor', 60, 10, NULL, 'security-advisor-client')$$,
  '42501', 'permission denied for function check_and_log_request', 'authenticated cannot fabricate rate-limit records');
SELECT throws_ok($$SELECT public.log_api_request('security-advisor', NULL)$$,
  '42501', 'permission denied for function log_api_request', 'authenticated cannot call the legacy logger');
SELECT throws_ok($$SELECT * FROM public.community_contributor_identities$$,
  '42501', 'permission denied for table community_contributor_identities', 'authenticated cannot read identity bindings');
RESET ROLE;

INSERT INTO public.poe_leagues (id, game, league_id, name, is_active)
VALUES ('fe000000-0000-4000-8000-000000000001', 'poe1', 'security-advisor', 'Security Advisor', false);
INSERT INTO public.cards (game, name) VALUES ('poe1', 'Security Advisor Card');

SET LOCAL ROLE service_role;
SELECT throws_ok($$SELECT * FROM public.community_contributor_identities$$,
  '42501', 'permission denied for table community_contributor_identities', 'service_role cannot directly read identity bindings');
SELECT is(public.ban_user(NULL, 'abuse', NULL, 'security-advisor-service')->>'success',
  'true', 'service_role can ban an identifier');
SELECT is(public.check_and_log_request(NULL, 'security-advisor', 60, 10, NULL, 'security-advisor-service')->>'reason',
  'banned', 'service_role rate limiting still enforces bans');
SELECT is(public.unban_user(NULL, 'security-advisor-service')->>'success',
  'true', 'service_role can remove a ban');
SELECT is(public.check_and_log_request(NULL, 'security-advisor', 60, 10, NULL, 'security-advisor-service')->>'allowed',
  'true', 'service_role can log an allowed request');
SELECT lives_ok($$SELECT public.merge_community_upload_data(
  'fe000000-0000-4000-8000-000000000001', 'security-advisor-service', NULL, NULL, false,
  '[{"card_name":"Security Advisor Card","count":1}]'::jsonb)$$,
  'service_role uploads can still execute private identity helpers and triggers');
SELECT lives_ok($$UPDATE public.community_uploads SET is_suspicious = true
  WHERE device_id = 'security-advisor-service'$$,
  'service_role moderation still executes the private aggregate refresh trigger');
RESET ROLE;

-- Even an accidental grant and permissive policy must not expose the registry.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_contributor_identities TO anon, authenticated;
CREATE POLICY security_advisor_accidental_allow ON public.community_contributor_identities
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

SET LOCAL ROLE anon;
SELECT is((SELECT COUNT(*)::INTEGER FROM public.community_contributor_identities), 0,
  'restrictive identity policy blocks anon reads despite a permissive policy');
SELECT throws_ok($$INSERT INTO public.community_contributor_identities (device_id, state)
  VALUES ('security-advisor-forged', 'anonymous')$$,
  '42501', 'new row violates row-level security policy "deny_direct_identity_access" for table "community_contributor_identities"',
  'restrictive identity policy blocks anon inserts');
WITH changed AS (UPDATE public.community_contributor_identities SET state = 'conflicted' RETURNING 1)
SELECT is(COUNT(*)::INTEGER, 0, 'restrictive identity policy blocks anon updates') FROM changed;
WITH changed AS (DELETE FROM public.community_contributor_identities RETURNING 1)
SELECT is(COUNT(*)::INTEGER, 0, 'restrictive identity policy blocks anon deletes') FROM changed;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT is((SELECT COUNT(*)::INTEGER FROM public.community_contributor_identities), 0,
  'restrictive identity policy blocks authenticated reads despite a permissive policy');
SELECT throws_ok($$INSERT INTO public.community_contributor_identities (device_id, state)
  VALUES ('security-advisor-forged', 'anonymous')$$,
  '42501', 'new row violates row-level security policy "deny_direct_identity_access" for table "community_contributor_identities"',
  'restrictive identity policy blocks authenticated inserts');
WITH changed AS (UPDATE public.community_contributor_identities SET state = 'conflicted' RETURNING 1)
SELECT is(COUNT(*)::INTEGER, 0, 'restrictive identity policy blocks authenticated updates') FROM changed;
WITH changed AS (DELETE FROM public.community_contributor_identities RETURNING 1)
SELECT is(COUNT(*)::INTEGER, 0, 'restrictive identity policy blocks authenticated deletes') FROM changed;
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
