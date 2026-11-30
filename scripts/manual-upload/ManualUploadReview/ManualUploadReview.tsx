import { ConfirmInput } from "@inkjs/ui";
import { Box, Text } from "ink";

import type { Review } from "../ManualUpload.service";

interface Props {
  review: Review;
  dryRun: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}
export function ManualUploadReview({
  review,
  dryRun,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Box flexDirection="column">
      <Text bold>{review.league.name} · Manual upload · Unverified</Text>
      <Text>
        Contributor: {review.label} · key: {review.key}
      </Text>
      <Text>
        Existing identity:{" "}
        {review.existingLabel ?? "NEW — check this is the intended contributor"}
      </Text>
      {review.existingLabel && review.existingLabel !== review.label && (
        <Text color="yellow">
          This label differs from the existing contributor label.
        </Text>
      )}
      <Text>
        {review.dataset.cards.length} card types · input:{" "}
        {review.dataset.total.toLocaleString()}
      </Text>
      <Text>
        Existing: {review.existingTotal.toLocaleString()} → merged:{" "}
        {review.mergedTotal.toLocaleString()} (+
        {(review.mergedTotal - review.existingTotal).toLocaleString()})
      </Text>
      <Text>
        Counts only increase; omitted cards stay. Separate batches must be
        combined first.
      </Text>
      {review.note && <Text>Note: {review.note}</Text>}
      {review.warnings.length > 0 && (
        <Text color="yellow">
          Statistical flags: {review.warnings.join(", ")} — these observations
          may be excluded by suspicion filters.
        </Text>
      )}
      <Text>
        {dryRun ? "Finish preview?" : "Upload this cumulative snapshot?"} (y/N)
      </Text>
      <ConfirmInput
        defaultChoice="cancel"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    </Box>
  );
}
