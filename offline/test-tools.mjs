import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from './test-runtime.mjs';
import {runMca} from './site/mca-entry.js';
import {unpack} from './site/unpack.js';
const binary = unpack(readFileSync('site/llvm-mca.wasm.gz', 'base64'));
for (const [compiler, cpu] of [
    ['arm', 'apple-m1'],
    ['x64', 'haswell'],
]) {
    const source = '#if __cplusplus < 202302L\n#error wrong standard\n#endif\nint square(int x){return x*x;}';
    const options = {
        userArguments: '-O2 -std=c++20',
        tools: [{id: 'llvm-mca', args: ['-iterations=7', '-timeline']}],
        compilerOptions: {
            produceCfg: {asm: true, ir: true},
            produceOptPipeline: {demangle: true},
            overrides: [
                {name: 'arch', value: cpu},
                {name: 'stdver', value: 'c++23'},
            ],
        },
        filters: {intel: true, demangle: true, labels: true, directives: true, commentOnly: true},
    };
    const r = await compile({compiler, source, options});
    assert.equal(r.code, 0, JSON.stringify(r.stderr));
    assert.equal(r.toolInputs[0].cpu, cpu);
    assert.ok(r.cfg['square(int):'].nodes.length);
    assert.ok(r.irOutput.cfg._Z6squarei.nodes.length);
    assert.ok(
        r.optPipelineOutput.results['square(int)']?.some(p => p.irChanged && p.before.length && p.after.length),
        r.optPipelineOutput.error,
    );
    const t = await runMca(r.toolInputs[0], binary);
    assert.equal(t.code, 0, JSON.stringify(t.stderr));
    const output = t.stdout.map(line => line.text).join('\n');
    assert.match(output, /Iterations:\s+7\b/);
    assert.match(output, /Timeline view/);
    assert.equal((await runMca({...r.toolInputs[0], args: ['-o=out']}, binary)).code, 1);
    console.log('Tool and analysis checks passed:', compiler);
}
