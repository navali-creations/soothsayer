import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { FuseV1Options, FuseVersion } from "@electron/fuses";
import { MakerBase, type MakerOptions } from "@electron-forge/maker-base";
import { MakerDeb } from "@electron-forge/maker-deb";
import { MakerDMG } from "@electron-forge/maker-dmg";
import { MakerRpm } from "@electron-forge/maker-rpm";
import { MakerSquirrel } from "@electron-forge/maker-squirrel";
import { MakerZIP } from "@electron-forge/maker-zip";
import { AutoUnpackNativesPlugin } from "@electron-forge/plugin-auto-unpack-natives";
import { FusesPlugin } from "@electron-forge/plugin-fuses";
import { VitePlugin } from "@electron-forge/plugin-vite";
import type { ForgeConfig } from "@electron-forge/shared-types";
import { buildForge, type Configuration } from "app-builder-lib";

const linuxIconDir = path.resolve(
  __dirname,
  "renderer/assets/logo/linux/icons",
);
const helperManifest = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, "helpers/poe-process-helper/helper-manifest.json"),
    "utf8",
  ),
) as { resourceDirectory: string };
const poeProcessHelperResource = `./helpers/bin/${helperManifest.resourceDirectory}`;
const supportsPoeProcessHelper = ["win32", "linux", "darwin"].includes(
  process.platform,
);
const signMacRelease =
  process.platform === "darwin" && process.env.SOOTHSAYER_MAC_SIGN === "true";

