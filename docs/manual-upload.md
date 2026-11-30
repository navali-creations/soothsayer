# Manual uploads

Requires the manual-upload Supabase migration and updated export function.

Uses the operator configuration in `.env.local`.

Preview a file:

```powershell
pnpm manual-upload --file "C:/path/counts.json" --dry-run
```

The wizard asks for the current PoE1 league, contributor label, stable key, and
optional note. Remove `--dry-run` when ready to import.

- **Input:** JSON card names and cumulative counts, e.g. `{"The Doctor": 25}`.
- **Contributor:** reuse the same key for the same person across leagues. Labels
  and notes stay private; each league has its own counts.
- **Updates:** the highest count per card is kept; omitted cards stay recorded.
  Combine independent batches into a cumulative file first. Retry failed requests
  with the same key and file, since the earlier request may already have committed.
- **Publishing:** run **Publish drop-rate data** in wraeclast-cards with
  `backfill_historical=false`. Counts appear in **All** and **Manual upload**,
  without being marked **Verified**.

If pnpm hits the Windows Vite directory lock, add
`--config.verifyDepsBeforeRun=false` immediately after `pnpm`.
