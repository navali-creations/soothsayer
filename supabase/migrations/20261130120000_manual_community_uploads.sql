-- Manual submissions retain their own provenance and never claim GGG proof.
BEGIN;

ALTER TABLE public.community_uploads
  ADD COLUMN IF NOT EXISTS upload_source TEXT NOT NULL DEFAULT 'app'
    CHECK (upload_source IN ('app', 'manual')),
  ADD COLUMN IF NOT EXISTS contributor_label TEXT CHECK (length(contributor_label) BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS source_note TEXT CHECK (length(source_note) <= 2000);

CREATE INDEX IF NOT EXISTS idx_community_uploads_manual_league
  ON public.community_uploads (league_id)
  WHERE upload_source = 'manual' AND upload_count > 0;

CREATE OR REPLACE FUNCTION public.enforce_community_upload_source()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.upload_source IS DISTINCT FROM OLD.upload_source THEN
    RAISE EXCEPTION 'community_upload_source_immutable' USING ERRCODE = '42501';
  END IF;
  IF (NEW.upload_source = 'manual') IS DISTINCT FROM (NEW.device_id ~ '^manual:[0-9a-f]{64}$')
    OR (NEW.upload_source = 'manual' AND (NEW.is_verified OR NEW.ggg_uuid IS NOT NULL)) THEN
    RAISE EXCEPTION 'invalid_community_upload_source' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_community_upload_source() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS enforce_community_upload_source ON public.community_uploads;
CREATE TRIGGER enforce_community_upload_source
  BEFORE INSERT OR UPDATE OF upload_source, device_id, is_verified, ggg_uuid ON public.community_uploads
  FOR EACH ROW EXECUTE FUNCTION public.enforce_community_upload_source();

ALTER TABLE public.community_league_estimates
  ADD COLUMN IF NOT EXISTS manual_observed_total BIGINT NOT NULL DEFAULT 0 CHECK (manual_observed_total >= 0),
  ADD COLUMN IF NOT EXISTS manual_card_observed_total BIGINT NOT NULL DEFAULT 0 CHECK (manual_card_observed_total >= 0),
  ADD COLUMN IF NOT EXISTS manual_contributors INTEGER NOT NULL DEFAULT 0 CHECK (manual_contributors >= 0);
ALTER TABLE public.community_league_card_estimates
  ADD COLUMN IF NOT EXISTS manual_count BIGINT NOT NULL DEFAULT 0 CHECK (manual_count >= 0),
  ADD COLUMN IF NOT EXISTS manual_contributors INTEGER NOT NULL DEFAULT 0 CHECK (manual_contributors >= 0),
  ADD COLUMN IF NOT EXISTS manual_community_estimated_weight DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS manual_community_estimated_chance DOUBLE PRECISION;

-- Retain the existing all/verified calculations in one implementation.
DO $$ BEGIN
  IF to_regprocedure('public.refresh_community_league_card_estimates_base(uuid)') IS NULL THEN
    ALTER FUNCTION public.refresh_community_league_card_estimates(UUID)
      RENAME TO refresh_community_league_card_estimates_base;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.refresh_community_league_card_estimates_base(UUID)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.refresh_community_league_card_estimates(p_league_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- Serialize refreshes for different contributors to the same league.
  PERFORM pg_advisory_xact_lock(hashtextextended('community-estimates:' || p_league_id::TEXT, 0));
  PERFORM public.refresh_community_league_card_estimates_base(p_league_id);

  WITH totals AS (
    SELECT e.aggregate_scope,
      COALESCE(SUM(u.total_cards_uploaded::BIGINT), 0) AS observed_total,
      COUNT(DISTINCT u.device_id)::INTEGER AS contributors
    FROM public.community_league_estimates e
    LEFT JOIN public.community_uploads u ON u.league_id = e.league_id
      AND u.upload_source = 'manual' AND u.upload_count > 0
      AND (e.aggregate_scope = 'all' OR NOT u.is_suspicious)
    WHERE e.league_id = p_league_id GROUP BY e.aggregate_scope
  )
  UPDATE public.community_league_estimates e SET manual_observed_total = t.observed_total,
    manual_contributors = t.contributors
  FROM totals t WHERE e.league_id = p_league_id AND e.aggregate_scope = t.aggregate_scope;

  WITH counts AS (
    SELECT e.aggregate_scope, e.card_id,
      COALESCE(SUM(d.count::BIGINT), 0) AS count,
      COUNT(DISTINCT u.device_id) FILTER (WHERE d.upload_id IS NOT NULL)::INTEGER AS contributors
    FROM public.community_league_card_estimates e
    LEFT JOIN public.community_uploads u ON u.league_id = e.league_id
      AND u.upload_source = 'manual' AND u.upload_count > 0
      AND (e.aggregate_scope = 'all' OR NOT u.is_suspicious)
    LEFT JOIN public.community_card_data d ON d.upload_id = u.id AND d.card_id = e.card_id
    WHERE e.league_id = p_league_id GROUP BY e.aggregate_scope, e.card_id
  )
  UPDATE public.community_league_card_estimates e
    SET manual_count = c.count, manual_contributors = c.contributors
  FROM counts c WHERE e.league_id = p_league_id AND e.aggregate_scope = c.aggregate_scope AND e.card_id = c.card_id;

  WITH anchors AS (
    SELECT e.aggregate_scope, e.manual_count AS count
    FROM public.community_league_card_estimates e JOIN public.cards c ON c.id = e.card_id
    WHERE e.league_id = p_league_id AND c.name = 'Rain of Chaos'
  )
  UPDATE public.community_league_card_estimates e SET manual_community_estimated_weight =
    CASE WHEN a.count > 0 AND e.manual_count > 0 THEN
      ROUND((POWER(e.manual_count::DOUBLE PRECISION, 1.5) / (POWER(a.count::DOUBLE PRECISION, 1.5) / 121400))::NUMERIC, 3)::DOUBLE PRECISION
    ELSE NULL END
  FROM anchors a WHERE e.league_id = p_league_id AND e.aggregate_scope = a.aggregate_scope;

  WITH totals AS (
    SELECT aggregate_scope, SUM(manual_count) AS count,
      SUM(manual_community_estimated_weight) AS weight
    FROM public.community_league_card_estimates WHERE league_id = p_league_id GROUP BY aggregate_scope
  ), weights AS (
    UPDATE public.community_league_card_estimates e SET manual_community_estimated_chance =
      CASE WHEN t.weight > 0 AND e.manual_community_estimated_weight IS NOT NULL
        THEN ROUND((e.manual_community_estimated_weight / t.weight)::NUMERIC, 12)::DOUBLE PRECISION ELSE NULL END
    FROM totals t WHERE e.league_id = p_league_id AND e.aggregate_scope = t.aggregate_scope
  )
  UPDATE public.community_league_estimates e SET manual_card_observed_total = t.count
  FROM totals t WHERE e.league_id = p_league_id AND e.aggregate_scope = t.aggregate_scope;
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_community_league_card_estimates(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_community_league_card_estimates(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.import_manual_community_upload(
  p_league_id UUID, p_contributor_key TEXT, p_contributor_label TEXT, p_source_note TEXT, p_cards JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_device TEXT;
  v_limits RECORD;
  v_result JSONB;
  v_upload public.community_uploads%ROWTYPE;
  v_chi DOUBLE PRECISION;
  v_round DOUBLE PRECISION;
  v_unique INTEGER;
  v_reasons TEXT[] := '{}';
BEGIN
  IF p_contributor_key IS NULL OR p_contributor_key !~ '^[a-z0-9][a-z0-9._-]{0,99}$'
    OR p_contributor_label IS NULL OR length(btrim(p_contributor_label)) NOT BETWEEN 1 AND 200
    OR p_contributor_label ~ '[[:cntrl:]]' OR p_source_note ~ '[[:cntrl:]]'
    OR length(p_source_note) > 2000 THEN
    RAISE EXCEPTION 'invalid_manual_contributor' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_limits FROM public.community_upload_limits();
  -- The legacy recordset casts counts to INTEGER. Validate JSON types and
  -- integrality first, so PostgreSQL cannot round fractions or coerce strings.
  IF p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' THEN
    RAISE EXCEPTION 'invalid_manual_card_payload' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_cards) NOT BETWEEN 1 AND v_limits.max_cards OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_cards) AS input(card)
    WHERE jsonb_typeof(card) <> 'object'
      OR jsonb_typeof(card->'card_name') IS DISTINCT FROM 'string'
      OR length(card->>'card_name') NOT BETWEEN 1 AND 200
      OR card->>'card_name' IS DISTINCT FROM btrim(card->>'card_name')
      OR card ? 'card_id'
      OR NOT CASE WHEN jsonb_typeof(card->'count') = 'number' THEN
        (card->>'count')::NUMERIC BETWEEN 1 AND v_limits.max_card_count
        AND (card->>'count')::NUMERIC = trunc((card->>'count')::NUMERIC)
      ELSE false END
  ) THEN
    RAISE EXCEPTION 'invalid_manual_card_payload' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.poe_leagues WHERE id = p_league_id AND game = 'poe1' AND is_active
    AND lower(name) != 'standard' AND (start_at IS NULL OR start_at <= clock_timestamp())
    AND (end_at IS NULL OR end_at > clock_timestamp()) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'manual_upload_requires_current_league' USING ERRCODE = '22023'; END IF;
  v_device := 'manual:' || encode(sha256(convert_to(p_contributor_key, 'UTF8')), 'hex');
  PERFORM public.assert_community_identity(v_device, NULL);
  INSERT INTO public.community_uploads (league_id, device_id, upload_source, contributor_label, source_note, upload_count)
    VALUES (p_league_id, v_device, 'manual', btrim(p_contributor_label), NULLIF(btrim(p_source_note), ''), 0)
    ON CONFLICT (league_id, device_id) DO UPDATE SET contributor_label = EXCLUDED.contributor_label, source_note = EXCLUDED.source_note;

  -- This private merge preserves cumulative maxima and ownership. Source is
  -- already manual before its aggregate refresh; errors roll back metadata too.
  v_result := public.merge_community_upload_data_legacy(p_league_id, v_device, NULL, NULL, false, p_cards);
  SELECT * INTO STRICT v_upload FROM public.community_uploads WHERE league_id = p_league_id AND device_id = v_device;
  SELECT COUNT(*), AVG((count % 10 = 0)::INTEGER) INTO v_unique, v_round
    FROM public.community_card_data WHERE upload_id = v_upload.id;
  IF v_upload.total_cards_uploaded >= 500 THEN
    IF v_unique >= 50 THEN
      WITH expected(digit, probability) AS (VALUES (1,0.301),(2,0.176),(3,0.125),(4,0.097),(5,0.079),(6,0.067),(7,0.058),(8,0.051),(9,0.046)),
      observed AS (SELECT left(count::TEXT,1)::INTEGER AS digit, COUNT(*) AS n FROM public.community_card_data WHERE upload_id = v_upload.id GROUP BY 1)
      SELECT SUM(POWER(COALESCE(o.n,0) - v_unique * e.probability, 2) / (v_unique * e.probability)) INTO v_chi
        FROM expected e LEFT JOIN observed o USING (digit);
      IF v_chi >= 20.09 THEN v_reasons := array_append(v_reasons, 'benfords_law_violation'); END IF;
    END IF;
    IF v_unique >= 10 AND v_round > 0.5 THEN v_reasons := array_append(v_reasons, 'excessive_round_numbers'); END IF;
  END IF;
  IF cardinality(v_reasons) > 0 THEN
    UPDATE public.community_uploads SET is_suspicious = true,
      suspicion_reasons = ARRAY(SELECT DISTINCT unnest(COALESCE(v_upload.suspicion_reasons, '{}') || v_reasons)) WHERE id = v_upload.id;
  END IF;
  RETURN v_result || jsonb_build_object('unique_cards', v_unique, 'upload_source', 'manual',
    'suspicion_reasons', COALESCE((SELECT suspicion_reasons FROM public.community_uploads WHERE id = v_upload.id), '{}'));
END;
$$;
REVOKE ALL ON FUNCTION public.import_manual_community_upload(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_manual_community_upload(UUID, TEXT, TEXT, TEXT, JSONB) TO service_role;

-- App RPC guards and initial current-league refresh follow below.

CREATE OR REPLACE FUNCTION public.merge_community_upload_data(
  p_league_id UUID, p_device_id TEXT, p_ggg_uuid TEXT, p_ggg_username TEXT, p_is_verified BOOLEAN, p_cards JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF btrim(p_device_id) LIKE 'manual:%' THEN
    RAISE EXCEPTION 'manual_identity_requires_manual_import' USING ERRCODE = '42501';
  END IF;
  IF p_is_verified IS DISTINCT FROM (p_ggg_uuid IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_community_identity' USING ERRCODE = '22023';
  END IF;
  PERFORM public.assert_community_identity(p_device_id, p_ggg_uuid);
  INSERT INTO public.community_uploads (league_id, device_id, ggg_uuid, ggg_username, is_verified, total_cards_uploaded, upload_count)
    VALUES (p_league_id, BTRIM(p_device_id), p_ggg_uuid, p_ggg_username, p_is_verified, 0, 0)
    ON CONFLICT (league_id, device_id) DO NOTHING;
  RETURN public.merge_community_upload_data_legacy(p_league_id, BTRIM(p_device_id), p_ggg_uuid, p_ggg_username, p_is_verified, p_cards);
END;
$$;

CREATE OR REPLACE FUNCTION public.ingest_community_drop_events(p_league_id UUID, p_device_id TEXT, p_events JSONB, p_ggg_uuid TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF btrim(p_device_id) LIKE 'manual:%' THEN
    RAISE EXCEPTION 'manual_identity_requires_manual_import' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_community_identity(p_device_id, p_ggg_uuid);
  INSERT INTO public.community_uploads (league_id, device_id, ggg_uuid, is_verified, total_cards_uploaded, upload_count)
    VALUES (p_league_id, BTRIM(p_device_id), p_ggg_uuid, p_ggg_uuid IS NOT NULL, 0, 0)
    ON CONFLICT (league_id, device_id) DO NOTHING;
  RETURN public.ingest_community_drop_events_legacy(p_league_id, BTRIM(p_device_id), p_events);
END;
$$;

DO $$ DECLARE v_league UUID; BEGIN
  FOR v_league IN SELECT id FROM public.poe_leagues WHERE is_active LOOP
    PERFORM public.refresh_community_league_card_estimates(v_league);
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