function requiredMacSigningVariable(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing macOS signing configuration: ${name}`);
  return value;
}

function buildPoeProcessHelper(): void {
  const scriptPath = path.resolve(
    __dirname,
    "scripts",
    "build-poe-process-helper.mjs",
  );
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: __dirname,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    throw new Error("Failed to build PoE process helper");
  }
}

class MakerAppImage extends MakerBase<Configuration> {
  name = "appimage";
  defaultPlatforms = ["linux"] as const;

  isSupportedOnCurrentPlatform() {
    return true;
  }

  async make({ dir, makeDir, targetArch }: MakerOptions) {
    const { directories, ...config } = this.config;

    return buildForge(
      { dir },
      {
        // Forge uploads release artifacts after every maker finishes. Prevent
        // electron-builder from auto-publishing AppImage artifacts on CI.
        publish: "never",
        config: {
          ...config,
          directories: {
            ...directories,
            output: makeDir,
          },
        },
        linux: [`appimage:${targetArch}`],
      },
    );
  }
}

const makers: NonNullable<ForgeConfig["makers"]> = [];

if (process.platform === "win32") {
  makers.push(
    new MakerSquirrel({
      name: "soothsayer",
      setupIcon: path.resolve(
        __dirname,
        "renderer/assets/logo/windows/icon.ico",
      ),
      iconUrl:
        "https://raw.githubusercontent.com/navali-creations/soothsayer/master/renderer/assets/logo/windows/icon.ico",
    }),
  );
}

if (process.platform === "linux") {
  makers.push(
    new MakerAppImage({
      linux: {
        category: "Game",
        icon: linuxIconDir,
      },
    }),
    new MakerRpm({}),
    new MakerDeb({}),
  );
}

if (process.platform === "darwin") {
  makers.push(
    new MakerDMG({ name: "Soothsayer-arm64", format: "ULFO" }),
    new MakerZIP({}, ["darwin"]),
  );
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    prune: true,
    executableName: "soothsayer",
    icon: path.resolve(
      __dirname,
      process.platform === "darwin"
        ? "renderer/assets/logo/macos/icon.icns"
        : "renderer/assets/logo/windows/icon",
    ),
    appBundleId: "com.navali.soothsayer",
    appCategoryType: "public.app-category.games",
    protocols: [{ name: "Soothsayer", schemes: ["soothsayer"] }],
    ...(signMacRelease
      ? {
          osxSign: {
            identity: requiredMacSigningVariable("MAC_SIGN_IDENTITY"),
            hardenedRuntime: true,
          },
          osxNotarize: {
            appleApiKey: requiredMacSigningVariable("APPLE_API_KEY_PATH"),
            appleApiKeyId: requiredMacSigningVariable("APPLE_API_KEY_ID"),
            appleApiIssuer: requiredMacSigningVariable("APPLE_API_ISSUER"),
          },
        }
      : process.platform === "darwin"
        ? {
            osxSign: {
              identity: "-",
              identityValidation: false,
              preAutoEntitlements: false,
            },
          }
        : {}),
    extraResource: [
      "./renderer/assets/logo",
      "./.forge-staging/poe1",
      "./CHANGELOG.md",
      ...(supportsPoeProcessHelper ? [poeProcessHelperResource] : []),
    ],
    ignore: (file: string) => {
      if (!file) return false;
      // Command shims are not runtime files and can point at dev-only binaries
      // that are absent after CI installs with skipped lifecycle scripts.
      if (
        file === "/node_modules/.bin" ||
        file.startsWith("/node_modules/.bin/")
      ) {
        return true;
      }

      const keep =
        file.startsWith("/.vite") || file.startsWith("/node_modules");
      return !keep;
    },
  },
  rebuildConfig: {
    // better-sqlite3 v13 ships an N-API prebuild that works across Node and
    // Electron. Rebuilding it would unnecessarily require a native toolchain.
    ignoreModules: ["better-sqlite3"],
  },
  hooks: {
    prePackage: async (_forgeConfig, platform, arch) => {
      if (
        platform === "darwin" &&
        (arch !== "arm64" ||
          process.platform !== "darwin" ||
          process.arch !== "arm64")
      ) {
        throw new Error(
          "macOS builds require an Apple Silicon Mac and --arch=arm64",
        );
      }
    },
    packageAfterCopy: async (
      _forgeConfig,
      buildPath,
      _electronVersion,
      platform,
      arch,
    ) => {
      const prebuildsDir = path.join(
        buildPath,
        "node_modules/better-sqlite3/prebuilds",
      );
      const prebuilds = await fs.promises.readdir(prebuildsDir);
      const nativePlatform = platform === "mas" ? "darwin" : platform;
      const platforms =
        nativePlatform === "linux" ? ["linux", "linuxmusl"] : [nativePlatform];
      const architectures = arch === "universal" ? ["x64", "arm64"] : [arch];
      const keep = new Set(
        platforms.flatMap((os) =>
          architectures.map((cpu) => `${os}-${cpu}.node`),
        ),
      );
      for (const cpu of architectures) {
        if (!prebuilds.includes(`${nativePlatform}-${cpu}.node`)) {
          throw new Error(
            `Missing better-sqlite3 prebuild for ${platform}/${cpu}`,
          );
        }
      }

      // Other CPU binaries make RPM's native strip step fail. Prune only the
      // staged package, retaining both libc variants for Linux targets.
      await Promise.all(
        prebuilds
          .filter((file) => file.endsWith(".node") && !keep.has(file))
          .map((file) => fs.promises.unlink(path.join(prebuildsDir, file))),
      );
    },
    generateAssets: async () => {
      // Copies the entire data/ directory from the navali package into the
      // staging area. This includes prohibited-library-weights.csv which is
      // no longer read at runtime (weight/from_boss now come from the JSON
      // files), but it's only ~30 KB so excluding it isn't worth the
      // complexity of a filtered copy.
      const src = path.resolve(
        __dirname,
        "node_modules/@navali/poe1-divination-cards/data",
      );
      const dest = path.resolve(__dirname, ".forge-staging/poe1");
      fs.cpSync(src, dest, { recursive: true, force: true });
      console.log("[forge] Staged poe1 card data ->", dest);
      if (supportsPoeProcessHelper) {
        buildPoeProcessHelper();
      }
    },
  },
  makers,
  plugins: [
    // Add AutoUnpackNativesPlugin to handle native modules like better-sqlite3
    new AutoUnpackNativesPlugin({}),
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: "main/main.ts",
          config: "vite.main.config.mts",
          target: "main",
        },
        {
          entry: "renderer/preload.ts",
          config: "vite.preload.config.mts",
          target: "preload",
        },
      ],
      renderer: [
        {
          name: "main_window",
          config: "vite.renderer.config.mts",
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
  publishers: [
    {
      name: "@electron-forge/publisher-github",
      config: {
        repository: {
          owner: "navali-creations",
          name: "soothsayer",
        },
        prerelease: false,
      },
    },
  ],
};

export default config;
