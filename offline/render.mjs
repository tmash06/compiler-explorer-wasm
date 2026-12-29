import {parsers} from './parsers.mjs';
import fs from 'node:fs';
import {buildSync} from 'esbuild';
import pug from 'pug';

const read = file => fs.readFileSync(file, 'utf8');
const base64 = file => fs.readFileSync(file, 'base64');
const site = 'offline/site/';
const dist = 'out/webpack/static/';
const manifest = JSON.parse(read('out/dist/manifest.json'));
const options = JSON.parse(read('offline/options.json'));
const asset = key => read(dist + manifest[key]);
const image = name => 'data:image/' + (name.endsWith('.ico') ? 'x-icon' : 'svg+xml') + ';base64,' + base64(dist + name);

function worker(entry, files) {
    const packed = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, base64(site + file + '.gz')]));
    const bundle = buildSync({
        entryPoints: [site + entry],
        write: false,
        bundle: true,
        platform: 'browser',
        format: 'iife',
        define: {'import.meta.url': 'self.location.href'},
        external: ['node:*', 'fs', 'path', 'module'],
    });
    return 'self.packed=' + JSON.stringify(packed) + ';\n' + bundle.outputFiles[0].text;
}
const workers = {
    editorURL: asset('editor.worker.js'),
    mcaWorkerURL: worker('mca-entry.js', {mca: 'llvm-mca.wasm'}),
    localWorkerURL:
        (await parsers()) + worker('worker.js', {clang: 'Compiler.wasm', data: 'Compiler.data', headers: 'headers'}),
};
const init = Object.entries(workers)
    .map(
        ([key, source]) =>
            'window.' +
            key +
            '=URL.createObjectURL(new Blob([' +
            JSON.stringify(source) +
            '],{type:"text/javascript"}));',
    )
    .join('\n');
let styles = [asset('vendor.css'), asset('monaco.css'), asset('main.css'), read(site + 'features.css'), read(site + 'layout.css')].join(
    '\n',
);
for (const file of fs.readdirSync(dist).filter(name => /\.(woff2|ttf)$/.test(name))) {
    styles = styles.replaceAll('./' + file, file).replaceAll(file, 'data:font/' + file.split('.').pop() + ';base64,' + base64(dist + file));
}
const licenses = [
    read('offline/NOTICE.txt'),
    ...fs
        .readdirSync(site)
        .filter(n => n.endsWith('.txt'))
        .sort()
        .map(n => n + '\n' + read(site + n)),
].join('\n\n');
const scripts = [
    init,
    'window.localExamples=' + read(site + 'examples.json') + ';',
    buildSync({entryPoints: [site + 'local.js'], bundle: true, write: false, format: 'iife'}).outputFiles[0].text,
    read(site + 'features.js'),
    'document.getElementById("licenses").textContent=' + JSON.stringify(licenses) + ';',
    asset('runtime.js'),
    'window.MonacoEnvironment={getWorkerUrl:()=>window.editorURL};',
    asset('monaco.js'),
    asset('vendor.js'),
    asset('main.js'),
].map(code => code.replace(/<\/script/gi, '<\\/script'));
const html = pug.renderFile('views/index.pug', {
    offline: {styles, scripts, image},
    compilerExplorerOptions: JSON.stringify(options),
    policies: options.policies,
    storageSolution: 'null',
    staticRoot: '',
    httpRoot: '',
    faviconFilename: image('favicon.ico'),
    optionsHash: 'offline',
    showSponsors: false,
    embedded: false,
    mobileViewer: false,
    includeCompilationOptions: true,
});
fs.writeFileSync('out/Compiler-Explorer-Local.html', html);
