# @vscode-phpunit/phpunit

[English](README.md)

解析與執行 [PHPUnit](https://phpunit.de/) 和 [Pest](https://pestphp.com/) 測試的核心函式庫。

供 [PHPUnit & Pest Test Explorer](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit) VS Code 擴充套件使用。

## 功能

- **測試解析** — 透過 tree-sitter（WASM）靜態分析 PHPUnit/Pest 測試檔案，php-parser 作為備援（`createDefaultAstParser`）
- **Data Provider 解析** — 從 `#[DataProvider]`、`#[TestWith]`、`->with()` 等語法萃取 dataset 名稱（[詳情](docs/data-provider-guide.zh-TW.md)）；靜態分析無法解析的 dataset 會在執行時從 `testStarted` 事件動態補齊
- **PHPUnit XML** — 解析 `phpunit.xml` / `phpunit.xml.dist` 的 testsuite、coverage 與設定；格式錯誤時丟出帶行號的 `XmlParseError`
- **要監看的設定檔** — `configurationFilesPattern(root)` 回傳 `phpunit.xml`（或 `-c` 指定的檔案）、`composer.json`、`composer.lock` 的基準目錄與 glob
- **指令建構** — 建構 PHPUnit/Pest 命令列，支援 filter encoding、Xdebug、路徑映射；`forTests` 把一次執行拆成每個測試一個命令，coverage 模式下各有自己的 clover 檔
- **測試輸出解析** — 將 Teamcity 格式輸出解析為結構化測試結果；每個失敗結果都帶有 `category`（error、failure 或 risky）、失敗那一行的 `location` 與其餘的 `stackTrace`；`requiredPestBinary` 在 Pest 拒絕 PHPUnit binary 時讀出它要求的 binary
- **格式化輸出** — 可設定的 Printer，提供格式字串 preset（`progress`、`collision`、`pretty`）與 ANSI 色彩支援
- **測試索引** — `TestIndex` 追蹤測試檔、類別繼承與 trait；`notRunByOnly` 回答 Pest 的 `->only()` 讓哪些測試不會執行
- **測試階層** — `buildTestHierarchy` 把定義排成純資料的 `TestNode` 樹（testsuite / namespace / class / method / dataset）
- **Coverage** — 解析 Clover XML 覆蓋率報告，包含每個方法的覆蓋率
- **執行檔偵測** — 從 `composer.json` 自動偵測 `vendor/bin/phpunit` 或 `vendor/bin/pest`

## 引用方式

這個套件沒有發佈到 npm，請在這個 monorepo 裡以 workspace 依賴引用：

```json
{
  "devDependencies": {
    "@vscode-phpunit/phpunit": "workspace:*"
  }
}
```

只從 `@vscode-phpunit/phpunit` 引用。沒有從 `src/index.ts` 匯出的都是內部實作，例如 `TestCommand` 用來組出命令的 launcher。

## 架構

```
                        ┌──────────────┐
                        │  PHP 原始碼   │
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
        │ → TestDef[]   │         │ (檔案變更追蹤 │
        └──────┬───────┘         │  + 繼承解析)  │
               │                 └──────────────┘
        ┌──────▼──────────────────┐
        │    TestDefinition[]    │
        │  (樹狀結構: namespace → │
        │   class → method →     │
        │   dataset)             │
        └────────────┬───────────┘
                     │
          ┌──────────┼──────────┐
          │                     │
   ┌──────▼───────┐     ┌──────▼───────┐
   │ TestCommand│     │ TestHierarchy│
   │ .forTests()   │     │ build…()     │
   │ → 命令列      │     │ → TestNode[] │
   └──────┬───────┘     └──────────────┘
          │
   ┌──────▼───────┐
   │  TestRunner   │──── 事件 ─────┐
   │  (子程序執行)  │                │
   └──────┬───────┘         ┌──────▼───────┐
          │ stdout          │  Observers   │
   ┌──────▼───────┐         └──────┬───────┘
   │ TestOutput   │                │
   │ Parser       │         ┌──────▼───────┐
   │ (Teamcity)   │         │   Printer    │
   └──────────────┘         │ (格式化 +    │
                            │  ANSI 色彩)  │
                            └──────┬───────┘
                            ┌──────▼───────┐
                            │ OutputWriter │
                            │ (輸出目標)    │
                            └──────────────┘
```

## 使用方式

### 1. 解析與追蹤測試檔案

`TestIndex` 是主要進入點。它將 PHP 測試檔案解析為 `TestDefinition` 樹、內部處理類別繼承與 trait 解析，並維護依 testsuite 分組的持久化註冊表。

```typescript
import {
  initTreeSitter,
  createDefaultAstParser,
  PHPUnitXML,
  TestParser,
  TestIndex,
} from '@vscode-phpunit/phpunit';
import { URI } from 'vscode-uri';

// 1. 初始化 tree-sitter WASM（只需一次）
await initTreeSitter();

// 2. 載入設定（格式錯誤時丟出 XmlParseError）
const phpUnitXML = new PHPUnitXML();
await phpUnitXML.loadFile('/path/to/phpunit.xml');

// 3. 建立解析器（tree-sitter，備援 php-parser）
const testParser = new TestParser(phpUnitXML, createDefaultAstParser());

// 4. 建立索引（內部處理繼承解析）
const testIndex = new TestIndex(phpUnitXML, testParser);

// 5. 檔案變更時：
const result = await testIndex.update(URI.file('/path/to/tests/ExampleTest.php'));
// result.parsed — [{uri, tests: TestDefinition[]}]  (新增/更新)
// result.deleted — [IndexedFile]                             (已移除)

// 查詢既有測試
testIndex.has(uri);        // 檢查檔案是否被追蹤
testIndex.find(uri);       // 取得已索引的檔案（testsuite、tests）
testIndex.files();          // 遍歷所有追蹤的檔案
testIndex.clear();          // 清除全部

// Pest ->only()：佇列裡不會執行的測試
testIndex.notRunByOnly(queuedDefinitions);
```

**輸出結構：**

```
TestDefinition[]
├─ { type: namespace, label: "App\\Tests", children: [...] }
│  ├─ { type: class, label: "ExampleTest", children: [...] }
│  │  ├─ { type: method, label: "test_add", annotations: { dataset: [...] } }
│  │  └─ { type: method, label: "test_subtract" }
```

### 2. 執行測試與解析輸出

從 `TestDefinition` 建構命令列，執行 PHPUnit/Pest，透過 observer 模式接收結構化結果。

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

// 1. 每個測試建構一個命令（它的 filter，coverage 模式下各自的 clover 檔）
const options = { cwd: projectRoot };
const command = new TestCommand(configuration, options, new RemotePathMapper(options, {}));
const [testCommand] = await command.forTests([testDefinition]);
// → php vendor/bin/phpunit --filter=/^.*::(test_add)(( with (data set )?.*)?)?$/ tests/ExampleTest.php --colors=always --teamcity
// 或由套件依工作目錄、workspace folder 與設定組裝
// （`paths` 映射與該模式的 Xdebug 選項會自動套用）：
// const command = await TestCommand.create(configuration, { cwd: projectRoot, folder: workspaceFolder, mode: Mode.debug, launch: { port: 9003 } });

// 2. 建立 runner 並監聽事件
const runner = new TestRunner();

// Teamcity 事件 — 結構化測試結果
runner.on(TeamcityEvent.testStarted, (result) => {
  console.log('開始:', result.name, result.id);
});
runner.on(TeamcityEvent.testFailed, (result) => {
  console.log('失敗:', result.name, result.message);
  // result.details — [{file, line}] 堆疊追蹤
  // result.actual / result.expected — 比較失敗時
  // result.category — 'error' | 'failure' | 'risky'
  // result.location — 測試檔中失敗的那一行 {file, line}（若有）
  // result.stackTrace — 其餘的 [{file, line}] 堆疊
});
runner.on(TeamcityEvent.testFinished, (result) => {
  console.log('通過:', result.name, `${result.duration}ms`);
});
runner.on(TeamcityEvent.testResultSummary, (result) => {
  console.log(`測試: ${result.tests}, 失敗: ${result.failures}`);
});

// Runner 生命週期事件
runner.on(TestRunnerEvent.run, (command) => {
  console.log('命令:', command.toString());
});
runner.on(TestRunnerEvent.error, (error) => {
  requiredPestBinary(error); // Pest 拒絕 PHPUnit binary 時為 'vendor/bin/pest'
  StartupProblem.from(error); // 測試無法啟動時為 { kind: 'containerNotRunning', subject: 'app' }
});
runner.on(TestRunnerEvent.close, (code) => {
  console.log('結束代碼:', code);
});

// 3. 執行
const process = runner.run(testCommand);
await process.run();
await process.readCoverage(); // coverage 模式下的 FileCoverageData[]，含 methods.declarations
```

**事件流程：**

```
啟動子程序
  │
  ├─ TestRunnerEvent.run          (命令已啟動)
  │
  ├─ TeamcityEvent.testVersion    (PHPUnit 11.5.0)
  ├─ TeamcityEvent.testRuntime    (PHP 8.3.0)
  ├─ TeamcityEvent.testCount      (總計: 42)
  │
  ├─ TeamcityEvent.testSuiteStarted
  │  ├─ TeamcityEvent.testStarted
  │  ├─ TeamcityEvent.testFinished   (或 testFailed / testIgnored)
  │  └─ ...
  ├─ TeamcityEvent.testSuiteFinished
  │
  ├─ TeamcityEvent.testDuration      (時間: 0.123s, 記憶體: 24MB)
  ├─ TeamcityEvent.testResultSummary (測試: 42, 失敗: 1)
  │
  └─ TestRunnerEvent.close           (結束代碼)
```

**各測試類型的 filter 策略：**

| TestDefinition type | 產生的 filter |
|---|---|
| `workspace` | *（執行全部）* |
| `testsuite` | `--testsuite=Unit` |
| `namespace` | `--filter=/^(App\\Tests\\Unit.*)(( with (data set )?.*)?)?$/` |
| `class` | `tests/ExampleTest.php` |
| `method` | `--filter=/^.*::(test_add)(( with (data set )?.*)?)?$/ tests/ExampleTest.php` |
| `dataset` | `--filter=/^.*::(test_add with data set "one")$/ tests/ExampleTest.php` |

### 3. 建構測試階層

`buildTestHierarchy(tests, phpUnitXML?)` 將扁平的 `TestDefinition[]` 轉換為由純資料 `TestNode` 組成的巢狀樹以供顯示。處理 namespace 拆分、dataset 展開、多 suite 分組 — 全部與編輯器無關；把節點轉成 UI 項目由呼叫端負責。

```typescript
import { buildTestHierarchy, type TestNode } from '@vscode-phpunit/phpunit';

const nodes: TestNode[] = buildTestHierarchy(tests, phpUnitXML);

// 把每個節點轉成你的 UI 框架的項目
const toItem = (node: TestNode) => {
  const item = createItem(node.definition.id, node.definition.label, node.definition.file);
  item.groups = node.groups; // 例如依 group 篩選
  item.children = node.children.map(toItem);
  return item;
};
```

`TestNode` 欄位：

| 欄位 | 意義 |
|---|---|
| `definition` | 該節點的 `TestDefinition`，包含階層補上的 testsuite 與 namespace 定義 |
| `groups` | 測試自己的 group，接著是父節點的 group |
| `children` | 子節點，包含 dataset 測試的各個 data set |

**樹轉換：**

```
輸入（扁平）：                       輸出（巢狀）：
─────────────────                    ─────────────────
namespace: App\Tests\Unit            App
  class: ExampleTest                   └─ Tests
    method: test_add                       └─ Unit
      dataset: ["one","two"]                   └─ ExampleTest
                                                   └─ test_add
                                                       ├─ with data set "one"
                                                       └─ with data set "two"
```

### 4. 執行期間依 ID 反查測試項目（`AliasMap`）

當 Teamcity 事件帶來測試結果時，你需要依 ID 找回對應的 UI 項目。`AliasMap<T>` 是 `Map<string, T>` 的直接替代品，能自動處理 Pest v3 的一個已知 bug。

**問題根源**：Pest v3 的 `Str::beforeLast()` 混用了 `mb_strrpos`（字元偏移）與 `substr`（位元組偏移）。`→`（U+2192）是 3 個 UTF-8 位元組但只算 1 個字元，導致 `testSuiteStarted` / `testSuiteFinished` 事件的 ID 每出現一個 `→` 就被截短 2 個位元組 — 直接用 `Map.get()` 就會找不到項目。

**解法**：改用 `AliasMap`。每次呼叫 `set()` 時，它會自動同時登錄截短版的別名 ID，讓 `get()` 無論收到哪個版本都能命中。

```typescript
import { AliasMap } from '@vscode-phpunit/phpunit';

// 從測試項目建立 — 截短別名自動登錄
const testItemById = new AliasMap<MyItem>(
    items.map((item) => [item.id, item]),
);

// 無論完整 ID 或 Pest v3 截短 ID 都能查到
const fullId      = 'tests/Unit/Foo.php::`something` → it passes';
const truncatedId = 'tests/Unit/Foo.php::`something` → it pass';  // Pest v3 截短版

testItemById.get(fullId);      // → MyItem  ✓
testItemById.get(truncatedId); // → MyItem  ✓  （別名自動登錄）
```

`AliasMap` 與框架無關，可搭配 VS Code `TestItem`、純物件或任何其他型別使用。

### 5. 格式化測試輸出（Printer）

`Printer` 將結構化測試事件轉換為可讀的輸出，支援可設定的模板與 ANSI 色彩。它只回傳文字，由呼叫端透過 `OutputWriter` 寫到輸出目標，兩者互不依賴。

```typescript
import {
  Printer,
  PRESET_COLLISION,
  type OutputWriter,
  type TestRunnerObserver,
} from '@vscode-phpunit/phpunit';

// 1. 選擇 preset
const printer = new Printer(PRESET_COLLISION);

// 2. 為輸出目標實作 OutputWriter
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

// 3. 把 Printer 為每個事件回傳的文字寫出去
const observer: TestRunnerObserver = {
  testVersion: (result) => write(printer.testVersion(result)),             // 🚀 PHPUnit 11.5.0
  testSuiteStarted: (result) => write(printer.testSuiteStarted(result)),   // STARTED  App\Tests\ExampleTest
  testFinished: (result) => write(printer.testFinished(result)),           //   ✓ test_add 3 ms
  testFailed: (result) => write(printer.testFinished(result)),             //   ⨯ test_sub 5 ms
  testIgnored: (result) => write(printer.testIgnored(result)),             //   - test_skip ➜ message 0 ms
  testResultSummary: (result) => write(printer.testResultSummary(result)), // Tests: 1 failed, 3 passed (12 assertions)
  testDuration: (result) => write(printer.testDuration(result)),           // Duration: 00:00.050
  close: () => write(printer.close()),                                     // 延後輸出的錯誤詳情
};
runner.observe(observer);
```

**內建 preset：**

| Preset | 風格 | 輸出範例 |
|---|---|---|
| `PRESET_PROGRESS` | PHPUnit 預設 dot 模式 | `...F..S.` |
| `PRESET_COLLISION` | [Collision](https://github.com/nunomaduro/collision) 風格 | `✓ test_name 3 ms` |
| `PRESET_PRETTY` | Collision 不含 icon | `test_name 3 ms` |

**透過 `resolveFormat` 自訂：**

```typescript
import { PRESET_COLLISION, Printer, resolveFormat } from '@vscode-phpunit/phpunit';

const format = resolveFormat('collision', {
  colors: false,                    // 停用 ANSI 色彩
  icons: { ...PRESET_COLLISION.icons, passed: ['✔', 'OK'] }, // 覆寫特定 icon
  duration: false,                  // 隱藏時間行
});
const printer = new Printer(format);
```

**格式模板變數：**

模板使用 `{variable}` 佔位符。例如 `finished: '  {icon} {name} {duration} ms'` 產生 `  ✓ test_add 3 ms`。可用變數依事件類型而異，完整列表請參考 `PrinterFormat`。

## 建置

```bash
pnpm build     # tsup → dist/（ESM + CJS + .d.ts）
```

建置時會複製 `tree-sitter.wasm` 和 `tree-sitter-php.wasm` 到 `dist/`，讓 tree-sitter 在執行時能找到它們。

## 測試

```bash
pnpm test      # vitest
```

## 文件

- [Data Provider 完整指南](docs/data-provider-guide.zh-TW.md)
- [Printer 格式變數](docs/format-variables.md)（英文）
- [各版本 Pest 的 ID 格式](docs/pest-id-formats.md)

## 授權

[MIT](LICENSE.md)
