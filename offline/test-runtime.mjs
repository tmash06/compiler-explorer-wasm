import {parsers} from './parsers.mjs';
import {runInThisContext} from 'node:vm';
runInThisContext(await parsers());
import {readFileSync} from 'node:fs';
globalThis.packed = Object.fromEntries(
    Object.entries({
        clang: 'Compiler.wasm',
        data: 'Compiler.data',
        headers: 'headers',
    }).map(([key, name]) => [key, readFileSync('site/' + name + '.gz', 'base64')]),
);
export const {compile} = await import('./site/worker.js');
