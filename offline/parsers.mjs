import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

// Only the browser-safe Clang/LLVM subset of CE's server parsers is needed.
export async function parsers() {
    const result = await build({
        entryPoints: [fileURLToPath(new URL('site/parsers.js', import.meta.url))],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        globalName: 'ceParsers',
        plugins: [
            {
                name: 'offline-parser-dependencies',
                setup(b) {
                    b.onResolve({filter: /\/(logger|sentry|assert)\.js$/}, ({path}) =>
                        path.endsWith('/assert.js')
                            ? {path: fileURLToPath(new URL('../shared/assert.ts', import.meta.url))}
                            : {path, namespace: 'local-logging'},
                    );
                    b.onLoad({filter: /.*/, namespace: 'local-logging'}, () => ({
                        contents: 'export const logger = {debug() {}}; export const SentryCapture = console.warn;',
                    }));
                },
            },
        ],
    });
    return result.outputFiles[0].text;
}
