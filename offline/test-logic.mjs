import fs from 'node:fs';
import assert from 'node:assert/strict';
import {compile} from './test-runtime.mjs';
const source =
    '#include <algorithm>\n#define LIMIT 62\nint f(int a,int b){return std::max(a,b)+LIMIT;}\nvoid bar(int *a){for(int i=0;i<1024;++i)a[i]*=3;}';
const filters = {
    demangle: true,
    labels: true,
    libraryCode: true,
    directives: true,
    commentOnly: true,
    trim: true,
    intel: true,
};
for (const compiler of ['arm', 'x64']) {
    const extra = {
        produceOptInfo: true,
        produceStackUsageInfo: true,
        producePp: {'filter-headers': true},
        produceAst: true,
        produceIr: {filterDebugInfo: true, filterIRMetadata: true, demangle: true, noDiscardValueNames: true},
    };
    const call = (src, flags = '-O2 -std=c++20', opts = extra, fl = filters) =>
        compile({source: src, compiler, options: {userArguments: flags, compilerOptions: opts, filters: fl}});
    const r = await call(source);
    console.log(
        compiler,
        r.code,
        r.stderr.slice(0, 2),
        r.astOutput.slice(0, 2),
        r.ppOutput.output.slice(0, 100),
        r.optOutput[0],
        r.stackUsageOutput[0],
        r.irOutput?.asm.slice(0, 3),
    );
    assert.equal(r.code, 0);
    assert(r.asm.some(l => l.text === 'f(int, int):'));
    assert(r.irOutput.asm.some(l => l.text.includes('define ') && l.source?.line === 3));
    assert(r.ppOutput.output.includes('+62'));
    assert(r.astOutput.some(x => x.text.includes('FunctionDecl')));
    assert(r.optOutput.some(x => x.optType === 'Passed'));
    assert(r.stackUsageOutput.length === 2);
    const r2 = await call('int twice(int n){return n*2;}', '-O0 -D A=2', extra);
    assert(!r2.ppOutput.output.includes('std::max'));
    assert(r2.irOutput.asm.some(x => x.text.includes('twice')));
    assert.equal(r2.stackUsageOutput.length, 1);
    const vec = await call('#include <vector>\nint length(const std::vector<int>& a) { return a.size(); }', '-O2', {});
    assert(vec.asm.some(l => l.text.startsWith('length(std')));
    if (compiler === 'x64') {
        for (const intel of [true, false, true]) {
            const syntax = await call('int scale(int a){return a*3;}', '-O2', {}, {...filters, intel});
            assert.equal(
                syntax.asm.some(l => l.text.includes('%eax')),
                !intel,
            );
        }
    }
    const bad = await call('int oops(){return ;}');
    assert.notEqual(bad.code, 0);
    const r3 = await call(source, '-O0', {}, {...filters, demangle: false, libraryCode: false, intel: false});
    assert(r3.asm.some(x => x.text.includes('_Z1fii:')));
    assert(r3.asm.some(x => x.labels?.length));
    console.log('ok', compiler, r3.asm.length);
}
