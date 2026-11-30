import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  enforceRateLimitByIdentifier,
  responseJson,
} from "../_shared/utils.ts";
import {
  getConfiguredWraeclastApiKey,
  getHttpErrorStatus,
  hashWraeclastApiKey,
  isTrustedWraeclastCaller,
  timingSafeEqualStrings,
  WRAECLAST_TRUSTED_CALLER_APP_VERSION,
} from "../_shared/wraeclast-api.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "x-api-key, x-caller-token, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

/**
 * GET /get-community-drop-rates?game=poe1
 *
 * Public API for wraeclast.cards — returns aggregated community drop-rate data
 * for every card in the requested game, broken down by league.
 *
 * Auth: x-api-key header validated against the `WRAECLAST_CARDS_API_KEY`
 * Supabase Edge Function secret. Trusted publishing calls may also provide an
 * x-caller-token matching `WRAECLAST_CARDS_CALLER_TOKEN`.
 */
// Rate limit: 100 requests per hour per API key, enforced atomically via DB
const RATE_LIMIT_MAX = 100;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const COMMUNITY_WEIGHT_ANCHOR_CARD = "Rain of Chaos";
const COMMUNITY_WEIGHT_ANCHOR_WEIGHT = 121400;

function roundRatio(value: number | null): number | null {
  if (value === null) return null;
  if (!Number.isFinite(value)) return null;
  return Number(value.toFixed(12));
}

function ratioFromCounts(count: number, total: number): number {
  if (!Number.isFinite(count) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return roundRatio(count / total) ?? 0;
}

function roundWeight(value: number | null): number | null {
  if (value === null) return null;
  if (!Number.isFinite(value)) return null;
  return Number(value.toFixed(3));
}

function communityWeightScale(anchorCount: number): number | null {
  if (!Number.isFinite(anchorCount) || anchorCount <= 0) return null;
  return anchorCount ** 1.5 / COMMUNITY_WEIGHT_ANCHOR_WEIGHT;
}

function estimateCommunityWeight(
  count: number,
  scale: number | null,
): number | null {
  if (!Number.isFinite(count) || count <= 0 || !scale) return null;
  return roundWeight(count ** 1.5 / scale);
}

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : Number(value);
}

