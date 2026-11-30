import { Select, Spinner, TextInput } from "@inkjs/ui";
import { Box, Text, useApp, useInput } from "ink";
import { useEffect, useRef, useState } from "react";

import type {
  Acknowledgement,
  ManualUploadService,
  Review,
} from "../ManualUpload.service";
import {
  boundedText,
  contributorKey,
  type Dataset,
  defaultContributorKey,
  type League,
  readDataset,
} from "../ManualUpload.utils";
import { ManualUploadReview } from "../ManualUploadReview/ManualUploadReview";

type Step = "file" | "league" | "label" | "key" | "note" | "review";
interface Props {
  service: ManualUploadService;
  target: string;
  initialFile?: string;
  dryRun?: boolean;
}

export function ManualUpload({
  service,
  target,
  initialFile = "",
  dryRun = false,
}: Props) {
  const { exit } = useApp();
  const [step, setStep] = useState<Step>("file");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [leagues, setLeagues] = useState<League[]>([]);
  const [file, setFile] = useState(initialFile);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [league, setLeague] = useState<League | null>(null);
  const [label, setLabel] = useState("");
  const [key, setKey] = useState("");
  const [note, setNote] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [result, setResult] = useState<Acknowledgement | null>(null);
  const [finished, setFinished] = useState("");
  const attempted = useRef(false);

  useEffect(() => {
    if (finished || result) exit();
  }, [exit, finished, result]);
  useInput((_input, input) => {
    if (input.ctrl && _input === "c") {
      handleCancel();
      return;
    }
    if (input.escape && !busy && !result && !finished) {
      setError("");
      if (step === "file") handleCancel();
      else
        setStep(
          (
            {
              league: "file",
              label: "league",
              key: "label",
              note: "key",
              review: "note",
            } as const
          )[step],
        );
    }
  });

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Operation failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function handleFile(value: string) {
    await run(async () => {
      const parsed = await readDataset(value);
      const current = await service.leagues();
      if (!current.length)
        throw new Error(
          "No eligible current PoE1 challenge league is available.",
        );
      setFile(value);
      setDataset(parsed);
      setLeagues(current);
      setStep("league");
    });
  }
  function handleLeague(id: string) {
    const selected = leagues.find((item) => item.id === id);
    if (selected) {
      setLeague(selected);
      setError("");
      setStep("label");
    }
  }
  function handleLabel(value: string) {
    try {
      setLabel(boundedText(value, "Contributor label", 200));
      if (!key) setKey(defaultContributorKey(value));
      setError("");
      setStep("key");
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  function handleKey(value: string) {
    try {
      setKey(contributorKey(value));
      setError("");
      setStep("note");
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  async function handleNote(value: string) {
    if (!dataset || !league) return;
    await run(async () => {
      const prepared = await service.review(dataset, league, label, key, value);
      setNote(prepared.note);
      setReview(prepared);
      setStep("review");
    });
  }
  async function handleConfirm() {
    if (!review) return;
    if (dryRun) {
      setFinished("Preview complete. No upload was requested.");
      return;
    }
    attempted.current = true;
    await run(async () => {
      setResult(await service.upload(review));
    });
  }
  function handleCancel() {
    setFinished(
      attempted.current
        ? "Closed. A previous request may have committed; retry with the same contributor key."
        : "Cancelled. No upload was requested.",
    );
  }

  return (
    <Box flexDirection="column" gap={1}>
      <Text bold>
        Soothsayer · Manual upload{dryRun ? " · Preview only" : ""}
      </Text>
      <Text>Target: {target}</Text>
      <Text dimColor>
        Cumulative snapshots only. Esc goes back; Ctrl+C exits. Confirmation
        submits one transaction.
      </Text>
      {error && <Text color="red">{error}</Text>}
      {finished && <Text>{finished}</Text>}
      {result && (
        <Box flexDirection="column">
          <Text color="green">Acknowledged: {result.upload_id}</Text>
          <Text>
            {result.total_cards.toLocaleString()} observations ·{" "}
            {result.unique_cards} card types
          </Text>
          {result.suspicion_reasons.length > 0 && (
            <Text color="yellow">
              Flagged: {result.suspicion_reasons.join(", ")}
            </Text>
          )}
          <Text>
            Included in All and Manual upload. Run the active-league publishing
            workflow or wait for its schedule.
          </Text>
        </Box>
      )}
      {busy && <Spinner label="Working…" />}
      {!busy && !finished && !result && (
        <Box flexDirection="column">
          {step === "file" && (
            <>
              <Text>JSON file path:</Text>
              <TextInput key="file" defaultValue={file} onSubmit={handleFile} />
            </>
          )}
          {step === "league" && (
            <>
              <Text>Current league:</Text>
              <Select
                options={leagues.map((item) => ({
                  label: `PoE1 — ${item.name}`,
                  value: item.id,
                }))}
                onChange={handleLeague}
              />
            </>
          )}
          {step === "label" && (
            <>
              <Text>Contributor label (private):</Text>
              <TextInput
                key="label"
                defaultValue={label}
                onSubmit={handleLabel}
              />
            </>
          )}
          {step === "key" && (
            <>
              <Text>
                Stable contributor key — reuse it for every submission from this
                person:
              </Text>
              <TextInput key="key" defaultValue={key} onSubmit={handleKey} />
            </>
          )}
          {step === "note" && (
            <>
              <Text>Source reference / note (optional; Enter to skip):</Text>
              <TextInput key="note" defaultValue={note} onSubmit={handleNote} />
            </>
          )}
          {step === "review" && review && (
            <ManualUploadReview
              review={review}
              dryRun={dryRun}
              onConfirm={handleConfirm}
              onCancel={handleCancel}
            />
          )}
        </Box>
      )}
    </Box>
  );
}
