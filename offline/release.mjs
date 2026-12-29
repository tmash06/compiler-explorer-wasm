import {createHash} from 'node:crypto';
import {copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';

const output = 'out/release/';
const dist = 'out/webpack/static/';
const site = 'offline/site/';
const html = 'Compiler-Explorer-Local.html';
const text = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(text(path));
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const manifest = json('out/dist/manifest.json');
const notices = [text('offline/NOTICE.txt')];
const components = [];
for (const file of readdirSync(site)
    .filter(f => f.endsWith('.txt'))
    .sort()) {
    notices.push(file + '\n' + text(site + file));
}

// Include packages actually referenced by the bundled frontend, not the server's entire dependency tree.
const paths = new Set();
for (const [key, file] of Object.entries(manifest)) {
    if (!/^(main|runtime|vendor|monaco|editor\.worker)\.(css|js)$/.test(key)) continue;
    for (const source of json(dist + file + '.map').sources) {
        const match = source.match(/node_modules\/((?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*)/);
        if (match) paths.add(match[1]);
    }
}
if (!paths.has('monaco-editor')) throw Error('Missing editor in webpack source maps');
for (const path of [...paths].sort()) {
    const dir = 'node_modules/' + path + '/';
    const {name, version, license} = json(dir + 'package.json');
    const files = readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice|thirdpartynotices)(\.|$)/i.test(f));
    notices.push([name + '@' + version, license, ...files.sort().map(f => text(dir + f))].join('\n'));
    components.push({
        type: 'library',
        name,
        version,
        licenses: [{expression: license}],
        purl: 'pkg:npm/' + name.replace('@', '%40') + '@' + version,
    });
}
function add(name, version, expression, files = []) {
    components.push({
        type: 'library',
        name,
        ...(version ? {version} : {}),
        licenses: [{expression}],
        ...(files.length
            ? {properties: files.map(file => ({name: 'offline:input-sha256:' + file, value: hash(site + file)}))}
            : {}),
    });
}
const llvm = 'Apache-2.0 WITH LLVM-exception';
add('Compiler Explorer', json('offline/options.json').gitReleaseCommit, 'BSD-2-Clause');
add('WasmBolt', null, 'MIT', ['Compiler.js']);
add('Clang/LLVM', '23.1.0', llvm, ['Compiler.wasm.gz', 'Compiler.data.gz']);
add('LLVM-MCA', '23.1.6', llvm, ['llvm-mca.js', 'llvm-mca.wasm.gz']);
add('Emscripten (LLVM-MCA runtime)', '7.0.5', 'MIT OR NCSA');
add('libc++ headers', '20261020-0038', llvm, ['headers.gz']);
add('musl headers', '1.2.5', 'MIT');
const artifact = 'out/' + html;
const page = text(artifact);
for (const marker of ['window.localWorkerURL', 'window.mcaWorkerURL', 'window.editorURL', 'id="local-state"']) {
    if (!page.includes(marker)) throw Error('Missing HTML component ' + marker);
}
if (/<script\b[^>]*\bsrc\s*=/i.test(page.slice(0, page.indexOf('window.editorURL'))))
    throw Error('External startup script');
const bom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
        component: {
            type: 'application',
            name: html,
            version: process.env.GITHUB_SHA || hash(artifact),
            hashes: [{alg: 'SHA-256', content: hash(artifact)}],
        },
    },
    components,
};
const csv = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const rows = components.map(c => [c.name, c.version, c.licenses[0].expression, c.purl].map(csv).join(','));
mkdirSync(output, {recursive: true});
copyFileSync(artifact, output + html);
copyFileSync('LICENSE', output + 'LICENSE');
writeFileSync(output + 'components.csv', ['name,version,license,purl', ...rows, ''].join('\n'));
writeFileSync(output + 'compiler-explorer.cdx.json', JSON.stringify(bom, null, 2) + '\n');
writeFileSync(output + 'THIRD-PARTY-NOTICES.txt', notices.join('\n\n') + '\n');
const assets = [html, 'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'components.csv', 'compiler-explorer.cdx.json'];
writeFileSync(output + 'SHA256SUMS', assets.map(f => hash(output + f) + '  ' + f + '\n').join(''));
console.log('Packaged', components.length, 'components');
