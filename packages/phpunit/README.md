# @vscode-phpunit/phpunit

[繁體中文](README.zh-TW.md)

Core library for parsing and running [PHPUnit](https://phpunit.de/) and [Pest](https://pestphp.com/) tests.

Used by the [PHPUnit & Pest Test Explorer](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit) VS Code extension.

## Features

- **Test parsing** — static analysis of PHPUnit/Pest test files via tree-sitter (WASM), with php-parser as the fallback (`createDefaultAstParser`)
- **Data provider resolution** — extract dataset names from `#[DataProvider]`, `#[TestWith]`, `->with()`, etc. ([details](docs/data-provider-guide.md)); datasets that cannot be resolved statically are discovered at runtime from `testStarted` events
- **PHPUnit XML** — parse `phpunit.xml` / `phpunit.xml.dist` for testsuites, coverage, and configuration; a malformed file throws `XmlParseError` with its line
- **Configuration files to watch** — `configurationFilesPattern(root)` gives the base directory and glob of `phpunit.xml` (or the file given with `-c`), `composer.json` and `composer.lock`
- **Test command** — construct PHPUnit/Pest command lines with filter encoding, Xdebug support, and path mapping; `forTests` splits a run into one command per test, each with its own clover file in coverage mode
- **Test output parsing** — parse Teamcity-formatted output into structured test results; each failure carries a `category` (error, failure or risky), the `location` of the failing line and the rest of the `stackTrace`; `requiredPestBinary` reads the binary Pest asks for when run with the PHPUnit one
- **Formatted output** — configurable Printer with format-string presets (`progress`, `collision`, `pretty`) and ANSI color support
- **Test index** — `TestIndex` tracks the test files, class inheritance and traits; `notRunByOnly` tells which tests Pest's `->only()` keeps from running
- **Test hierarchy** — `buildTestHierarchy` arranges the definitions into plain `TestNode` trees (testsuite / namespace / class / method / dataset)
- **Coverage** — parse Clover XML coverage reports, including the coverage of each method
- **Binary detection** — auto-detect `vendor/bin/phpunit` or `vendor/bin/pest` from `composer.json`

## Use it

This package is not published to npm. Depend on it from inside this monorepo:

```json
{
  "devDependencies": {
    "@vscode-phpunit/phpunit": "workspace:*"
  }
}
```

Import only from `@vscode-phpunit/phpunit`. Whatever `src/index.ts` does not export is internal, such as the launchers `TestCommand` builds a command with.

## Architecture

```
                        ┌──────────────┐
                        │  PHP Source   │
                        └──────┬───────┘
                               │
                        ┌──────▼───────┐
                        │  AstParser   │
                        │ (TreeSitter  │
                        │  / PhpParser)│
                        └──────┬───────┘
                               │ AstNode
                        ┌──────▼───────┐
                        │  Interpreter │
                        │  (PHPUnit +  │
                        │   Pest)      │
                        └──────┬───────┘
                               │ FileInfo
               ┌───────────────┼───────────────┐
               │               │               │
        ┌──────▼───────┐         ┌──────▼───────┐
        │ TestExtractor │         │   TestIndex  │
        │ → TestDef[]   │         │ (file change │
        └──────┬───────┘         │  tracking +  │
               │                 │  inheritance)│
               │                 └──────────────┘
        ┌──────▼──────────────────┐
        │    TestDefinition[]    │
        │  (tree: namespace →    │
        │   class → method →     │
        │   dataset)             │
        └────────────┬───────────┘
                     │
          ┌──────────┼──────────┐
          │                     │
   ┌──────▼───────┐     ┌──────▼───────┐
   │ TestCommand│     │ TestHierarchy│
   │ .forTests()   │     │ build…()     │
   │ → command line│     │ → TestNode[] │
   └──────┬───────┘     └──────────────┘
          │
   ┌──────▼───────┐
   │  TestRunner   │──── events ────┐
   │  (spawn proc) │                │
   └──────┬───────┘         ┌──────▼───────┐
          │ stdout          │  Observers   │
   ┌──────▼───────┐         └──────┬───────┘
   │ TestOutput   │                │
   │ Parser       │         ┌──────▼───────┐
   │ (Teamcity)   │         │   Printer    │
   └──────────────┘         │ (format +    │
                            │  ANSI color) │
                            └──────┬───────┘
                            ┌──────▼───────┐
                            │ OutputWriter │
                            │ (destination)│
                            └──────────────┘
```

## Usage

### 1. Parse & track test files

`TestIndex` is the main entry point. It parses PHP test files into `TestDefinition` trees, resolves class inheritance and traits internally, and maintains a persistent registry grouped by testsuite.

```typescript
import {
  initTreeSitter,
  createDefaultAstParser,
  PHPUnitXML,
  TestParser,
  TestIndex,
} from '@vscode-phpunit/phpunit';
import { URI } from 'vscode-uri';

// 1. Initialize tree-sitter WASM (once)
await initTreeSitter();

// 2. Load configuration (a malformed file throws XmlParseError)
const phpUnitXML = new PHPUnitXML();
await phpUnitXML.loadFile('/path/to/phpunit.xml');

// 3. Create the parser (tree-sitter, falling back to php-parser)
const testParser = new TestParser(phpUnitXML, createDefaultAstParser());

// 4. Create the index (handles inheritance resolution internally)
const testIndex = new TestIndex(phpUnitXML, testParser);

// 5. When a file changes:
const result = await testIndex.update(URI.file('/path/to/tests/ExampleTest.php'));
// result.parsed — [{uri, tests: TestDefinition[]}]  (new/updated)
// result.deleted — [IndexedFile]                             (removed)

// Query existing tests
testIndex.has(uri);        // check if file is tracked
testIndex.find(uri);       // get the indexed file (testsuite, tests)
testIndex.files();          // iterate all tracked files
testIndex.clear();          // clear everything

// Pest ->only(): the queued tests that will not run
testIndex.notRunByOnly(queuedDefinitions);
```

**Output structure:**

```
TestDefinition[]
├─ { type: namespace, label: "App\\Tests", children: [...] }
│  ├─ { type: class, label: "ExampleTest", children: [...] }
│  │  ├─ { type: method, label: "test_add", annotations: { dataset: [...] } }
│  │  └─ { type: method, label: "test_subtract" }
```

### 2. Run tests & parse output

Build a command line from a `TestDefinition`, execute PHPUnit/Pest, and receive structured results via the observer pattern.

```typescript
import {
  TestCommand,
  Mode,
  RemotePathMapper,
  TestRunner,
  TestRunnerEvent,
  TeamcityEvent,
  requiredPestBinary,
  StartupProblem,
} from '@vscode-phpunit/phpunit';

// 1. Build one command per test (its filter, and its own clover file in coverage mode)
const options = { cwd: projectRoot };
const command = new TestCommand(configuration, options, new RemotePathMapper(options, {}));
const [testCommand] = await command.forTests([testDefinition]);
// → php vendor/bin/phpunit --filter=/^.*::(test_add)(( with (data set )?.*)?)?$/ tests/ExampleTest.php --colors=always --teamcity
// or assemble it from the working directory, the workspace folder and the settings
// (the `paths` mapping and the Xdebug options of the mode are applied for you):
// const command = await TestCommand.create(configuration, { cwd: projectRoot, folder: workspaceFolder, mode: Mode.debug, launch: { port: 9003 } });

// 2. Create runner and listen to events
const runner = new TestRunner();

// Teamcity events — structured test results
runner.on(TeamcityEvent.testStarted, (result) => {
  console.log('Started:', result.name, result.id);
});
runner.on(TeamcityEvent.testFailed, (result) => {
  console.log('Failed:', result.name, result.message);
  // result.details — [{file, line}] stack trace
  // result.actual / result.expected — for comparison failures
  // result.category — 'error' | 'failure' | 'risky'
  // result.location — {file, line} of the failing frame in the test file, if any
  // result.stackTrace — the remaining [{file, line}] frames
});
runner.on(TeamcityEvent.testFinished, (result) => {
  console.log('Passed:', result.name, `${result.duration}ms`);
});
runner.on(TeamcityEvent.testResultSummary, (result) => {
  console.log(`Tests: ${result.tests}, Failures: ${result.failures}`);
});

// Runner lifecycle events
runner.on(TestRunnerEvent.run, (command) => {
  console.log('Command:', command.toString());
});
runner.on(TestRunnerEvent.error, (error) => {
  requiredPestBinary(error); // 'vendor/bin/pest' when Pest refuses the PHPUnit binary
  StartupProblem.from(error); // { kind: 'containerNotRunning', subject: 'app' } when the tests could not start
});
runner.on(TestRunnerEvent.close, (code) => {
  console.log('Exit code:', code);
});

// 3. Execute
const process = runner.run(testCommand);
await process.run();
await process.readCoverage(); // FileCoverageData[] in coverage mode, with methods.declarations
```

**Event flow:**

```
spawn process
  │
  ├─ TestRunnerEvent.run          (command started)
  │
  ├─ TeamcityEvent.testVersion    (PHPUnit 11.5.0)
  ├─ TeamcityEvent.testRuntime    (PHP 8.3.0)
  ├─ TeamcityEvent.testCount      (total: 42)
  │
  ├─ TeamcityEvent.testSuiteStarted
  │  ├─ TeamcityEvent.testStarted
  │  ├─ TeamcityEvent.testFinished   (or testFailed / testIgnored)
  │  └─ ...
  ├─ TeamcityEvent.testSuiteFinished
  │
  ├─ TeamcityEvent.testDuration      (Time: 0.123s, Memory: 24MB)
  ├─ TeamcityEvent.testResultSummary (Tests: 42, Failures: 1)
  │
  └─ TestRunnerEvent.close           (exit code)
```

**Filter strategies by test type:**

| TestDefinition type | Generated filter |
|---|---|
| `workspace` | *(run all)* |
| `testsuite` | `--testsuite=Unit` |
| `namespace` | `--filter=/^(App\\Tests\\Unit.*)(( with (data set )?.*)?)?$/` |
| `class` | `tests/ExampleTest.php` |
| `method` | `--filter=/^.*::(test_add)(( with (data set )?.*)?)?$/ tests/ExampleTest.php` |
| `dataset` | `--filter=/^.*::(test_add with data set "one")$/ tests/ExampleTest.php` |

### 3. Build the test hierarchy

`buildTestHierarchy(tests, phpUnitXML?)` turns flat `TestDefinition[]` into a nested tree of plain `TestNode`s for display. It handles namespace splitting, dataset expansion, and multi-suite grouping — all editor-agnostic; turning the nodes into UI items is up to the caller.

```typescript
import { buildTestHierarchy, type TestNode } from '@vscode-phpunit/phpunit';

const nodes: TestNode[] = buildTestHierarchy(tests, phpUnitXML);

// Map each node onto your UI framework's items
const toItem = (node: TestNode) => {
  const item = createItem(node.definition.id, node.definition.label, node.definition.file);
  item.groups = node.groups; // e.g. a filter per group
  item.children = node.children.map(toItem);
  return item;
};
```

`TestNode` fields:

| Field | Meaning |
|---|---|
| `definition` | the `TestDefinition`, including the testsuite and namespace definitions the hierarchy adds |
| `groups` | the test's own groups followed by those of its parents |
| `children` | child nodes, including the data sets of a dataset test |

**Tree transformation:**

```
Input (flat):                        Output (nested):
─────────────────                    ─────────────────
namespace: App\Tests\Unit            App
  class: ExampleTest                   └─ Tests
    method: test_add                       └─ Unit
      dataset: ["one","two"]                   └─ ExampleTest
                                                   └─ test_add
                                                       ├─ with data set "one"
                                                       └─ with data set "two"
```

### 4. Resolve test items by ID at runtime (`AliasMap`)

When test results arrive via Teamcity events, you need to look up the corresponding UI item by its ID. `AliasMap<T>` is a drop-in replacement for `Map<string, T>` that handles a Pest v3 bug automatically.

**The problem**: Pest v3's `Str::beforeLast()` mixes `mb_strrpos` (char offset) with `substr` (byte offset). The `→` character (U+2192) is 3 UTF-8 bytes but 1 char, so `testSuiteStarted` / `testSuiteFinished` event IDs are truncated by 2 bytes per `→` — making a direct `Map.get()` miss the item.

**The solution**: Use `AliasMap` instead of a plain `Map`. Every `set()` call automatically registers the truncated alias alongside the real ID, so `get()` finds the item regardless of which variant the event carries.

```typescript
import { AliasMap } from '@vscode-phpunit/phpunit';

// Build from your test items — truncated aliases registered automatically
const testItemById = new AliasMap<MyItem>(
    items.map((item) => [item.id, item]),
);

// Lookup works for both the full and the Pest v3 truncated ID
const fullId      = 'tests/Unit/Foo.php::`something` → it passes';
const truncatedId = 'tests/Unit/Foo.php::`something` → it pass';  // truncated by Pest v3

testItemById.get(fullId);      // → MyItem  ✓
testItemById.get(truncatedId); // → MyItem  ✓  (alias registered automatically)
```

`AliasMap` is framework-agnostic — it works with VS Code `TestItem`, plain objects, or any other type.

### 5. Format test output (Printer)

`Printer` transforms structured test events into human-readable output with configurable templates and ANSI colors. It only returns the text; the caller writes it to an `OutputWriter`, so the printer does not depend on any output target.

```typescript
import {
  Printer,
  PRESET_COLLISION,
  type OutputWriter,
  type TestRunnerObserver,
} from '@vscode-phpunit/phpunit';

// 1. Choose a preset
const printer = new Printer(PRESET_COLLISION);

// 2. Implement OutputWriter for your output target
class ConsoleWriter implements OutputWriter {
  append(text: string) { process.stdout.write(text); }
  appendLine(text: string) { process.stdout.write(`${text}\n`); }
}
const writer = new ConsoleWriter();
const write = (text?: string) => {
  if (text !== undefined) {
    writer.append(text);
  }
};

// 3. Write what the printer returns for each event
const observer: TestRunnerObserver = {
  testVersion: (result) => write(printer.testVersion(result)),             // 🚀 PHPUnit 11.5.0
  testSuiteStarted: (result) => write(printer.testSuiteStarted(result)),   // STARTED  App\Tests\ExampleTest
  testFinished: (result) => write(printer.testFinished(result)),           //   ✓ test_add 3 ms
  testFailed: (result) => write(printer.testFinished(result)),             //   ⨯ test_sub 5 ms
  testIgnored: (result) => write(printer.testIgnored(result)),             //   - test_skip ➜ message 0 ms
  testResultSummary: (result) => write(printer.testResultSummary(result)), // Tests: 1 failed, 3 passed (12 assertions)
  testDuration: (result) => write(printer.testDuration(result)),           // Duration: 00:00.050
  close: () => write(printer.close()),                                     // the deferred error details
};
runner.observe(observer);
```

**Built-in presets:**

| Preset | Style | Example output |
|---|---|---|
| `PRESET_PROGRESS` | PHPUnit default dot mode | `...F..S.` |
| `PRESET_COLLISION` | [Collision](https://github.com/nunomaduro/collision) style | `✓ test_name 3 ms` |
| `PRESET_PRETTY` | Collision without icons | `test_name 3 ms` |

**Customize with `resolveFormat`:**

```typescript
import { PRESET_COLLISION, Printer, resolveFormat } from '@vscode-phpunit/phpunit';

const format = resolveFormat('collision', {
  colors: false,                    // disable ANSI colors
  icons: { ...PRESET_COLLISION.icons, passed: ['✔', 'OK'] }, // override specific icons
  duration: false,                  // hide duration line
});
const printer = new Printer(format);
```

**Format template variables:**

Templates use `{variable}` placeholders. For example, `finished: '  {icon} {name} {duration} ms'` produces `  ✓ test_add 3 ms`. Available variables depend on the event type — see `PrinterFormat` for the full list.

## Build

```bash
pnpm build     # tsup → dist/ (ESM + CJS + .d.ts)
```

Build copies `tree-sitter.wasm` and `tree-sitter-php.wasm` into `dist/` so that tree-sitter can locate them at runtime.

## Test

```bash
pnpm test      # vitest
```

## Docs

- [Data Provider Complete Guide](docs/data-provider-guide.md)
- [Printer format variables](docs/format-variables.md)
- [Pest ID formats by version](docs/pest-id-formats.md) (Traditional Chinese)

## License

[MIT](LICENSE.md)
