import {ArmArch64DocumentationProvider} from '../../lib/asm-docs/arm.ts';
import {getAsmOpcode} from '../../lib/asm-docs/generated/asm-docs-llvm.ts';
import {Amd64DocumentationProvider} from '../../lib/asm-docs/amd64.ts';
import {mca, overrides, pipeline} from './settings.js';
const providers = new Map([
    ['llvm', {getInstructionInformation: getAsmOpcode}],
    ['aarch64', new ArmArch64DocumentationProvider()],
    ['amd64', new Amd64DocumentationProvider()],
]);
const tools = new Map([[mca.id, {meta: mca, url: window.mcaWorkerURL}]]);
window.localAPI = url => {
    if (url.includes('api/tools/')) return Array.from(tools.values(), t => t.meta);
    if (url.startsWith('api/asm/')) {
        const [, , arch, opcode] = url.split('/');
        const info = providers.get(arch)?.getInstructionInformation(opcode.toUpperCase());
        return info ? Response.json(info) : Response.json({error: 'Unknown instruction'}, {status: 404});
    }
    if (url.includes('api/languages'))
        return [
            {
                id: 'c++',
                name: 'C++',
                extensions: ['.cpp', '.cc', '.hpp'],
                logoFilename: null,
                logoFilenameDark: null,
                monaco: 'cpp',
                alias: ['cpp'],
                example: window.localExamples[0][2],
                defaultCompiler: 'arm',
                defaultOptions: '-O2 -std=c++20',
                defaultLibs: '',
                supportsExecute: false,
            },
        ];
    if (url.includes('api/compilers'))
        return ['arm', 'x64'].map((id, i) => ({
            id,
            name: (i ? 'x86-64' : 'ARM64') + ' Clang 23.1',
            lang: 'c++',
            version: 'Clang 23.1.0',
            fullVersion: 'Clang 23.1.0 · ' + (i ? 'x86_64' : 'aarch64') + '-linux-musl',
            baseName: 'clang',
            alias: [],
            group: 'local',
            groupName: 'Clang · Linux',
            options: '',
            tools: [...tools.keys()],
            supportsCfg: true,
            supportsAsmDocs: true,
            optPipeline: pipeline,
            libsArr: [],
            possibleOverrides: overrides(id),
            possibleRuntimeTools: [],
            compilerCategories: [],
            notification: '',
            unwiseOptions: [],
            disabledFilters: [],
            supportsIrView: true,
            supportsIrViewOptToggleOption: true,
            supportsAstView: true,
            supportsPpView: true,
            supportsOptOutput: true,
            supportsStackUsageOutput: true,
            supportsDemangle: true,
            supportsLibraryCodeFilter: true,
            supportsIntel: !!i,
            intelAsm: i ? '-masm=intel' : '',
            instructionSet: i ? 'amd64' : 'aarch64',
            supportsExecute: false,
            semver: '23.1.0',
        }));
    return [];
};
let worker,
    serial = 0;
const pending = new Map();
function fail(message) {
    return {code: 1, asm: [{text: '<Compilation failed>'}], stderr: [{text: message}], stdout: [], okToCache: false};
}
function resetWorker(msg) {
    worker?.terminate();
    worker = null;
    for (let done of [...pending.values()]) done(fail(msg));
}
window.localCompile = request =>
    new Promise(resolve => {
        const id = ++serial;
        const status = document.getElementById('local-state');
        status.className = 'busy';
        status.textContent = worker ? 'Compiling…' : 'Starting Clang…';
        const timer = setTimeout(() => resetWorker('Compilation timed out. Edit to retry.'), 90000);
        pending.set(id, result => {
            clearTimeout(timer);
            pending.delete(id);
            if (!pending.size) {
                status.className = '';
                status.textContent = 'Local · Clang 23.1';
            }
            if (!result.toolInputs) {
                resolve({request, result, localCacheHit: false});
                return;
            }
            const inputs = result.toolInputs;
            delete result.toolInputs;
            const started = performance.now();
            Promise.all(inputs.map(input => runTool(tools.get(input.id), input))).then(outputs => {
                result.tools = outputs;
                result.buildsteps = [
                    {step: 'Compilation', execTime: result.execTime},
                    {step: 'Tools', execTime: performance.now() - started},
                ];
                resolve({request, result, localCacheHit: false});
            });
        });
        if (!worker) {
            worker = new Worker(window.localWorkerURL);
            worker.onmessage = ({data}) => pending.get(data.id)?.(data.result);
            worker.onerror = e => resetWorker(e.message || 'Unable to load compiler');
        }
        worker.postMessage({id, request: JSON.parse(JSON.stringify(request))});
    });

// Use a fresh worker for LLVM's process-global command-line state.
function runTool({meta, url}, input) {
    return new Promise(resolve => {
        let job, timeout;
        function finish(output) {
            clearTimeout(timeout);
            job?.terminate();
            resolve({id: meta.id, name: meta.name, languageId: false, ...output});
        }
        const fail = text => finish({code: 1, stdout: [], stderr: [{text}]});
        try {
            job = new Worker(url);
            timeout = setTimeout(() => fail(meta.name + ' timed out'), 30000);
            job.onerror = e => fail(e.message || 'Could not load ' + meta.name);
            job.onmessage = e => finish(e.data);
            job.postMessage(input);
        } catch (e) {
            fail(String(e));
        }
    });
}
