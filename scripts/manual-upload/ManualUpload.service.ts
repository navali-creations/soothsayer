import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  parseExistingCounts,
  parseExistingUpload,
  parseLeagues,
} from "./ManualUpload.mapper";
import {
  boundedText,
  contributorIdentity,
  contributorKey,
  type Dataset,
  isCurrentLeague,
  type League,
  mergePreview,
} from "./ManualUpload.utils";

export interface Review {
  dataset: Dataset;
  league: League;
  label: string;
  key: string;
  note: string;
  existingLabel: string | null;
  existingTotal: number;
  mergedTotal: number;
  warnings: string[];
}
export interface Acknowledgement {
  upload_id: string;
  total_cards: number;
  unique_cards: number;
  suspicion_reasons: string[];
}

export function createOperatorClient(env: NodeJS.ProcessEnv = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error(
      "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.",
    );
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error("Invalid operator Supabase URL.");
  }
  if (
    target.username ||
    target.password ||
    target.search ||
    target.hash ||
    target.pathname !== "/" ||
    (target.protocol !== "https:" &&
      !(
        target.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
      ))
  ) {
    throw new Error(
      "Use an HTTPS Supabase project URL or a local development URL.",
    );
  }
  return {
    target: target.host,
    client: createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }),
      },
    }),
  };
}

export class ManualUploadService {
  constructor(private client: SupabaseClient) {}

  async leagues() {
    const { data, error } = await this.client
      .from("poe_leagues")
      .select("id,game,name,is_active,start_at,end_at")
      .eq("game", "poe1")
      .eq("is_active", true)
      .order("name");
    if (error)
      throw new Error(
        "Could not load current leagues. Check the operator configuration.",
      );
    return parseLeagues(data).filter((league) => isCurrentLeague(league));
  }

  async review(
    dataset: Dataset,
    league: League,
    labelInput: string,
    keyInput: string,
    noteInput: string,
  ): Promise<Review> {
    const key = contributorKey(keyInput);
    const label = boundedText(labelInput, "Contributor label", 200);
    const note = boundedText(noteInput, "Source note", 2000, true);
    const { data: existingData, error } = await this.client
      .from("community_uploads")
      .select("id,contributor_label,total_cards_uploaded,suspicion_reasons")
      .eq("league_id", league.id)
      .eq("device_id", contributorIdentity(key))
      .eq("upload_source", "manual")
      .maybeSingle();
    if (error)
      throw new Error(
        "Could not read the existing contribution. Check that the manual-upload migration is installed.",
      );
    const existing = parseExistingUpload(existingData);
    let previous = new Map<string, number>();
    if (existing) {
      const { data, error: countsError } = await this.client
        .from("community_card_data")
        .select("count,cards(name)")
        .eq("upload_id", existing.id)
        .range(0, 999);
      if (countsError) throw new Error("Could not load existing card counts.");
      previous = parseExistingCounts(data);
      if (
        [...previous.values()].reduce((sum, count) => sum + count, 0) !==
        existing.total_cards_uploaded
      ) {
        throw new Error(
          "Existing contribution totals are inconsistent; review it before importing.",
        );
      }
    }
    const merged = mergePreview(dataset, previous);
    return {
      dataset,
      league,
      label,
      key,
      note,
      existingLabel: existing?.contributor_label ?? null,
      existingTotal: existing?.total_cards_uploaded ?? 0,
      mergedTotal: merged.total,
      warnings: [
        ...new Set([
          ...(existing?.suspicion_reasons ?? []),
          ...merged.warnings,
        ]),
      ],
    };
  }

  async upload(review: Review): Promise<Acknowledgement> {
    const { data, error } = await this.client.rpc(
      "import_manual_community_upload",
      {
        p_league_id: review.league.id,
        p_contributor_key: review.key,
        p_contributor_label: review.label,
        p_source_note: review.note || null,
        p_cards: review.dataset.cards,
      },
    );
    if (error?.message === "manual_upload_requires_current_league")
      throw new Error(
        "The selected league is no longer eligible. Go back and refresh the league list.",
      );
    if (
      error ||
      !data ||
      typeof data.upload_id !== "string" ||
      !Number.isSafeInteger(data.total_cards) ||
      data.total_cards < review.mergedTotal ||
      !Number.isInteger(data.unique_cards) ||
      data.unique_cards < 1 ||
      data.upload_source !== "manual" ||
      data.is_verified !== false ||
      !Array.isArray(data.suspicion_reasons) ||
      !data.suspicion_reasons.every(
        (reason: unknown) => typeof reason === "string",
      )
    ) {
      throw new Error(
        "Upload was not acknowledged. Its commit status may be unknown. Retry with the same contributor key and cumulative counts.",
      );
    }
    return data as Acknowledgement;
  }
}
