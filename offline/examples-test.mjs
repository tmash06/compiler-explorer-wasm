import fs from 'node:fs';
import {compile} from './test-runtime.mjs';
const cpus = JSON.parse(fs.readFileSync("site/cpus.json", "utf8"));
const examples = JSON.parse(fs.readFileSync('site/examples.json', 'utf8'));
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
    for (const [name, desc, source] of examples) {
        const r = await compile({
            source,
            compiler,
            options: {
                userArguments: '-std=c++20 -O3 ' + (compiler === 'arm' ? '-mcpu=neoverse-n1' : '-march=haswell'),
                filters,
            },
        });
        console.log(compiler, name, r.code, r.asm.length, r.stderr[0]?.text || '');
        if (r.code || !r.asm.length) process.exitCode = 1;
    }
    for (const cpu of cpus[compiler]) {
        const r = await compile({
            source: 'int square(int x){return x*x;}',
            compiler,
            options: {userArguments: '-O2 ' + (compiler === 'arm' ? '-mcpu=' : '-march=') + cpu, filters},
        });
        if (r.code) {
            console.log(cpu, r.stderr[0]);
            process.exitCode = 1;
        }
    }
}
