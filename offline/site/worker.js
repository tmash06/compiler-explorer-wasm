import {overrides, popular, pipeline, mca} from './settings.js';
import create from './Compiler.js';
import {unpack} from './unpack.js';
let log = [];
async function init(onError = m => log.push(m)) {
    const {clang, data, headers: packedHeaders} = globalThis.packed;
    const [wasmBinary, pack, json] = await Promise.all([clang, data, packedHeaders].map(unpack));
    const c = await create({
        wasmBinary,
        getPreloadedPackage: () => pack,
        locateFile: path => path,
        print: line => capture?.(line),
        printErr: onError,
    });
    const headers = JSON.parse(new TextDecoder().decode(json));
    for (const [name, data] of Object.entries(headers)) {
        c.FS.mkdirTree(name.slice(0, name.lastIndexOf('/')));
        c.FS.writeFile(name, data);
    }
    return c;
}
let capture;
const ready = init();
const LIMIT = 15000;
function asmLines(text, arm, f, decode) {
    const rows = text.split('\n'),
        files = new Map(),
        refs = new Set(),
        skip = new Set();
    const asm = [],
        defs = Object.create(null);
    let start = -1,
        external = false,
        found = false;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i].trim();
        let m = row.match(/^\.file\s+(\d+)\s+(.+)/);
        if (m) files.set(m[1], /["/]main\.cpp"/.test(m[2]));
        if (/^\.type\s+\S+,\s*[@%]function/.test(row)) {
            start = i;
            found = false;
            external = false;
        }
        if (start >= 0 && (m = row.match(/^\.loc\s+(\d+)/))) {
            if (files.get(m[1])) found = true;
            else if (files.get(m[1]) === false) external = true;
        }
        if (start >= 0 && /^\.size\s/.test(row)) {
            if (external && !found && f.libraryCode) for (let j = start; j <= i; j++) skip.add(j);
            start = -1;
        }
        if (
            f.labels &&
            (!row.startsWith('.') || /^\.L[\w.]+:/.test(row) || /^\.(?:long|quad|word|xword|value|short)\s/.test(row))
        ) {
            if (/^\.(?:long|quad|word|xword|value|short)\s/.test(row) && /\.L(?:func_|debug|tmp)/.test(row)) continue;
            for (const name of row.replace(/^\.L[\w.]+:/, '').match(/\.L[\w.]+/g) || []) refs.add(name);
        }
    }
    let src = null,
        debug = false;
    for (const [idx, line] of rows.entries()) {
        let t = line.trim(),
            m;
        if (skip.has(idx)) {
            src = null;
            continue;
        }
        if (/^\.section\s+\.debug/.test(t)) debug = true;
        else if (/^\.(text|section|data|bss)\b/.test(t)) debug = false;
        if (debug || !t) continue;
        if ((m = t.match(/^\.loc\s+(\d+)\s+(\d+)\s+(\d+)/))) {
            src = files.get(m[1]) && +m[2] ? {file: null, line: +m[2], column: +m[3]} : null;
        }
        if (/^\.(?:cfi_endproc|size|type)\b/.test(t)) src = null;
        if (f.debugCalls && /^\.(?:file|loc|cfi_|cv_|debug|ident|addrsig)/.test(t)) continue;
        const label = t.match(/^([\w.$]+):/);
        if (f.directives && t.startsWith('.') && !label) continue;
        if (
            f.labels &&
            label &&
            /^\.L/.test(label[1]) &&
            !refs.has(label[1]) &&
            !/^\.L(CPI|JTI|str|exception)/.test(label[1])
        )
            continue;
        if (f.commentOnly) {
            if (/^(#|\/\/)/.test(t)) continue;
            t = t.replace(arm ? /"(?:[^"\\]|\\.)*"|\s+\/\/.*$/g : /"(?:[^"\\]|\\.)*"|\s+#.*$/g, x =>
                x.startsWith('"') ? x : '',
            );
        }
        t = t.replace(/"(?:[^"\\]|\\.)*"|\t/g, x => (x === '\t' ? '    ' : x));
        if (f.trim) t = t.replace(/"(?:[^"\\]|\\.)*"| +/g, a => (a.startsWith('"') ? a : ' '));
        if (label && !Object.hasOwn(Object.prototype, label[1])) defs[label[1]] = asm.length + 1;
        asm.push({text: label ? t : '    ' + t, source: label || t.startsWith('.') ? null : src});
        if (asm.length >= LIMIT) {
            asm.push({text: '… output truncated …'});
            break;
        }
    }
    for (const row of asm) {
        let diff = 0;
        row.text = row.text.replace(/"(?:[^"\\]|\\.)*"|[a-zA-Z_.$][\w.$]*/g, (name, offset) => {
            const value = f.demangle ? decode(name) : name;
            if (defs[name] && offset > 0) {
                const startCol = 1 + offset + diff;
                (row.labels ??= []).push({name, target: name, range: {startCol, endCol: startCol + value.length}});
            }
            diff += value.length - name.length;
            return value;
        });
    }
    return {asm, labelDefinitions: defs};
}
function llvmIR(text, opt, decode) {
    const rows = text.split('\n'),
        meta = new Map(),
        asm = [];
    for (const row of rows) {
        const m = row.match(/^!(\d+) = (.*)/);
        if (m) meta.set(m[1], m[2]);
    }
    function point(id) {
        let line, column;
        for (let i = 0; i < 16 && id; i++) {
            const rec = meta.get(id) || '';
            if (rec.includes('!DIFile('))
                return line && /filename: "\/?main.cpp"/.test(rec) ? {file: null, line, column} : null;
            const inline = rec.match(/inlinedAt: !(\d+)/);
            if (inline) {
                id = inline[1];
                line = 0;
                continue;
            }
            line ||= Number(rec.match(/line: (\d+)/)?.[1]);
            column ||= Number(rec.match(/column: (\d+)/)?.[1]) || 0;
            id = rec.match(/file: !(\d+)/)?.[1] || rec.match(/scope: !(\d+)/)?.[1];
        }
        return null;
    }
    for (let row of rows) {
        const source = point(row.match(/!dbg !(\d+)/)?.[1]);
        if (opt.filterDeclarations && row.startsWith('declare ')) continue;
        if (opt.filterComments && /^\s*;/.test(row)) continue;
        if (opt.filterAttributes) {
            if (/^(attributes |; Function Attrs:)/.test(row)) continue;
            row = row.replace(/ #\d+\b/g, '');
        }
        if (opt.filterDebugInfo) {
            if (/^(!llvm\.dbg|!\d+ = (distinct )?!DI|\s*#dbg_)/.test(row)) continue;
            row = row.replace(/,? !dbg !\d+/g, '');
        }
        if (opt.filterIRMetadata) {
            if (row.startsWith('!')) continue;
            row = row.replace(/,? ![\w.]+ !\d+/g, '');
        }
        if (opt.demangle) row = row.replace(/@(_Z[\w$]+)/g, (_, name) => '@' + decode(name));
        if (row || asm.at(-1)?.text) asm.push({text: row, source});
        if (asm.length >= LIMIT) {
            asm.push({text: '; … truncated …'});
            break;
        }
    }
    return {asm};
}
function collectAst(rows) {
    let local = false,
        line = 0;
    return text => {
        if (rows.length >= LIMIT || text.startsWith('$ ')) return;
        if (text.startsWith('TranslationUnitDecl')) {
            rows.push({text: 'TranslationUnitDecl'});
            return;
        }
        const loc = text.match(/<([^<>,:]+):(\d+):(\d+)/);
        if (loc && loc[1] !== 'line' && loc[1].startsWith('/')) local = loc[1] === '/main.cpp';
        if (!local) return;
        if (loc) line = +loc[2];
        const last = +(text.match(/, line:(\d+):/)?.[1] || line);
        const source = line ? {from: {line, column: +loc?.[3] || 1}, to: {line: last, column: 1}} : undefined;
        rows.push({text: text.replace(/ 0x[\da-f]+\b/g, ''), source});
        if (rows.length === LIMIT) rows.push({text: '… truncated …'});
    };
}
function preprocess(text, opts) {
    let keep = true,
        numberOfLinesFiltered = 0;
    const output = [];
    for (const row of text.split('\n')) {
        const marker = row.match(/^# \d+ "([^"]+)"/);
        if (marker) keep = marker[1] === '/main.cpp';
        if (opts['filter-headers'] && (marker || !keep)) {
            numberOfLinesFiltered++;
            continue;
        }
        output.push(row);
        if (output.length >= 100000) {
            output.push('/* … truncated … */');
            break;
        }
    }
    return {output: output.join('\n'), numberOfLinesFiltered};
}
function remarks(raw, decode) {
    const result = [];
    for (const block of raw.split(/^--- !/m)) {
        const kind = block.match(/^(Passed|Missed|Analysis)\b/)?.[1];
        const where = block.match(/^DebugLoc:\s+\{ File: '?\/main.cpp'?, Line: (\d+), Column: (\d+)/m);
        if (!kind || !where || !+where[1]) continue;
        const pass = block.match(/^Pass:\s+(\S+)/m)?.[1];
        const name = block.match(/^Name:\s+(\S+)/m)?.[1];
        const message = Array.from(block.matchAll(/^  - \w+: +(.+)$/gm), m =>
            decode(m[1].replace(/^'(.*)'$/, '$1').replace(/''/g, "'")),
        ).join('');
        result.push({
            DebugLoc: {File: 'main.cpp', Line: +where[1], Column: +where[2]},
            optType: kind,
            displayString: '[' + pass + '] ' + (message || name),
        });
        if (result.length >= 1000) break;
    }
    return result;
}
function stackUsage(raw, decode) {
    return Array.from(raw.matchAll(/^\/main.cpp:(\d+):([^\t]+)\t(\d+)\t(.+)$/gm), m => ({
        DebugLoc: {Line: +m[1], File: 'main.cpp'},
        Qualifier: m[4],
        displayString: decode(m[2]) + ' · ' + m[3] + ' bytes (' + m[4] + ')',
    }));
}
function optionsFor(input) {
    const args = input.trim().split(/\s+/).filter(Boolean);
    const allowed =
        /^-(?:O(?:[0-3szg]|fast)?|std=[\w+.-]+|[DWUmf][\w.,+=:-]*|pedantic(?:-errors)?|g\d?|w|ansi|pthread|nostdinc\+\+|Rpass(?:-missed|-analysis)?(?:=[\w.*+-]+)?|stdlib=libc\+\+|pipe|Qunused-arguments)$/;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (/^-[DU]$/.test(a) && /^[\w.+:-]+(?:=[\w.+:-]+)?$/.test(args[i + 1] || '')) {
            i++;
            continue;
        }
        if (
            a === '-Xclang' &&
            /^-(?:disable-llvm-passes|disable-O0-optnone|disable-llvm-optzns)$/.test(args[i + 1] || '')
        ) {
            i++;
            continue;
        }
        if (!allowed.test(a)) throw Error('Unsupported local option: ' + a);
    }
    return args;
}
function driverArgs(target, args) {
    return [
        'clang++',
        '--target=' + target + '-unknown-linux-musl',
        '-nostdinc',
        '-isystem /cpp',
        '-isystem /lib/clang/23/include',
        '-isystem /' + target,
        '-fno-color-diagnostics',
        ...args,
    ];
}
// Pass instrumentation in LLVM persists for the lifetime of a Wasm instance.
async function tracePipeline(base, source, opts, filters, decode) {
    const cmd = [...base, '-S', ...pipeline.arg];
    if (opts.fullModule) cmd.push(...pipeline.moduleScopeArg);
    if (opts.noDiscardValueNames) cmd.push(...pipeline.noDiscardValueNamesArg);
    cmd.push('/main.cpp', '-o', '/trace.s');
    const out = {results: {}, code: 1, compilationOptions: cmd.slice(1)};
    try {
        const lines = [];
        let size = 0;
        const c = await init(line => {
            size += line.length + 1;
            if (size <= 16000000 && lines.length < 300000) lines.push({text: line});
        });
        c.FS.writeFile('/main.cpp', source);
        const start = performance.now();
        out.code = c.ccall('run_command', 'number', ['string'], [cmd.join(' ')]);
        out.compileTime = performance.now() - start;
        if (size > 16000000 || lines.length >= 300000) throw Error('Pass dump too large. Try a smaller example.');
        if (out.code)
            throw Error(
                lines
                    .slice(0, 8)
                    .map(l => l.text)
                    .join('\n'),
            );
        const parse = performance.now();
        const raw = new ceParsers.LlvmPassDumpParser().process(lines, filters, opts);
        const names = text => text.replace(/_Z[\w$]+/g, decode);
        const format = lines => lines.map(line => ({text: names(line.text)}));
        out.results = Object.fromEntries(
            Object.entries(raw).map(([name, passes]) =>
                opts.demangle
                    ? [
                          names(name),
                          passes.map(pass => ({
                              ...pass,
                              name: names(pass.name),
                              before: format(pass.before),
                              after: format(pass.after),
                          })),
                      ]
                    : [name, passes],
            ),
        );
        out.parseTime = performance.now() - parse;
    } catch (e) {
        out.error = String(e);
        out.code = 1;
    }
    return out;
}

async function compile({source, compiler, options}) {
    const c = await ready;
    const arm = compiler === 'arm',
        target = arm ? 'aarch64' : 'x86_64',
        filters = options.filters || {},
        extra = options.compilerOptions || {};
    const args = optionsFor(options.userArguments || '');
    for (const item of extra.overrides || []) {
        const spec = overrides(compiler).find(o => o.name === item.name);
        if (spec?.values.some(v => v.value === item.value)) args.push(spec.flags[0].replace('<value>', item.value));
    }
    const cache = new Map();
    function decode(name) {
        if (!/^_Z/.test(name) || name.length > 4096) return name;
        if (!cache.has(name)) cache.set(name, c.localDemangle(name) || name);
        return cache.get(name);
    }
    const base = driverArgs(target, args);
    const run = cmd => c.ccall('run_command', 'number', ['string'], [cmd.join(' ')]);
    const remove = file => {
        if (c.FS.analyzePath(file).exists) c.FS.unlink(file);
    };
    const read = file => (c.FS.analyzePath(file).exists ? c.FS.readFile(file, {encoding: 'utf8'}) : '');
    for (const file of ['/out.s', '/out.su', '/out.opt.yaml', '/pp', '/ir']) remove(file);
    c.FS.writeFile('/main.cpp', source);
    log = [];
    const cmd = [...base];
    if (!arm && !args.some(a => a.startsWith('-masm='))) cmd.push(filters.intel ? '-masm=intel' : '-masm=att');
    if (extra.produceOptInfo) cmd.push('-fsave-optimization-record');
    if (extra.produceStackUsageInfo) cmd.push('-fstack-usage');
    cmd.push('-S', '-gline-tables-only', '/main.cpp', '-o /out.s');
    const start = performance.now();
    const code = run(cmd);
    const parsed = performance.now();
    const assembly = code ? '' : read('/out.s');
    const stderr = log
        .flatMap(x => x.split('\n'))
        .map(text => {
            const m = text.match(/^\/main.cpp:(\d+):(\d+): (.*)/);
            return m ? {text: text.slice(1), tag: {line: +m[1], column: +m[2], text: m[3], file: 'main.cpp'}} : {text};
        });
    const result = {
        code,
        stderr,
        stdout: [],
        okToCache: true,
        compilationOptions: cmd.slice(1),
        filteredCount: 0,
        instructionSet: arm ? 'aarch64' : 'amd64',
        ...(code ? {asm: [{text: '<Compilation failed>'}]} : asmLines(assembly, arm, filters, decode)),
    };
    result.execTime = parsed - start;
    result.parsingTime = performance.now() - parsed;
    result.popularArguments = Object.fromEntries(Object.entries(popular).filter(([key]) => !args.includes(key)));
    const tool = options.tools?.find(t => t.id === mca.id);
    if (tool && !code) {
        const prefix = arm ? '-mcpu=' : '-march=';
        const cpu =
            args
                .filter(a => a.startsWith(prefix))
                .at(-1)
                ?.slice(prefix.length)
                .split('+')[0] || 'generic';
        result.toolInputs = [
            {id: mca.id, arm, cpu, intel: /^\s*\.intel_syntax/m.test(assembly), asm: assembly, args: tool.args || []},
        ];
    } else if (tool)
        result.tools = [{id: mca.id, name: mca.name, code: 1, stdout: [], stderr: [{text: 'No assembly available'}]}];
    if (extra.produceCfg?.asm && !code) result.cfg = await ceParsers.cfg(result.asm, arm);
    if (extra.produceOptInfo) result.optOutput = remarks(read('/out.opt.yaml'), decode);
    if (extra.produceStackUsageInfo) result.stackUsageOutput = stackUsage(read('/out.su'), decode);
    if (extra.producePp) {
        log = [];
        result.ppOutput = run([...base, '-E /main.cpp -o /pp'])
            ? log.join('\n')
            : preprocess(read('/pp'), extra.producePp);
    }
    if ((extra.produceIr || extra.produceCfg?.ir) && !code) {
        const opts = extra.produceIr || {};
        const ir = [...base, '-S -emit-llvm -gline-tables-only /main.cpp -o /ir'];
        if (opts.noDiscardValueNames) ir.push('-fno-discard-value-names');
        if (opts.showOptimized === false) ir.push('-Xclang -disable-llvm-passes');
        log = [];
        result.irOutput = run(ir) ? {asm: log.map(text => ({text}))} : llvmIR(read('/ir'), opts, decode);
    }
    if (extra.produceCfg?.ir && result.irOutput)
        result.irOutput.cfg = await ceParsers.cfg(result.irOutput.asm, arm, true);
    if (extra.produceAst) {
        const ast = [];
        capture = collectAst(ast);
        try {
            run([...base, '-Xclang -ast-dump -fsyntax-only /main.cpp']);
        } finally {
            capture = null;
        }
        result.astOutput = ast;
    }
    if (extra.produceOptPipeline && !code)
        result.optPipelineOutput = await tracePipeline(base, source, extra.produceOptPipeline, filters, decode);
    return result;
}
export {compile};
// Serialize requests because all panes share Clang's virtual filesystem.
if (typeof self !== 'undefined') {
    let queue = Promise.resolve();
    self.onmessage = ({data: {id, request}}) => {
        queue = queue.then(async () => {
            try {
                postMessage({id, result: await compile(request)});
            } catch (e) {
                postMessage({id, result: {code: 1, stderr: [{text: String(e)}], stdout: [], asm: [{text: String(e)}]}});
            }
        });
    };
}
