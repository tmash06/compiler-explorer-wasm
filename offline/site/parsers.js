import {ClangCFGParser} from '../../lib/cfg/cfg-parsers/clang.ts';
import {LlvmIrCfgParser} from '../../lib/cfg/cfg-parsers/llvm-ir.ts';
import {ArmInstructionSetInfo} from '../../lib/cfg/instruction-sets/arm.ts';
import {BaseInstructionSetInfo} from '../../lib/cfg/instruction-sets/base.ts';
import {LlvmIrInstructionSetInfo} from '../../lib/cfg/instruction-sets/llvm-ir.ts';
export {LlvmPassDumpParser} from '../../lib/parsers/llvm-pass-dump-parser.ts';

// Same stages as lib/cfg/cfg.ts, without the server's registry of unrelated languages.
export async function cfg(lines, arm, ir = false) {
    const parser = ir
        ? new LlvmIrCfgParser(new LlvmIrInstructionSetInfo())
        : new ClangCFGParser(arm ? new ArmInstructionSetInfo() : new BaseInstructionSetInfo());
    const code = parser.filterData(lines);
    const result = Object.create(null);
    for (const fn of parser.splitToFunctions(code)) {
        result[parser.getFnName(code, fn)] = parser.generateFunctionCfg(code, fn);
    }
    return result;
}
