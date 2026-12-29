# Compiler Explorer WASM

Compare the ARM64 and x86-64 assembly generated from the same C++ code, side by side. This experimental fork of [Compiler Explorer](https://github.com/compiler-explorer/compiler-explorer) runs Clang and LLVM-MCA in your browser using WebAssembly.

**[Open in your browser](https://tmash06.github.io/compiler-explorer-wasm/)** · **[Download Compiler-Explorer-Local.html](https://github.com/tmash06/compiler-explorer-wasm/releases/latest/download/Compiler-Explorer-Local.html)** · [Latest release](https://github.com/tmash06/compiler-explorer-wasm/releases/latest)

Open the downloaded file directly in Chrome. The single HTML file includes the compiler, headers, and analysis tools. Once downloaded, it works offline without a local server or a compiler installation.

## Try it

1. Edit the sample C++ on the left. Both assembly panes update as you type. Matching colors connect source lines to instructions.
2. To compare optimization levels, set both panes to the same target and change `-O2` to `-O0` in one pane. Keep the other flags the same.
3. Open **Add new... → LLVM IR** to inspect the intermediate representation.

## Use the Compiler Explorer controls

- **Add tool... → llvm-mca (23.1.6)** opens the standard Tool pane. Click **Arguments** and try `-iterations=10 -timeline`. The tool reads the whole assembly before display filters. It estimates throughput without executing code or following branches. The CPU comes from `-mcpu` on ARM64 or `-march` on x86-64, falling back to `generic`. Use a tool argument such as `-mcpu=skylake` to override the analysis CPU.
- **Add new... → Control Flow Graph** and **Opt Pipeline** use the upstream graph and pass comparison panes. Large pass dumps may exceed the offline limit.
- **Overrides** sets the CPU and language standard. The dropdown beside the compiler options offers common flags and **Detailed Compiler Flags**. Suggestions are bundled, not collected from users.
- Right-click an instruction and choose **View assembly documentation**, or use Ctrl/Cmd+F8. Click the compilation time for a breakdown.

The offline llvm-mca accepts a subset of command-line options, including `-bottleneck-analysis`, `-all-views`, and `-json`. Analysis is limited to 30 seconds, 10,000 iterations and 3 million input lines times iterations.

## Differences from upstream Compiler Explorer

| Area | Compiler Explorer WASM |
| --- | --- |
| Languages and compilers | C++ with Clang 23.1.0. Both panes start with `-O2 -std=c++20`. Edit the compiler options field to change the language standard, optimization level, or CPU. Only a subset of Clang options is available. |
| Targets | ARM64 (AArch64) and x86-64, both targeting Linux with musl and libc++. Choosing an Apple CPU changes code generation while keeping the Linux ABI. |
| Files and libraries | One C++ source file with bundled headers. Remote headers are never downloaded. Multi-file projects, CMake builds, and external library selection are unavailable. |
| Output | Inspect assembly, LLVM IR, the AST, preprocessor output, optimization remarks, and stack usage. The offline build does not link or run programs. |
| Limits | Compilation times out after 90 seconds. Assembly, LLVM IR, and AST output are each limited to 15,000 lines. |

## Share a session

Open **Share URL** and choose **Copy fragment**. Send the text beginning with `#ce-local=` to someone using the same release. They can paste it into the lower field of **Share URL** and choose **Restore in a new tab**.

The fragment contains the source, compiler settings, and layout. The full URL also includes your local file path. **The fragment is compressed but unencrypted. Do not share secrets.**

## Development

See the [developer guide](offline/README.md) for build instructions, tests, and release packaging.

## License

This fork and the upstream Compiler Explorer code are distributed under the [BSD 2-Clause License](LICENSE). Third-party software, fonts, and bundled data retain their respective licenses. Each [release](https://github.com/tmash06/compiler-explorer-wasm/releases/latest) includes third-party notices, a component list, a CycloneDX SBOM, and SHA-256 checksums.
