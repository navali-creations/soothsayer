import assert from "node:assert/strict";
import test from "node:test";

import { createClient } from "@supabase/supabase-js";

import {
  createOperatorClient,
  ManualUploadService,
} from "./ManualUpload.service";
import { parseDataset } from "./ManualUpload.utils";

const league = {
  id: "f1000000-0000-4000-8000-000000000001",
  game: "poe1",
  name: "Current",
  is_active: true,
  start_at: null,
  end_at: null,
};
function serviceWithFetch(
  handler: (url: string, init?: RequestInit) => unknown,
) {
  return new ManualUploadService(
    createClient("https://test.supabase.co", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) =>
          new Response(JSON.stringify(handler(String(input), init)), {
            headers: { "Content-Type": "application/json" },
          }),
      },
    }),
  );
}
test("operator configuration rejects credentials embedded in URL and insecure remote targets", () => {
  assert.throws(() => createOperatorClient({}), /Set SUPABASE_URL/);
  for (const url of [
    "http://remote.example",
    "https://secret@example.com",
    "https://example.com?key=secret",
    "not-url",
  ]) {
    assert.throws(() =>
      createOperatorClient({
        SUPABASE_URL: url,
        SUPABASE_SERVICE_ROLE_KEY: "key",
      }),
    );
  }
  assert.equal(
    createOperatorClient({
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_SERVICE_ROLE_KEY: "key",
    }).target,
    "127.0.0.1:54321",
  );
});
test("league loading and preview make no writes, and preserve existing contributor counts", async () => {
  const calls: string[] = [];
  const service = serviceWithFetch((url, init) => {
    calls.push(url);
    assert.equal(init?.method ?? "GET", "GET");
    if (url.includes("poe_leagues"))
      return [league, { ...league, name: "Standard" }];
    if (url.includes("community_uploads"))
      return {
        id: "f2000000-0000-4000-8000-000000000001",
        contributor_label: "Old label",
        total_cards_uploaded: 125,
        suspicion_reasons: [],
      };
    return [
      { count: 100, cards: { name: "Rain of Chaos" } },
      { count: 25, cards: { name: "The Doctor" } },
    ];
  });
  assert.equal((await service.leagues()).length, 1);
  const review = await service.review(
    parseDataset({ "Rain of Chaos": 90, "The Doctor": 30 }),
    league,
    "New label",
    "same-person",
    "note",
  );
  assert.equal(review.existingLabel, "Old label");
  assert.equal(review.mergedTotal, 130);
  assert.equal(calls.length, 3);
});
test("upload validates ownership acknowledgement and supports safe retry after unknown outcomes", async () => {
  let response: unknown = {
    upload_id: "upload-1",
    total_cards: 14,
    unique_cards: 1,
    upload_source: "manual",
    is_verified: false,
    suspicion_reasons: [],
  };
  const requests: string[] = [];
  const service = serviceWithFetch((_url, init) => {
    requests.push(String(init?.body));
    return response;
  });
  const review = {
    dataset: parseDataset({ "The Doctor": 14 }),
    league,
    label: "Contributor",
    key: "contributor",
    note: "",
    existingLabel: null,
    existingTotal: 0,
    mergedTotal: 14,
    warnings: [],
  };
  assert.equal((await service.upload(review)).total_cards, 14);
  response = {
    upload_id: "wrong",
    total_cards: 14,
    unique_cards: 1,
    upload_source: "app",
    is_verified: true,
    suspicion_reasons: [],
  };
  await assert.rejects(service.upload(review), /commit status may be unknown/);
  assert.equal(requests[0], requests[1]);
  assert.equal(JSON.parse(requests[0]).p_contributor_key, "contributor");
});

test("rejects malformed league responses with an actionable error", async () => {
  for (const response of [
    null,
    {},
    [{ ...league, name: null }],
    [{ ...league, id: "bad-id" }],
    [{ ...league, start_at: "not-a-date" }],
    [{ ...league, is_active: "true" }],
    [{ ...league, name: "Current\u001b[31m" }],
  ]) {
    await assert.rejects(
      serviceWithFetch(() => response).leagues(),
      /Invalid league response/,
    );
  }
});

test("rejects malformed persisted metadata and card counts before preparing a review", async () => {
  const metadata = {
    id: "f2000000-0000-4000-8000-000000000001",
    contributor_label: "Contributor",
    total_cards_uploaded: 14,
    suspicion_reasons: [],
  };
  const counts = [{ count: 14, cards: { name: "The Doctor" } }];
  for (const [row, cardRows, expected] of [
    [
      { ...metadata, contributor_label: "Bad\u001b[31m" },
      counts,
      /Invalid existing contribution metadata/,
    ],
    [
      { ...metadata, total_cards_uploaded: "14" },
      counts,
      /Invalid existing contribution metadata/,
    ],
    [
      { ...metadata, suspicion_reasons: "flag" },
      counts,
      /Invalid existing contribution metadata/,
    ],
    [
      { ...metadata, suspicion_reasons: [null] },
      counts,
      /Invalid existing contribution metadata/,
    ],
    [metadata, null, /Invalid existing card counts/],
    [
      metadata,
      [{ count: -14, cards: { name: "The Doctor" } }],
      /Invalid existing card counts/,
    ],
    [metadata, [...counts, ...counts], /Invalid existing card counts/],
    [metadata, [{ count: 14, cards: [] }], /Invalid existing card counts/],
    [
      metadata,
      [{ count: 13, cards: { name: "The Doctor" } }],
      /totals are inconsistent/,
    ],
  ] as const) {
    const service = serviceWithFetch((url) =>
      url.includes("community_uploads") ? row : cardRows,
    );
    await assert.rejects(
      service.review(
        parseDataset({ "The Doctor": 14 }),
        league,
        "Label",
        "key",
        "",
      ),
      expected,
    );
  }
  const noPrevious = serviceWithFetch(() => null);
  assert.equal(
    (
      await noPrevious.review(
        parseDataset({ "The Doctor": 14 }),
        league,
        "Label",
        "key",
        "",
      )
    ).existingTotal,
    0,
  );
});
