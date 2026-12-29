import createMca from './llvm-mca.js';
import {unpack} from './unpack.js';

export async function runMca({arm, cpu, intel, asm, args}, binary) {
    const stdout = [],
        stderr = [];
    try {
        let iterations = 100;
        const flags = [];
        for (const arg of args) {
            if (/^--?mcpu=[\w.-]+$/.test(arg)) cpu = arg.split('=')[1];
            else if (/^--?iterations=\d+$/.test(arg)) iterations = Number(arg.split('=')[1]);
            else if (
                /^--?(?:timeline|bottleneck-analysis|all-views|all-stats|resource-pressure|instruction-info|dispatch-stats|scheduler-stats|register-file-stats|retire-stats|json|help|version|noalias|show-encoding|show-barriers|summary-view)(?:=(?:true|false))?$/.test(
                    arg,
                ) ||
                /^--?(?:timeline-max-cycles|timeline-max-iterations|dispatch|register-file-size|lqueue|squeue)=[1-9]\d{0,2}$/.test(
                    arg,
                ) ||
                /^--?mattr=[\w+.,-]+$/.test(arg)
            )
                flags.push(arg);
            else throw Error('Unsupported offline llvm-mca argument: ' + arg);
        }
        if (!iterations || iterations > 10000 || asm.length > 1000000 || asm.split('\n').length * iterations > 3000000)
            throw Error('Reduce the input size or iteration count (1–10000).');
        let size = 0;
        function write(lines, text) {
            size += text.length + 1;
            if (size > 4000000) throw Error('llvm-mca output exceeded the offline limit');
            lines.push({text});
        }
        const wasmBinary = await binary;
        const module = await createMca({
            instantiateWasm: (imports, receive) => {
                const mod = new WebAssembly.Module(wasmBinary);
                return receive(new WebAssembly.Instance(mod, imports), mod);
            },
            locateFile: path => path,
            noInitialRun: true,
            print: line => write(stdout, line),
            printErr: line => write(stderr, line),
        });
        module.FS.writeFile('input.s', asm);
        const cmd = [
            '-mtriple=' + (arm ? 'aarch64' : 'x86_64') + '-unknown-linux-musl',
            '-mcpu=' + cpu,
            '-iterations=' + iterations,
            ...flags,
        ];
        if (!arm) cmd.push('-output-asm-variant=' + (intel ? '1' : '0'));
        const code = module.callMain([...cmd, 'input.s']);
        return {code, stdout, stderr};
    } catch (e) {
        stderr.push({text: String(e)});
        return {code: 1, stdout, stderr};
    }
}
if (typeof self !== 'undefined')
    self.onmessage = async ({data}) => self.postMessage(await runMca(data, unpack(self.packed.mca)));
