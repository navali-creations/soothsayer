import { promises as fs } from "node:fs";
import { join } from "node:path";

import { app } from "electron";

export async function prepareExportDirectory(
  configuredPath: string | null,
): Promise<string> {
  const directory =
    configuredPath || join(app.getPath("desktop"), "soothsayer-exports");
  await fs.mkdir(directory, { recursive: true });
  return directory;
}
