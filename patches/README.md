# Security dependency compatibility

The overrides in `pnpm-workspace.yaml` upgrade modern `glob`, `minimatch`, and
`tar` dependencies to versions containing the security fixes unavailable in their
previous major versions. Older `glob` and `minimatch` callers retain their original
APIs. The repository's pinned Node.js 24 supports the new packages.

Upstream references: [tar 8 migration](https://github.com/isaacs/node-tar#readme)
and [glob 14 changes](https://github.com/isaacs/node-glob/blob/main/changelog.md#14).

`node-gyp@12.4.0.patch` adapts its downloaded-header pipeline to tar 8's `input`
option. The checksum transform remains in the pipeline, and extraction errors
still reject the installation and trigger rollback. Local tarball extraction
already uses the supported file API. Electron Builder also uses supported
file-based creation and extraction APIs.

Run `pnpm test:dependency-security` after changing these overrides or updating
`node-gyp`. It checks actual header downloads against a loopback server, checksum
failure and extraction failure rollback, local tarballs, Electron Builder archive
handling and file filters, and Electron Packager's ASAR glob handling. It does not
launch Electron or contact external services. CI runs it after installation.

Remove the patch once the resolved node-gyp version supports tar 8 directly. Keep
the tar override until all consumers request a patched version themselves.
