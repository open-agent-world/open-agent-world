// Next routes and unit tests are independent roots. Only walk project modules.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';
import ts from 'typescript';

const files = readdirSync('src', { recursive: true })
  .map((file) => 'src/' + file.split(sep).join('/'))
  .filter((file) => /\.[jt]sx?$/.test(file) && !file.endsWith('.d.ts'));
const remaining = new Set(files);
const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
const cache = ts.createModuleResolutionCache(process.cwd(), (name) => name, options);

function visit(file) {
  if (!remaining.delete(file)) return;
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  function walk(node) {
    const dynamic =
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.text === 'require');
    const spec = dynamic ? node.arguments[0] : node.moduleSpecifier;
    if (spec && ts.isStringLiteral(spec) && /^(?:@|\.{1,2})\//.test(spec.text)) {
      const result = ts.resolveModuleName(spec.text, resolve(file), options, ts.sys, cache);
      if (result.resolvedModule) {
        visit(relative('.', result.resolvedModule.resolvedFileName).split(sep).join('/'));
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(source);
}

for (const file of files) {
  if (
    /\.test\.[jt]sx?$/.test(file) ||
    /^src\/app\/(?:.*\/)?(?:page|layout|route|error|global-error|robots|not-found|loading|template|default)\.[jt]sx?$/.test(
      file,
    )
  )
    visit(file);
}
if (remaining.size) {
  console.error('Unreachable source files', [...remaining]);
  process.exitCode = 1;
} else {
  console.log('Checked', files.length, 'source files against Next routes and test entry points.');
}
