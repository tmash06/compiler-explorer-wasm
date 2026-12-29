(() => {
    'use strict';
    const $ = (s, root = document) => root.querySelector(s);
    const dialog = document.createElement('dialog');
    dialog.id = 'local-lab';
    dialog.innerHTML =
        '<header><h2></h2><small></small><button data-close aria-label="Close">×</button></header><main></main>';
    document.body.append(dialog);
    const root = $('main', dialog);
    function node(tag, text, cls) {
        const n = document.createElement(tag);
        if (text !== undefined) n.textContent = text;
        if (cls) n.className = cls;
        return n;
    }
    function button(text, run, cls) {
        const n = node('button', text, cls);
        n.onclick = run;
        return n;
    }
    function addOptions(select, list) {
        select.replaceChildren(...list.map(([value, label]) => new Option(label, value)));
    }
    $('[data-close]', dialog).onclick = () => dialog.close();
    dialog.addEventListener('keydown', e => e.stopPropagation());
    function open(title) {
        $('h2', dialog).textContent = title;
        $('small', dialog).textContent = 'Compiler Explorer Local';
        root.replaceChildren();
        dialog.showModal();
        dialog.scrollTop = 0;
    }
    function error(e) {
        root.replaceChildren(node('p', e.message || String(e), 'err'));
    }
    const examples = window.localExamples;
    const layouts = [
        [
            'ARM64 vs. x86-64',
            [
                ['arm', '-O2'],
                ['x64', '-O2'],
            ],
        ],
        [
            'ARM64 · -O0 vs. -O3',
            [
                ['arm', '-O0'],
                ['arm', '-O3'],
            ],
        ],
        [
            'x86-64 · -O0 vs. -O3',
            [
                ['x64', '-O0'],
                ['x64', '-O3'],
            ],
        ],
        [
            'NEON vs. AVX2',
            [
                ['arm', '-O3 -mcpu=neoverse-n1'],
                ['x64', '-O3 -march=haswell'],
            ],
        ],
        ['ARM64 only', [['arm', '-O2']]],
        ['x86-64 only', [['x64', '-O2']]],
    ];
    function templates() {
        open('Templates and examples');
        root.innerHTML =
            '<div class="grid"><label>Source<select id="example"></select></label><label>Layout<select id="layout"></select></label></div><p class="muted"></p><pre class="sample"></pre><div class="bar"></div>';
        const ex = $('#example'),
            layout = $('#layout');
        const choices = [['Current source', 'Use the first C++ editor', window.getFirstSource()], ...examples];
        addOptions(
            ex,
            choices.map(([label], i) => [i, label]),
        );
        addOptions(
            layout,
            layouts.map(([label], i) => [i, label]),
        );
        ex.onchange = () => {
            const [, desc, src] = choices[ex.selectedIndex];
            $('p', root).textContent = desc;
            $('pre', root).textContent = src;
            if (ex.selectedIndex === 3) layout.selectedIndex = 3;
        };
        ex.onchange();
        $('.bar', root).append(
            button(
                'Open in new tab',
                () => {
                    const hash = window.templateHash(choices[ex.selectedIndex][2], layouts[layout.selectedIndex][1]);
                    window.open(location.href.split('#')[0] + hash, '_blank', 'noopener');
                },
                'primary',
            ),
        );
    }
    function share() {
        open('Share URL');
        let hash;
        try {
            hash = window.getLocalHash();
        } catch (e) {
            error(e);
            return;
        }
        const prefix = location.href.split('#')[0];
        root.innerHTML =
            '<p>The URL fragment contains your source, compiler settings and layout. Nothing is uploaded. The fragment is unencrypted, so leave out sensitive information.</p><textarea readonly rows="4" aria-label="Share URL"></textarea><div class="bar"></div><p class="muted"></p><h3>Open a shared session</h3><textarea rows="2" aria-label="Shared URL or fragment" placeholder="Paste a URL or #ce-local=…"></textarea><div class="bar paste"></div>';
        const [out, input] = root.querySelectorAll('textarea'),
            note = $('p.muted', root);
        const local = location.protocol === 'file:';
        out.value = local ? hash : prefix + hash;
        const msg =
            (local
                ? 'Use Copy fragment to share across devices. The full URL includes your local file path.'
                : '') + ' Paste into Share URL in the same release to restore the session. Some apps may truncate long URLs.';
        note.textContent = msg;
        async function copy(v) {
            out.value = v;
            out.focus();
            out.select();
            try {
                await navigator.clipboard.writeText(v);
                note.textContent = 'Copied. ' + msg;
            } catch {
                note.textContent = 'Selection ready. Press ⌘C or Ctrl+C to copy. ' + msg;
            }
        }
        $('.bar', root).append(
            button('Copy fragment', () => copy(hash), 'primary'),
            button('Copy full URL', () => copy(prefix + hash)),
            node('small', hash.length + ' characters'),
        );
        $('.paste', root).append(
            button('Restore in a new tab', () => {
                const fragment = input.value.trim().split('#').at(-1);
                if (!/^ce-local=[\w%.,!~*'()\-]+$/.test(fragment)) {
                    note.textContent = 'Enter a valid URL or a fragment starting with #ce-local=.';
                    return;
                }
                window.open(prefix + '#' + fragment, '_blank', 'noopener');
            }),
        );
    }
    $('#local-templates').onclick = templates;
    $('#local-share').onclick = share;
})();
