# Compiler Explorer WASM developer guide

[Download and use the offline edition](../README.md) · [Upstream build instructions](https://github.com/compiler-explorer/compiler-explorer/blob/2a2ffce068b2a7bf47b29356b6a7f03993b7e801/README.md)

## Build the single HTML file

Use Node.js 24 and npm 11. Run all commands from the repository root. The first installation requires network access. The offline build does not need Cypress or server installation scripts.

```sh
npm ci --ignore-scripts
npm run build:offline
```

Open `out/Compiler-Explorer-Local.html` directly in Chrome. The build uses the compressed Clang and LLVM-MCA binaries in [site/](site/). You only need an LLVM toolchain if you want to rebuild those binaries.

## How the offline build works

- [static/main.ts](../static/main.ts) and [static/sharing.ts](../static/sharing.ts) set up the two compiler panes, layout persistence, and URL fragments.
- [fetch-json.ts](../static/services/fetch-json.ts) and [compiler-service.ts](../static/compiler-service.ts) route requests to the local configuration and Clang worker. [compiler.ts](../static/panes/compiler.ts) connects the analysis controls to compilation results.
- [monaco-workers.ts](../static/monaco-workers.ts) loads the embedded editor worker. The offline webpack configuration sets a fixed public path.
- [render.mjs](render.mjs) reads the webpack manifest and renders the [Pug templates](../views/) with inline scripts, styles, fonts, and workers.
- [site/](site/) contains the offline UI, compiler, headers, and examples. See [NOTICE.txt](NOTICE.txt) for sources.

When merging upstream changes, review the compiler API, pane types, and [template options](options.json). The original base is [2a2ffce](https://github.com/compiler-explorer/compiler-explorer/commit/2a2ffce068b2a7bf47b29356b6a7f03993b7e801).

[parsers.mjs](parsers.mjs) bundles the upstream CFG and pass dump parsers with browser logging and assertions. [local.js](site/local.js) supplies the Tools catalog and instruction documentation locally. It runs LLVM-MCA in a disposable worker and returns standard tool results to the existing Tool and Diff panes.

## Run tests

```sh
npm run ts-check:frontend
npm run test:offline
npm test -- static/tests/monaco-workers-tests.ts static/tests/fetch-json-tests.ts static/tests/sharing-tests.ts static/tests/compiler-service-tests.ts
```

For optional browser tests, install Chrome and build the HTML file first. Playwright is only needed for these tests.

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright-core@1.56.1
node offline/ui.cjs
```

## Rebuild LLVM-MCA

Activate Emscripten 7.0.5 and put CMake and Ninja on your PATH. Set `LLVM_SRC` to the absolute path of the `llvm` directory in llvm-project 23.1.6 and `LLVM_TABLEGEN` to the absolute path of the matching native `llvm-tblgen` executable.

```sh
mkdir -p out/mca
(cd out/mca && bash ../../offline/build-mca.sh)
cp out/mca/build/bin/llvm-mca.js offline/site/
gzip -n -c out/mca/build/bin/llvm-mca.wasm > offline/site/llvm-mca.wasm.gz
npm run build:offline
```

## Package a release

Run `npm run build:offline`, `npm run test:offline`, and `npm run package:release` in order. The package is written to `out/release/`.

| File | Contents |
| --- | --- |
| `Compiler-Explorer-Local.html` | Standalone application |
| `LICENSE` and `THIRD-PARTY-NOTICES.txt` | Project license and third-party notices |
| `components.csv` and `compiler-explorer.cdx.json` | Components detected in webpack source maps and major dependencies bundled separately |
| `SHA256SUMS` | SHA-256 digests of the other five files |

The component inventory may omit dependencies linked statically into WebAssembly and tools used only during the build.

To test packaging on GitHub, select **Actions → Single HTML release → Run workflow**. Download the `release` artifact from the completed run. Manual runs leave tags and releases untouched.

To distribute a build, publish a GitHub release for the desired tag. The [release workflow](../.github/workflows/release.yml) builds the tagged source, runs the offline tests, verifies the checksums, and uploads the files. Saving a draft or pushing a tag alone does not trigger publication. Rerunning the release job replaces assets with matching names.

## GitHub Pages

After a successful release run, [Publish latest release to Pages](../.github/workflows/pages.yml) downloads the HTML from GitHub's latest stable release, checks its SHA-256 against the asset digest, and deploys it as `index.html`. Older releases and prereleases cannot replace the site unless they become Latest. The site uses the published file without rebuilding it.

To refresh the site manually, run **Actions → Publish latest release to Pages → Run workflow** on `main`. Set **Settings → Pages → Source** to **GitHub Actions** and allow deployments from `main` in the `github-pages` environment.
