import cpus from './cpus.json' with {type: 'json'};
const standards = ['98', '11', '14', '17', '20', '23', '26'].flatMap(n => ['c++' + n, 'gnu++' + n]);
export const pipeline = {
    arg: ['-mllvm', '--print-before-all', '-mllvm', '--print-after-all'],
    moduleScopeArg: ['-mllvm', '--print-module-scope'],
    noDiscardValueNamesArg: ['-fno-discard-value-names'],
};
export function overrides(id) {
    const make = (name, display_title, flag, values) => ({
        name,
        display_title,
        type: 'options',
        description: 'Overrides ' + flag + ' in compiler options',
        flags: [flag + '<value>'],
        values: values.map(value => ({name: value, value})),
    });
    return [
        make('arch', 'CPU', id === 'arm' ? '-mcpu=' : '-march=', cpus[id]),
        make('stdver', 'C++ standard', '-std=', standards),
    ];
}
export const popular = Object.fromEntries(
    Object.entries({
        '-O0': 'Disable optimizations',
        '-O2': 'Optimize for speed',
        '-O3': 'Optimize aggressively',
        '-Os': 'Optimize for size',
        '-Wall': 'Enable common warnings',
        '-Wextra': 'Enable extra warnings',
        '-ffast-math': 'Relax floating-point rules',
        '-fno-inline': 'Disable inlining',
        '-fno-vectorize': 'Disable loop vectorization',
        '-std=c++23': 'Use C++23',
    }).map(([flag, description]) => [flag, {description}]),
);
export const mca = {
    id: 'llvm-mca',
    name: 'llvm-mca (23.1.6)',
    type: 'postcompilation',
    languageId: false,
    allowStdin: false,
    stdinHint: 'disabled',
};