Deno.serve(async (req: Request) => {
  // ── CORS preflight ──────────────────────────────────────────────────
  if (req.method === "OPTIONS") {
    return responseJson({ status: 200, headers: CORS_HEADERS });
  }

  if (req.method !== "GET") {
    return responseJson({
      status: 405,
      body: { error: "Method not allowed" },
      headers: CORS_HEADERS,
    });
  }

  // ── Validate API key ────────────────────────────────────────────────
  const apiKey = req.headers.get("x-api-key");

  if (!apiKey) {
    return responseJson({
      status: 401,
      body: { error: "Missing x-api-key header" },
      headers: CORS_HEADERS,
    });
  }

  const configuredApiKey = getConfiguredWraeclastApiKey();

  if (!configuredApiKey) {
    console.error(
      "[get-community-drop-rates] WRAECLAST_CARDS_API_KEY is not configured",
    );
    return responseJson({
      status: 500,
      body: { error: "Internal server error" },
      headers: CORS_HEADERS,
    });
  }

  if (!(await timingSafeEqualStrings(apiKey, configuredApiKey))) {
    return responseJson({
      status: 401,
      body: { error: "Invalid API key" },
      headers: CORS_HEADERS,
    });
  }

  const callerToken = req.headers.get("x-caller-token");
  let appVersion: string | null = null;

  if (await isTrustedWraeclastCaller(callerToken)) {
    appVersion = WRAECLAST_TRUSTED_CALLER_APP_VERSION;
  }

  // ── Build service-role client ───────────────────────────────────────
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Rate limit by API key — atomic DB-backed enforcement via check_and_log_request
  // Uses a stable identifier derived from the API key (not the raw key itself)
  const identifier = await hashWraeclastApiKey(apiKey);

  try {
    await enforceRateLimitByIdentifier({
      adminClient: supabase,
      identifier,
      endpoint: "get-community-drop-rates",
      windowMs: RATE_LIMIT_WINDOW_MS,
      maxHits: RATE_LIMIT_MAX,
      appVersion,
    });
  } catch (error) {
    const status = getHttpErrorStatus(error);

    if (status === 403) {
      return responseJson({
        status: 403,
        body: { error: (error as Error).message || "Forbidden" },
        headers: CORS_HEADERS,
      });
    }

    if (status === 429) {
      return responseJson({
        status: 429,
        body: { error: "Rate limit exceeded. Try again later." },
        headers: CORS_HEADERS,
      });
    }

    console.error("[get-community-drop-rates] Rate limit error:", error);
    return responseJson({
      status: 500,
      body: { error: "Internal server error" },
      headers: CORS_HEADERS,
    });
  }

  // ── Parse & validate query params ───────────────────────────────────
  const url = new URL(req.url);
  const game = url.searchParams.get("game");
  const includeInactive =
    url.searchParams.get("include_inactive") === "true" ||
    url.searchParams.get("include_inactive") === "1";
  const excludeSuspicious =
    url.searchParams.get("exclude_suspicious") === "true" ||
    url.searchParams.get("exclude_suspicious") === "1";

  if (!game || !["poe1", "poe2"].includes(game)) {
    return responseJson({
      status: 400,
      body: {
        error: "Missing or invalid 'game' parameter. Must be poe1 or poe2",
      },
      headers: CORS_HEADERS,
    });
  }

  // ── Fetch leagues for this game ─────────────────────────────────────
  let leaguesQuery = supabase
    .from("poe_leagues")
    .select("id, name")
    .eq("game", game);

  if (!includeInactive) {
    leaguesQuery = leaguesQuery.eq("is_active", true);
  }

  const { data: leagues, error: leaguesError } = await leaguesQuery;

  if (leaguesError) {
    console.error(
      "[get-community-drop-rates] Failed to fetch leagues:",
      leaguesError,
    );
    return responseJson({
      status: 500,
      body: { error: "Failed to fetch leagues" },
      headers: CORS_HEADERS,
    });
  }

  if (!leagues || leagues.length === 0) {
    console.log(`[get-community-drop-rates] No leagues found for game=${game}`);
    return responseJson({
      status: 200,
      body: { game, leagues: [], cards: [] },
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
    });
  }

  const leagueRows: Array<{ id: string; name: string }> = leagues;
  const leagueIds = leagueRows.map((l) => l.id);
  const aggregateScope = excludeSuspicious ? "non_suspicious" : "all";

  type PersistedLeagueStats = {
    league_id: string;
    upload_count: number | string;
    observed_total: number | string;
    card_observed_total: number | string;
    contributors: number | string;
    verified_observed_total: number | string;
    manual_observed_total: number | string;
    verified_card_observed_total: number | string;
    manual_card_observed_total: number | string;
    verified_contributors: number | string;
    manual_contributors: number | string;
    excluded_suspicious_upload_count: number | string;
    excluded_suspicious_observed_total: number | string;
    unresolved_card_row_count: number | string;
    unresolved_card_observed_total: number | string;
  };

  type PersistedCardStats = {
    league_id: string;
    card_id: string;
    count: number | string;
    contributors: number | string;
    verified_count: number | string;
    manual_count: number | string;
    verified_contributors: number | string;
    manual_contributors: number | string;
    community_estimated_weight: number | string | null;
    community_estimated_chance: number | string | null;
    verified_community_estimated_weight: number | string | null;
    manual_community_estimated_weight: number | string | null;
    verified_community_estimated_chance: number | string | null;
    manual_community_estimated_chance: number | string | null;
  };

  type LeagueCardStats = {
    count: number;
    ratio: number;
    contributors: number;
    verified_count: number;
    manual_count: number;
    verified_ratio: number;
    manual_ratio: number;
    verified_contributors: number;
    manual_contributors: number;
    community_estimated_weight: number | null;
    community_estimated_chance: number | null;
    seen_vs_community_estimate: number | null;
    verified_community_estimated_weight: number | null;
    manual_community_estimated_weight: number | null;
    verified_community_estimated_chance: number | null;
    manual_community_estimated_chance: number | null;
    verified_seen_vs_community_estimate: number | null;
    manual_seen_vs_community_estimate: number | null;
  };

  async function buildPersistedAggregateResponse(): Promise<Response | null> {
    const { data: persistedLeagues, error: persistedLeaguesError } =
      await supabase
        .from("community_league_estimates")
        .select(
          [
            "league_id",
            "upload_count",
            "observed_total",
            "card_observed_total",
            "contributors",
            "verified_observed_total",
            "manual_observed_total",
            "verified_card_observed_total",
            "manual_card_observed_total",
            "verified_contributors",
            "manual_contributors",
            "excluded_suspicious_upload_count",
            "excluded_suspicious_observed_total",
            "unresolved_card_row_count",
            "unresolved_card_observed_total",
          ].join(", "),
        )
        .eq("aggregate_scope", aggregateScope)
        .in("league_id", leagueIds);

    if (persistedLeaguesError) {
      console.error(
        "[get-community-drop-rates] Failed to fetch persisted league aggregates:",
        persistedLeaguesError,
      );
      return responseJson({
        status: 500,
        body: { error: "Failed to fetch community league aggregates" },
        headers: CORS_HEADERS,
      });
    }

    const persistedCardRows: PersistedCardStats[] = [];
    const PAGE_SIZE = 1000;
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
      const { data: page, error: pageError } = await supabase
        .from("community_league_card_estimates")
        .select(
          [
            "league_id",
            "card_id",
            "count",
            "contributors",
            "verified_count",
            "manual_count",
            "verified_contributors",
            "manual_contributors",
            "community_estimated_weight",
            "community_estimated_chance",
            "verified_community_estimated_weight",
            "manual_community_estimated_weight",
            "verified_community_estimated_chance",
            "manual_community_estimated_chance",
          ].join(", "),
        )
        .eq("aggregate_scope", aggregateScope)
        .in("league_id", leagueIds)
        .order("league_id", { ascending: true })
        .order("card_id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (pageError) {
        console.error(
          "[get-community-drop-rates] Failed to fetch persisted card aggregate page:",
          pageError,
        );
        return responseJson({
          status: 500,
          body: { error: "Failed to fetch community card aggregates" },
          headers: CORS_HEADERS,
        });
      }

      if (!page || page.length === 0) {
        hasMore = false;
      } else {
        persistedCardRows.push(...(page as unknown as PersistedCardStats[]));
        hasMore = page.length === PAGE_SIZE;
        offset += PAGE_SIZE;
      }
    }

    const persistedLeagueById = new Map(
      ((persistedLeagues ?? []) as unknown as PersistedLeagueStats[]).map(
        (row) => [row.league_id, row],
      ),
    );

    function zeroLeagueStats(leagueId: string): PersistedLeagueStats {
      return {
        league_id: leagueId,
        upload_count: 0,
        observed_total: 0,
        card_observed_total: 0,
        contributors: 0,
        verified_observed_total: 0,
        manual_observed_total: 0,
        verified_card_observed_total: 0,
        manual_card_observed_total: 0,
        verified_contributors: 0,
        manual_contributors: 0,
        excluded_suspicious_upload_count: 0,
        excluded_suspicious_observed_total: 0,
        unresolved_card_row_count: 0,
        unresolved_card_observed_total: 0,
      };
    }

    const leaguesWithCardData = new Set(
      persistedCardRows.map((row) => row.league_id),
    );
    const hasAnyCommunityData =
      persistedCardRows.length > 0 ||
      [...persistedLeagueById.values()].some(
        (row) => toNumber(row.upload_count) > 0,
      );

    if (!hasAnyCommunityData) return null;

    const responseLeagues = leagueRows
      .filter(
        (league) =>
          !hasAnyCommunityData ||
          leaguesWithCardData.has(league.id) ||
          toNumber(persistedLeagueById.get(league.id)?.upload_count) > 0,
      )
      .map((league) => {
        const stats =
          persistedLeagueById.get(league.id) ?? zeroLeagueStats(league.id);

        return {
          id: league.id,
          name: league.name,
          upload_count: toNumber(stats.upload_count),
          observed_total: toNumber(stats.observed_total),
          card_observed_total: toNumber(stats.card_observed_total),
          contributors: toNumber(stats.contributors),
          verified_observed_total: toNumber(stats.verified_observed_total),
          manual_observed_total: toNumber(stats.manual_observed_total),
          verified_card_observed_total: toNumber(
            stats.verified_card_observed_total,
          ),
          manual_card_observed_total: toNumber(
            stats.manual_card_observed_total,
          ),
          verified_contributors: toNumber(stats.verified_contributors),
          manual_contributors: toNumber(stats.manual_contributors),
          excluded_suspicious_upload_count: toNumber(
            stats.excluded_suspicious_upload_count,
          ),
          excluded_suspicious_observed_total: toNumber(
            stats.excluded_suspicious_observed_total,
          ),
          unresolved_card_row_count: toNumber(stats.unresolved_card_row_count),
          unresolved_card_observed_total: toNumber(
            stats.unresolved_card_observed_total,
          ),
        };
      });

    if (persistedCardRows.length === 0) {
      return responseJson({
        status: 200,
        body: {
          game,
          leagues: responseLeagues,
          cards: [],
        },
        headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
      });
    }

    const cards: Array<{ id: string; name: string }> = [];
    const CARD_PAGE_SIZE = 1000;
    let cardOffset = 0;
    let hasMoreCards = true;

    while (hasMoreCards) {
      const { data: cardPage, error: cardsError } = await supabase
        .from("cards")
        .select("id, name")
        .eq("game", game)
        .order("id", { ascending: true })
        .range(cardOffset, cardOffset + CARD_PAGE_SIZE - 1);

      if (cardsError) {
        console.error(
          "[get-community-drop-rates] Failed to fetch cards:",
          cardsError,
        );
        return responseJson({
          status: 500,
          body: { error: "Failed to fetch cards" },
          headers: CORS_HEADERS,
        });
      }

      if (!cardPage || cardPage.length === 0) {
        hasMoreCards = false;
      } else {
        cards.push(...cardPage);
        hasMoreCards = cardPage.length === CARD_PAGE_SIZE;
        cardOffset += CARD_PAGE_SIZE;
      }
    }

    const cardById = new Map(cards.map((card) => [card.id, card]));
    const responseLeagueById = new Map(
      responseLeagues.map((league) => [league.id, league]),
    );
    const cardMap = new Map<string, Map<string, LeagueCardStats>>();

    for (const row of persistedCardRows) {
      const card = cardById.get(row.card_id);
      if (!card) continue;

      const league = responseLeagueById.get(row.league_id);
      const count = toNumber(row.count);
      const verifiedCount = toNumber(row.verified_count);
      const manualCount = toNumber(row.manual_count);
      const ratio = ratioFromCounts(count, league?.card_observed_total ?? 0);
      const verifiedRatio = ratioFromCounts(
        verifiedCount,
        league?.verified_card_observed_total ?? 0,
      );
      const manualRatio = ratioFromCounts(
        manualCount,
        league?.manual_card_observed_total ?? 0,
      );
      const communityChance =
        row.community_estimated_chance === null
          ? null
          : toNumber(row.community_estimated_chance);
      const verifiedCommunityChance =
        row.verified_community_estimated_chance === null
          ? null
          : toNumber(row.verified_community_estimated_chance);
      const manualCommunityChance =
        row.manual_community_estimated_chance == null
          ? null
          : toNumber(row.manual_community_estimated_chance);

      if (!cardMap.has(card.name)) {
        cardMap.set(card.name, new Map());
      }

      cardMap.get(card.name)!.set(row.league_id, {
        count,
        ratio,
        contributors: toNumber(row.contributors),
        verified_count: verifiedCount,
        manual_count: manualCount,
        verified_ratio: verifiedRatio,
        manual_ratio: manualRatio,
        verified_contributors: toNumber(row.verified_contributors),
        manual_contributors: toNumber(row.manual_contributors),
        community_estimated_weight:
          row.community_estimated_weight === null
            ? null
            : toNumber(row.community_estimated_weight),
        community_estimated_chance: communityChance,
        seen_vs_community_estimate:
          communityChance !== null && communityChance > 0
            ? roundRatio(ratio / communityChance)
            : null,
        verified_community_estimated_weight:
          row.verified_community_estimated_weight === null
            ? null
            : toNumber(row.verified_community_estimated_weight),
        verified_community_estimated_chance: verifiedCommunityChance,
        manual_community_estimated_weight:
          row.manual_community_estimated_weight == null
            ? null
            : toNumber(row.manual_community_estimated_weight),
        manual_community_estimated_chance: manualCommunityChance,
        verified_seen_vs_community_estimate:
          verifiedCommunityChance !== null &&
          verifiedCommunityChance > 0 &&
          verifiedCount > 0
            ? roundRatio(verifiedRatio / verifiedCommunityChance)
            : null,
        manual_seen_vs_community_estimate:
          manualCommunityChance !== null &&
          manualCommunityChance > 0 &&
          manualCount > 0
            ? roundRatio(manualRatio / manualCommunityChance)
            : null,
      });
    }

    const responseCards = [...cardMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, leagueMap]) => ({
        name,
        leagues: Object.fromEntries(leagueMap),
      }));

    console.log(
      `[get-community-drop-rates] game=${game} | leagues=${responseLeagues.length} | cards=${responseCards.length} | aggregate_scope=${aggregateScope}`,
    );

    return responseJson({
      status: 200,
      body: {
        game,
        leagues: responseLeagues,
        cards: responseCards,
      },
      headers: {
        ...CORS_HEADERS,
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  const persistedAggregateResponse = await buildPersistedAggregateResponse();
  if (persistedAggregateResponse) {
    return persistedAggregateResponse;
  }

  // ── Fetch uploads for these leagues ─────────────────────────────────
  const uploads: Array<{
    id: string;
    league_id: string;
    device_id: string;
    ggg_uuid: string | null;
    upload_source: "app" | "manual";
    is_verified: boolean;
    is_suspicious: boolean;
    total_cards_uploaded: number | null;
  }> = [];
  const UPLOAD_PAGE_SIZE = 1000;
  let uploadOffset = 0;
  let hasMoreUploads = true;

  while (hasMoreUploads) {
    const { data: uploadPage, error: uploadsError } = await supabase
      .from("community_uploads")
      .select(
        "id, league_id, device_id, ggg_uuid, upload_source, is_verified, is_suspicious, total_cards_uploaded",
      )
      .in("league_id", leagueIds)
      .gt("upload_count", 0)
      .order("id", { ascending: true })
      .range(uploadOffset, uploadOffset + UPLOAD_PAGE_SIZE - 1);

    if (uploadsError) {
      console.error(
        "[get-community-drop-rates] Failed to fetch uploads:",
        uploadsError,
      );
      return responseJson({
        status: 500,
        body: { error: "Failed to fetch community uploads" },
        headers: CORS_HEADERS,
      });
    }

    if (!uploadPage || uploadPage.length === 0) {
      hasMoreUploads = false;
    } else {
      uploads.push(...uploadPage);
      hasMoreUploads = uploadPage.length === UPLOAD_PAGE_SIZE;
      uploadOffset += UPLOAD_PAGE_SIZE;
    }
  }

  if (uploads.length === 0) {
    console.log(
      `[get-community-drop-rates] No community uploads for game=${game}`,
    );
    return responseJson({
      status: 200,
      body: {
        game,
        leagues: leagues.map((l) => ({
          id: l.id,
          name: l.name,
          upload_count: 0,
          observed_total: 0,
          card_observed_total: 0,
          contributors: 0,
          verified_observed_total: 0,
          manual_observed_total: 0,
          verified_card_observed_total: 0,
          manual_card_observed_total: 0,
          verified_contributors: 0,
          manual_contributors: 0,
          excluded_suspicious_upload_count: 0,
          excluded_suspicious_observed_total: 0,
          unresolved_card_row_count: 0,
          unresolved_card_observed_total: 0,
        })),
        cards: [],
      },
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
    });
  }

  const includedUploads = excludeSuspicious
    ? uploads.filter((u) => !u.is_suspicious)
    : uploads;

  type LeagueUploadStats = {
    upload_count: number;
    observed_total: number;
    card_observed_total: number;
    contributors: Set<string>;
    verified_observed_total: number;
    manual_observed_total: number;
    verified_card_observed_total: number;
    manual_card_observed_total: number;
    verified_contributors: Set<string>;
    manual_contributors: Set<string>;
    excluded_suspicious_upload_count: number;
    excluded_suspicious_observed_total: number;
    unresolved_card_row_count: number;
    unresolved_card_observed_total: number;
  };

  const leagueUploadStats = new Map<string, LeagueUploadStats>();

  function getLeagueUploadStats(leagueId: string): LeagueUploadStats {
    let stats = leagueUploadStats.get(leagueId);
    if (!stats) {
      stats = {
        upload_count: 0,
        observed_total: 0,
        card_observed_total: 0,
        contributors: new Set(),
        verified_observed_total: 0,
        manual_observed_total: 0,
        verified_card_observed_total: 0,
        manual_card_observed_total: 0,
        verified_contributors: new Set(),
        manual_contributors: new Set(),
        excluded_suspicious_upload_count: 0,
        excluded_suspicious_observed_total: 0,
        unresolved_card_row_count: 0,
        unresolved_card_observed_total: 0,
      };
      leagueUploadStats.set(leagueId, stats);
    }

    return stats;
  }

  for (const upload of uploads) {
    const stats = getLeagueUploadStats(upload.league_id);
    const totalCardsUploaded = upload.total_cards_uploaded ?? 0;

    if (upload.is_suspicious && excludeSuspicious) {
      stats.excluded_suspicious_upload_count++;
      stats.excluded_suspicious_observed_total += totalCardsUploaded;
      continue;
    }

    stats.upload_count++;
    stats.observed_total += totalCardsUploaded;
    stats.contributors.add(upload.device_id);

    if (upload.is_verified) {
      stats.verified_observed_total += totalCardsUploaded;
      if (upload.ggg_uuid) {
        stats.verified_contributors.add(upload.ggg_uuid);
      }
    }
    if (upload.upload_source === "manual") {
      stats.manual_observed_total += totalCardsUploaded;
      if (upload.device_id) {
        stats.manual_contributors.add(upload.device_id);
      }
    }
  }

  if (includedUploads.length === 0) {
    console.log(
      `[get-community-drop-rates] No included community uploads for game=${game}`,
    );
    return responseJson({
      status: 200,
      body: {
        game,
        leagues: leagues.map((l) => {
          const stats = getLeagueUploadStats(l.id);
          return {
            id: l.id,
            name: l.name,
            upload_count: stats.upload_count,
            observed_total: stats.observed_total,
            card_observed_total: stats.card_observed_total,
            contributors: stats.contributors.size,
            verified_observed_total: stats.verified_observed_total,
            manual_observed_total: stats.manual_observed_total,
            verified_card_observed_total: stats.verified_card_observed_total,
            manual_card_observed_total: stats.manual_card_observed_total,
            verified_contributors: stats.verified_contributors.size,
            manual_contributors: stats.manual_contributors.size,
            excluded_suspicious_upload_count:
              stats.excluded_suspicious_upload_count,
            excluded_suspicious_observed_total:
              stats.excluded_suspicious_observed_total,
            unresolved_card_row_count: stats.unresolved_card_row_count,
            unresolved_card_observed_total:
              stats.unresolved_card_observed_total,
          };
        }),
        cards: [],
      },
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
    });
  }

  const uploadIds = includedUploads.map((u) => u.id);

  // Build lookup maps for uploads
  const uploadById = new Map(includedUploads.map((u) => [u.id, u]));

  // ── Fetch and aggregate card data for these uploads ─────────────────
  type LeagueAgg = {
    total_count: number;
    row_count: number;
    contributors: Set<string>;
    verified_count: number;
    manual_count: number;
    verified_contributors: Set<string>;
    manual_contributors: Set<string>;
  };

  const rawAggMap = new Map<string, Map<string, LeagueAgg>>();
  let hasCardData = false;
  // Supabase projects commonly cap PostgREST responses at 1,000 rows. Keep the
  // requested page size at that cap so a full page reliably means "fetch more".
  const PAGE_SIZE = 1000;
  // Keep the encoded PostgREST `in.(...)` filter comfortably below common
  // proxy URL limits even when upload IDs are UUIDs.
  const UPLOAD_ID_BATCH_SIZE = 100;

  for (
    let batchStart = 0;
    batchStart < uploadIds.length;
    batchStart += UPLOAD_ID_BATCH_SIZE
  ) {
    const uploadIdBatch = uploadIds.slice(
      batchStart,
      batchStart + UPLOAD_ID_BATCH_SIZE,
    );
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
      const { data: page, error: pageError } = await supabase
        .from("community_card_data")
        .select("upload_id, card_id, count")
        .in("upload_id", uploadIdBatch)
        .order("upload_id", { ascending: true })
        .order("card_id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (pageError) {
        console.error(
          "[get-community-drop-rates] Failed to fetch card data page:",
          pageError,
        );
        return responseJson({
          status: 500,
          body: { error: "Failed to fetch community card data" },
          headers: CORS_HEADERS,
        });
      }

      if (!page || page.length === 0) break;
      hasCardData = true;

      for (const row of page) {
        const upload = uploadById.get(row.upload_id);
        if (!upload) continue;

        const leagueId = upload.league_id;
        const leagueStats = getLeagueUploadStats(leagueId);
        leagueStats.card_observed_total += row.count;
        if (upload.is_verified) {
          leagueStats.verified_card_observed_total += row.count;
        }
        if (upload.upload_source === "manual") {
          leagueStats.manual_card_observed_total += row.count;
        }

        if (!rawAggMap.has(row.card_id)) {
          rawAggMap.set(row.card_id, new Map());
        }
        const leagueMap = rawAggMap.get(row.card_id)!;
        if (!leagueMap.has(leagueId)) {
          leagueMap.set(leagueId, {
            total_count: 0,
            row_count: 0,
            contributors: new Set(),
            verified_count: 0,
            manual_count: 0,
            verified_contributors: new Set(),
            manual_contributors: new Set(),
          });
        }

        const agg = leagueMap.get(leagueId)!;
        agg.total_count += row.count;
        agg.row_count++;
        agg.contributors.add(upload.device_id);
        if (upload.is_verified) {
          agg.verified_count += row.count;
          if (upload.ggg_uuid) {
            agg.verified_contributors.add(upload.ggg_uuid);
          }
        }
        if (upload.upload_source === "manual") {
          agg.manual_count += row.count;
          if (upload.device_id) {
            agg.manual_contributors.add(upload.device_id);
          }
        }
      }

      hasMore = page.length === PAGE_SIZE;
      offset += PAGE_SIZE;
    }
  }

  if (!hasCardData) {
    console.log(`[get-community-drop-rates] No card data for game=${game}`);
    return responseJson({
      status: 200,
      body: {
        game,
        leagues: leagues.map((l) => {
          const stats = getLeagueUploadStats(l.id);
          return {
            id: l.id,
            name: l.name,
            upload_count: stats.upload_count,
            observed_total: stats.observed_total,
            card_observed_total: stats.card_observed_total,
            contributors: stats.contributors.size,
            verified_observed_total: stats.verified_observed_total,
            manual_observed_total: stats.manual_observed_total,
            verified_card_observed_total: stats.verified_card_observed_total,
            manual_card_observed_total: stats.manual_card_observed_total,
            verified_contributors: stats.verified_contributors.size,
            manual_contributors: stats.manual_contributors.size,
            excluded_suspicious_upload_count:
              stats.excluded_suspicious_upload_count,
            excluded_suspicious_observed_total:
              stats.excluded_suspicious_observed_total,
            unresolved_card_row_count: stats.unresolved_card_row_count,
            unresolved_card_observed_total:
              stats.unresolved_card_observed_total,
          };
        }),
        cards: [],
      },
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
    });
  }

  // ── Fetch cards for this game ───────────────────────────────────────
  const cards: Array<{ id: string; name: string }> = [];
  const CARD_PAGE_SIZE = 1000;
  let cardOffset = 0;
  let hasMoreCards = true;

  while (hasMoreCards) {
    const { data: cardPage, error: cardsError } = await supabase
      .from("cards")
      .select("id, name")
      .eq("game", game)
      .order("id", { ascending: true })
      .range(cardOffset, cardOffset + CARD_PAGE_SIZE - 1);

    if (cardsError) {
      console.error(
        "[get-community-drop-rates] Failed to fetch cards:",
        cardsError,
      );
      return responseJson({
        status: 500,
        body: { error: "Failed to fetch cards" },
        headers: CORS_HEADERS,
      });
    }

    if (!cardPage || cardPage.length === 0) {
      hasMoreCards = false;
    } else {
      cards.push(...cardPage);
      hasMoreCards = cardPage.length === CARD_PAGE_SIZE;
      cardOffset += CARD_PAGE_SIZE;
    }
  }

  const cardById = new Map(cards.map((c) => [c.id, c]));

  // Resolve card IDs after aggregation so raw rows are never retained in memory.
  const aggMap = new Map<string, Map<string, LeagueAgg>>();
  for (const [cardId, leagueMap] of rawAggMap) {
    const card = cardById.get(cardId);
    if (!card) {
      for (const [leagueId, agg] of leagueMap) {
        const leagueStats = getLeagueUploadStats(leagueId);
        leagueStats.unresolved_card_row_count += agg.row_count;
        leagueStats.unresolved_card_observed_total += agg.total_count;
      }
      continue;
    }
    aggMap.set(card.name, leagueMap);
  }

  // ── Build response ──────────────────────────────────────────────────
  // Only include leagues that actually have community data
  const leaguesWithData = new Set<string>();
  for (const leagueMap of aggMap.values()) {
    for (const leagueId of leagueMap.keys()) {
      leaguesWithData.add(leagueId);
    }
  }

  const responseLeagues = leagues
    .filter(
      (l) =>
        leaguesWithData.has(l.id) ||
        (leagueUploadStats.get(l.id)?.upload_count ?? 0) > 0,
    )
    .map((l) => {
      const stats = getLeagueUploadStats(l.id);
      return {
        id: l.id,
        name: l.name,
        upload_count: stats.upload_count,
        observed_total: stats.observed_total,
        card_observed_total: stats.card_observed_total,
        contributors: stats.contributors.size,
        verified_observed_total: stats.verified_observed_total,
        manual_observed_total: stats.manual_observed_total,
        verified_card_observed_total: stats.verified_card_observed_total,
        manual_card_observed_total: stats.manual_card_observed_total,
        verified_contributors: stats.verified_contributors.size,
        manual_contributors: stats.manual_contributors.size,
        excluded_suspicious_upload_count:
          stats.excluded_suspicious_upload_count,
        excluded_suspicious_observed_total:
          stats.excluded_suspicious_observed_total,
        unresolved_card_row_count: stats.unresolved_card_row_count,
        unresolved_card_observed_total: stats.unresolved_card_observed_total,
      };
    });

  const responseCards: Array<{
    name: string;
    leagues: Record<string, LeagueCardStats>;
  }> = [];

  type CommunityEstimate = {
    weight: number | null;
    chance: number | null;
    verified_weight: number | null;
    manual_weight: number | null;
    verified_chance: number | null;
    manual_chance: number | null;
  };

  const communityEstimates = new Map<string, Map<string, CommunityEstimate>>();
  const anchorLeagueMap = aggMap.get(COMMUNITY_WEIGHT_ANCHOR_CARD);

  for (const league of responseLeagues) {
    const leagueId = league.id;
    const anchorAgg = anchorLeagueMap?.get(leagueId);
    const scale = communityWeightScale(anchorAgg?.total_count ?? 0);
    const verifiedScale = communityWeightScale(anchorAgg?.verified_count ?? 0);
    const manualScale = communityWeightScale(anchorAgg?.manual_count ?? 0);
    const leagueEstimates = new Map<string, CommunityEstimate>();
    let weightTotal = 0;
    let verifiedWeightTotal = 0;
    let manualWeightTotal = 0;

    for (const [cardName, leagueMap] of aggMap) {
      const agg = leagueMap.get(leagueId);
      if (!agg) continue;

      const weight = estimateCommunityWeight(agg.total_count, scale);
      const verifiedWeight = estimateCommunityWeight(
        agg.verified_count,
        verifiedScale,
      );
      const manualWeight = estimateCommunityWeight(
        agg.manual_count,
        manualScale,
      );

      if (weight !== null) {
        weightTotal += weight;
      }

      if (verifiedWeight !== null) {
        verifiedWeightTotal += verifiedWeight;
      }
      if (manualWeight !== null) {
        manualWeightTotal += manualWeight;
      }

      leagueEstimates.set(cardName, {
        weight,
        chance: null,
        verified_weight: verifiedWeight,
        manual_weight: manualWeight,
        verified_chance: null,
        manual_chance: null,
      });
    }

    for (const estimate of leagueEstimates.values()) {
      estimate.chance =
        estimate.weight !== null && weightTotal > 0
          ? roundRatio(estimate.weight / weightTotal)
          : null;
      estimate.verified_chance =
        estimate.verified_weight !== null && verifiedWeightTotal > 0
          ? roundRatio(estimate.verified_weight / verifiedWeightTotal)
          : null;
      estimate.manual_chance =
        estimate.manual_weight !== null && manualWeightTotal > 0
          ? roundRatio(estimate.manual_weight / manualWeightTotal)
          : null;
    }

    communityEstimates.set(leagueId, leagueEstimates);
  }

  // Sort cards alphabetically for stable output
  const sortedCardNames = [...aggMap.keys()].sort((a, b) => a.localeCompare(b));

  for (const cardName of sortedCardNames) {
    const leagueMap = aggMap.get(cardName)!;
    const leaguesObj: Record<string, LeagueCardStats> = {};

    for (const [leagueId, agg] of leagueMap) {
      const stats = getLeagueUploadStats(leagueId);
      const totalDropsInLeague = stats.card_observed_total;
      const verifiedDropsInLeague = stats.verified_card_observed_total;
      const manualDropsInLeague = stats.manual_card_observed_total;
      const ratio = ratioFromCounts(agg.total_count, totalDropsInLeague);
      const verifiedRatio = ratioFromCounts(
        agg.verified_count,
        verifiedDropsInLeague,
      );
      const manualRatio = ratioFromCounts(
        agg.manual_count,
        manualDropsInLeague,
      );
      const communityEstimate =
        communityEstimates.get(leagueId)?.get(cardName) ?? null;
      const communityChance = communityEstimate?.chance ?? null;
      const verifiedCommunityChance =
        communityEstimate?.verified_chance ?? null;
      const manualCommunityChance = communityEstimate?.manual_chance ?? null;

      leaguesObj[leagueId] = {
        count: agg.total_count,
        ratio,
        contributors: agg.contributors.size,
        verified_count: agg.verified_count,
        manual_count: agg.manual_count,
        verified_ratio: verifiedRatio,
        manual_ratio: manualRatio,
        verified_contributors: agg.verified_contributors.size,
        manual_contributors: agg.manual_contributors.size,
        community_estimated_weight: communityEstimate?.weight ?? null,
        community_estimated_chance: communityChance,
        seen_vs_community_estimate:
          communityChance !== null && communityChance > 0
            ? roundRatio(ratio / communityChance)
            : null,
        verified_community_estimated_weight:
          communityEstimate?.verified_weight ?? null,
        verified_community_estimated_chance: verifiedCommunityChance,
        manual_community_estimated_weight:
          communityEstimate?.manual_weight ?? null,
        manual_community_estimated_chance: manualCommunityChance,
        verified_seen_vs_community_estimate:
          verifiedCommunityChance !== null &&
          verifiedCommunityChance > 0 &&
          agg.verified_count > 0
            ? roundRatio(verifiedRatio / verifiedCommunityChance)
            : null,
        manual_seen_vs_community_estimate:
          manualCommunityChance !== null &&
          manualCommunityChance > 0 &&
          agg.manual_count > 0
            ? roundRatio(manualRatio / manualCommunityChance)
            : null,
      };
    }

    responseCards.push({ name: cardName, leagues: leaguesObj });
  }

  console.log(
    `[get-community-drop-rates] game=${game} | leagues=${responseLeagues.length} | cards=${responseCards.length} | uploads=${uploads.length}`,
  );

  return responseJson({
    status: 200,
    body: {
      game,
      leagues: responseLeagues,
      cards: responseCards,
    },
    headers: {
      ...CORS_HEADERS,
      "Cache-Control": "public, max-age=300",
    },
  });
});
