import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import { render } from "ink";

import { ManualUpload } from "./ManualUpload/ManualUpload";
import {
  createOperatorClient,
  ManualUploadService,
} from "./ManualUpload.service";

try {
  const { values } = parseArgs({
    options: {
      file: { type: "string" },
      "dry-run": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(
      "pnpm manual-upload [--file <counts.json>] [--dry-run]\nInteractive current-league import. Configure operator credentials in .env.local.",
    );
  } else {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw new Error(
        "Run this interactive wizard in a terminal. Use --help for usage.",
      );
    for (const path of [".env.local", ".env"])
      if (existsSync(path)) process.loadEnvFile(path);
    const { client, target } = createOperatorClient();
    const app = render(
      <ManualUpload
        service={new ManualUploadService(client)}
        target={target}
        initialFile={values.file}
        dryRun={values["dry-run"]}
      />,
      { exitOnCtrlC: false },
    );
    await app.waitUntilExit();
  }
} catch (failure) {
  console.error(
    failure instanceof Error
      ? failure.message
      : "Could not start the manual-upload wizard.",
  );
  process.exitCode = 1;
}
