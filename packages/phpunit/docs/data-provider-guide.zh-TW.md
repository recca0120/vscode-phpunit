# Data Provider / Dataset 完整指南

Issue: https://github.com/recca0120/vscode-phpunit/issues/297

本文件整合所有 PHP DataProvider / Pest Dataset 的語法對照、Teamcity 輸出格式，以及靜態解析的實際支援狀態。

策略：**AST 先行 + Teamcity 補漏** — 靜態解析能覆蓋最常見的 pattern（約 70-80%），Teamcity 輸出能覆蓋 100%，作為 fallback 在第一次執行後補上 dataset 子節點。

**圖例**: ✅ 完成 | ⚠️ 部分支援 | ❌ 未實作 | N/A 設計上不解析（靠 Teamcity 補）

---

## 總覽

| # | Pattern | AST 解析 | 實作 | 測試 | Teamcity 補 | 備註 |
|---|---------|:--------:|:----:|:----:|:----------:|------|
| 1 | `#[DataProvider]` + named array | ✅ | ✅ | ✅ | ✅ | 最常見 |
| 2 | `#[DataProvider]` + numeric array | ✅ | ✅ | ✅ | ✅ | |
| 3 | `#[DataProvider]` + mixed keys | ✅ | ✅ | ✅ | ✅ | |
| 4 | `#[DataProvider]` + yield named | ✅ | ✅ | ✅ | ✅ | 支援 variable/interpolated/concat/ternary key |
| 5 | `#[DataProvider]` + yield no key | ✅ | ✅ | ✅ | ✅ | |
| 6 | `#[DataProvider]` + loop/動態 | ⚠️ | ✅ | ✅ | ✅ | 支援 for/foreach/while/巢狀 |
| 7 | `#[DataProvider]` + method call | ⚠️ | ✅ | ✅ | ✅ | array_map/array_combine 支援 range()/array/const |
| 8 | `#[DataProviderExternal]` | ✅ | ✅ | ✅ | ✅ | 由 `TestIndex` 讀取，限制同 #1-7 |
| 9 | `#[TestWith]` numeric | ✅ | ✅ | ✅ | ✅ | |
| 10 | `#[TestWith]` named | ✅ | ✅ | ✅ | ✅ | |
| 11 | `#[TestWithJson]` | ✅ | ✅ | ✅ | ✅ | |
| 12 | `@dataProvider` (legacy) | 同1-7 | ✅ | ✅ | ✅ | PHPUnit 12 移除 |
| 13 | 多個 DataProvider | ✅ | ✅ | ✅ | ✅ | |
| 14 | Pest `->with([])` no keys | ✅ | ✅ | ✅ | ✅ | |
| 15 | Pest `->with([])` named keys | ✅ | ✅ | ✅ | ✅ | |
| 16 | Pest `->with([[]])` tuples | ✅ | ✅ | ✅ | ✅ | |
| 17 | Pest `->with('name')` shared | ❌ | ❌ | ❌ | ✅ | 需跨檔找 dataset() |
| 18 | Pest `->with(function(){})` | ⚠️ | ✅ | ✅ | ✅ | 同 #4-7 限制 |
| 19 | Pest `->with(fn() =>)` arrow | ⚠️ | ✅ | ✅ | ✅ | 支援 range()/array literal body |
| 20 | Pest bound dataset `[fn()=>...]` | N/A | N/A | N/A | ✅ | 以 closure 物件的輸出命名 |
| 21 | Pest `->with()->with()` combined | ✅ | ✅ | ✅ | ✅ | 笛卡爾積 |
| 22 | `#[DataProviderClosure]` | ✅ | ✅ | ✅ | ✅ | PHPUnit 13.1+ 與 PHP 8.5+，接在 `#[DataProvider]` 的資料之後 |

---

## 實作架構

兩個 PHP parser（tree-sitter 與 php-parser）產出相同的 AST，以下全部都在這份 AST 上運作。路徑以 `src/` 為起點。

| 位置 | 職責 |
|------|------|
| `Interpreter/Metadata/` | 讀取 `#[DataProvider]`、`#[TestWith]`、`#[TestWithJson]` 與對應的 docblock 寫法 |
| `Interpreter/Resolvers/PhpUnitResolver.ts` | 在同一個類別裡找出測試的 provider 方法 |
| `Interpreter/Resolvers/Pest/DatasetLabelReader.ts` | 讀取 `->with()`，照 Pest 的方式為每一列命名，包含組合 dataset |
| `Interpreter/Expressions/evaluate.ts` | 把 AST node 交給支援它的 expression 求值 |
| `Interpreter/Expressions/ControlFlow/BodyExecutor.ts` | 執行方法、closure 或迴圈裡的語句，收集 `yield` 出來的列 |
| `Interpreter/Expressions/{Access,Callables,ControlFlow,Functions,Literals,Operators}/` | 每種 PHP 表達式一個類別 |
| `Dataset/DatasetNaming.ts` | data set 的名稱：`data set "name"`、`data set #0` |

要支援新的 PHP 函式或表達式，在 `Interpreter/Expressions/` 加一個類別並列入 `evaluate.ts`。無法求值的表達式回傳 `undefined`。

---

## PHPUnit Patterns

### 1. `#[DataProvider]` + return array + named keys ✅

```php
#[DataProvider('additionProvider')]
public function testAdd(int $a, int $b, int $expected): void {
    $this->assertSame($expected, $a + $b);
}

public static function additionProvider(): array {
    return [
        'adding zeros'  => [0, 0, 0],
        'zero plus one' => [0, 1, 1],
    ];
}
```

**Teamcity:**
```
testSuiteStarted name='testAdd'
testStarted name='testAdd with data set "adding zeros"'
testStarted name='testAdd with data set "zero plus one"'
testSuiteFinished name='testAdd'
```

**AST 解析：✅** — return array，key 是 string literal。

---

### 2. `#[DataProvider]` + return array + numeric keys ✅

```php
public static function additionProvider(): array {
    return [
        [0, 0, 0],
        [0, 1, 1],
    ];
}
```

**Teamcity:**
```
testStarted name='testAdd with data set #0'
testStarted name='testAdd with data set #1'
```

**AST 解析：✅** — 算 index。

---

### 3. `#[DataProvider]` + return array + mixed keys ✅

```php
public static function additionProvider(): array {
    return [
        '"foo-bar_%$' => [0, 0, 0],
        [0, 1, 1],
        [1, 0, 2],
    ];
}
```

**Teamcity (PHPUnit 9):**
```
testStarted name='addition_provider with data set #2'   ← [1,0,2] 失敗的排最前
testStarted name='addition_provider with data set #0'   ← [0,1,1]
testStarted name='addition_provider with data set #1'   ← 沒有 #1，因為 "foo-bar_%$" 佔了
```

**Teamcity (PHPUnit 10+):**
```
testStarted name='addition_provider with data set #1'
testStarted name='addition_provider with data set ""foo-bar_%$"'
testStarted name='addition_provider with data set #0'
```

**AST 解析：✅** — mixed keys，named 用 string，其餘算 index。

---

### 4. `#[DataProvider]` + Generator yield + named keys ✅

```php
public static function additionProvider(): Generator {
    yield 'first'  => [1];
    yield 'second' => [2];
}
```

**Teamcity:**
```
testStarted name='testAdd with data set "first"'
testStarted name='testAdd with data set "second"'
```

**AST 解析：✅** — 用方法裡先前指定的變數求出 key。

| yield key 類型 | 頂層 yield | 迴圈內 yield | 範例 |
|---------------|:----------:|:----------:|------|
| string literal | ✅ | ✅ | `yield 'foo' => [1]` |
| variable | ✅ | ✅ | `yield $v => [$v]`（需 body 中有賦值） |
| interpolated string | ✅ | ✅ | `yield "case $i" => [$i]` |
| concatenation (`.`) | ✅ | ✅ | `yield $v . '_test' => [$v]` |
| ternary | ✅ | ✅ | `yield ($i > 0 ? "pos" : "zero") => [$i]` |
| `strtoupper` / `strtolower` / `ucfirst` / `lcfirst` | ✅ | ✅ | `yield strtoupper($v) => [...]` |
| `sprintf` | ✅ | ✅ | `yield sprintf('case_%d', $i) => [...]` |
| `implode` / `join` | ✅ | ✅ | `yield implode('-', [$a, $b]) => [...]` |
| `str_repeat` / `substr` | ✅ | ✅ | `yield str_repeat('ab', 3) => [...]` |
| `trim` / `ltrim` / `rtrim` | ✅ | ✅ | `yield trim(' hello ') => [...]` |
| `str_replace` | ✅ | ✅ | `yield str_replace('_', '-', 'foo_bar') => [...]` |
| method call | ❌ | ❌ | `yield $obj->getName() => [...]` |

> 迴圈內外的 key 都由 `evaluate()` 求值。求不出來時，迴圈外改用編號；迴圈內則整個 provider 的 data set 交給 Teamcity 補。

---

### 5. `#[DataProvider]` + Generator yield + no keys ✅

```php
public static function additionProvider(): Generator {
    yield [0, 0, 0];
    yield [0, 1, 1];
}
```

**Teamcity:**
```
testStarted name='testAdd with data set #0'
testStarted name='testAdd with data set #1'
```

**AST 解析：✅** — 算 index。

---

### 6. `#[DataProvider]` + loop / 動態生成 ⚠️

```php
public static function rangeProvider(): Generator {
    for ($i = 0; $i < 100; $i++) {
        yield "case $i" => [$i];
    }
}
```

**Teamcity:**
```
testStarted name='testRange with data set "case 0"'
testStarted name='testRange with data set "case 1"'
... (共 100 個)
```

**支援的迴圈模式：**

```php
// ✅ for loop + yield
for ($i = 0; $i < 3; $i++) { yield "case $i" => [$i]; }

// ✅ foreach + array literal
foreach (['a', 'b'] as $v) { yield $v => [$v]; }

// ✅ foreach + class constant
foreach (self::CASES as $v) { yield $v => [$v]; }

// ✅ foreach + range()
foreach (range(1, 3) as $i) { yield "case $i" => [$i]; }

// ✅ while loop（僅 $i++ / $i-- 遞增遞減）
$i = 0; while ($i < 3) { yield "item $i" => [$i]; $i++; }

// ✅ while loop + break
$i = 0; while ($i < 10) { if ($i >= 3) { break; } yield "item $i" => [$i]; $i++; }

// ✅ while loop + continue
$i = 0; while ($i < 5) { $i++; if ($i % 2 === 0) { continue; } yield "item $i" => [$i]; }

// ✅ 巢狀迴圈
foreach (['a', 'b'] as $x) {
    foreach ([1, 2] as $y) { yield "$x$y" => [$x, $y]; }
}
```

**不支援（靠 Teamcity 補）：**

```php
// ❌ 動態迭代源
foreach ($this->getItems() as $v) { yield $v => [$v]; }

// ❌ 複雜 while 條件
while ($iterator->hasNext()) { yield $iterator->current(); }

// ✅ 複合遞增（$i += N、$i -= N，包含變數 step）
$i = 0; while ($i < 10) { yield "item $i" => [$i]; $i += 2; }
$step = 3; $i = 0; while ($i < 9) { yield "item $i" => [$i]; $i += $step; }
```

**各迴圈類型限制：**

| 迴圈 | 限制 |
|------|------|
| `for` | 單一變數，起始值是數字；condition 為 `$var op value`（`<`、`<=`、`>`、`>=`、`!=`），value 可以是變數；update 為 `$var++` 或 `$var--` |
| `foreach` | array literal、存放 array 的變數、class constant（`self::CONST`、`static::CONST`）或 `range(start, end[, step])`；支援 `$key => $value`；不支援 method call |
| `while` | condition 為 `$var op value`；body 可用 `$var++`、`$var--`、`$var += N`、`$var -= N` 或指定值改變變數；不支援 `do … while` |
| 巢狀 | `for`、`foreach`、`while` 任意組合；迴圈共用方法的變數 |
| `if` / `else`、`break`、`continue` | condition 能求值時支援 |
| `yield from` | 支援 array literal；不支援 method call |
| 安全上限 | 展開約 1,000 次後停止（`MAX_ITERATIONS`） |

---

### 7. `#[DataProvider]` + method call / 表達式 ⚠️

```php
public static function provider(): array {
    return array_map(fn($v) => [$v], self::VALUES);
}
```

```php
public static function provider(): array {
    return self::baseData() + self::extraData();
}
```

**Teamcity:** 取決於執行結果，可能是 named 或 indexed。

| 函式呼叫 | 支援 | 解析方式 | 範例 |
|---------|:----:|---------|------|
| `array_map(fn, source)` | ✅ | 計算第二參數長度，產出 `#0`, `#1`, ...；source 可為 array literal、`range()`、class constant | `return array_map(fn($x) => [$x], range(0, 2))` |
| `array_combine(keys, values)` | ✅ | 取第一參數作為 label；keys 可為 array literal、`range()`、class constant | `return array_combine(['foo', 'bar'], [[1], [2]])` |
| `range(start, end)` | ✅ | 作為 foreach 迭代源（見 #6） | `foreach (range(1, 3) as $i)` |
| 自定義 method call | ❌ | — | `return self::baseData() + self::extraData()` |
| 鏈式呼叫 | ❌ | — | `return collect([...])->map(...)->toArray()` |

> **注意**：`array_map` 和 `array_combine` 的參數可為 array literal、`range()` 呼叫、或 class constant（`self::CONST`）。動態來源如 method call 或鏈式呼叫無法解析。

---

### 8. `#[DataProviderExternal(Class, 'method')]` ✅

```php
#[DataProviderExternal(ExternalData::class, 'provider')]
public function testAdd(int $a, int $b, int $expected): void { ... }

// 在另一個檔案
final class ExternalData {
    public static function provider(): array {
        return ['adding zeros' => [0, 0, 0]];
    }
}
```

**Teamcity:**
```
testStarted name='testAdd with data set "adding zeros"'
```

**AST 解析：✅** — `TestIndex` 透過 Composer 的 PSR-4 autoload 或測試檔裡的 `require` 找到 class，再從 class 本身、trait 或父類別讀取 method。`@dataProvider Class::method` 的處理方式相同。

- 資料依 attribute 的順序排列，沒有名稱的資料在所有 provider 之間連續編號。
- 有 provider 讀不出來時，後面沒有名稱的資料不會列出，因為無法得知編號，靠 Teamcity 執行後補。
- `TestParser` 單獨使用時只讀一個檔案，所以只列出該檔案內 provider 的資料。

---

### 9. `#[TestWith]` — numeric ✅

```php
#[TestWith([0, 0, 0])]
#[TestWith([0, 1, 1])]
#[TestWith([1, 0, 1])]
public function testAdd(int $a, int $b, int $expected): void { ... }
```

**Teamcity:**
```
testStarted name='testAdd with data set #0'
testStarted name='testAdd with data set #1'
testStarted name='testAdd with data set #2'
```

**AST 解析：✅** — 資料直接在 attribute 裡，算 index。

---

### 10. `#[TestWith]` — with dataset name ✅

```php
#[TestWith([0, 0, 0], 'adding zeros')]
#[TestWith([0, 1, 1], 'zero plus one')]
public function testAdd(int $a, int $b, int $expected): void { ... }
```

**Teamcity:**
```
testStarted name='testAdd with data set "adding zeros"'
testStarted name='testAdd with data set "zero plus one"'
```

**AST 解析：✅** — 第二參數是 string literal。

---

### 11. `#[TestWithJson]` ✅

```php
#[TestWithJson('[0, 0, 0]')]
#[TestWithJson('[0, 1, 1]')]
public function testAdd(int $a, int $b, int $expected): void { ... }
```

**Teamcity:**
```
testStarted name='testAdd with data set #0'
testStarted name='testAdd with data set #1'
```

**AST 解析：✅** — JSON string literal，算 index。

---

### 12. `@dataProvider` — legacy annotation ⚠️

```php
/**
 * @dataProvider additionProvider
 */
public function testAdd(int $a, int $b, int $expected): void { ... }
```

**Teamcity:** 同 pattern 1-7，取決於 provider method 的寫法。

**AST 解析：** 同 #1-7，差別只在宣告方式（docblock vs attribute），受相同限制。PHPUnit 12 移除此 annotation。

---

### 13. 多個 DataProvider ✅

```php
#[DataProvider('providerA')]
#[DataProvider('providerB')]
public function testAdd(int $a, int $b, int $expected): void { ... }

public static function providerA(): array {
    return ['a1' => [0, 0, 0]];
}
public static function providerB(): array {
    return ['b1' => [1, 1, 2]];
}
```

**Teamcity:**
```
testStarted name='testAdd with data set "a1"'
testStarted name='testAdd with data set "b1"'
```

**AST 解析：✅** — 每個 provider 獨立解析後合併。若任一 provider 不可解析，該 provider 部分靠 Teamcity 補。

---

## Pest Patterns

### 14. `->with([...])` — no keys（string values）✅

```php
it('has emails', function (string $email) {
    expect($email)->not->toBeEmpty();
})->with(['enunomaduro@gmail.com', 'other@example.com']);
```

**Teamcity (Pest v1):**
```
testStarted name='it has emails with data set #0'
testStarted name='it has emails with data set #1'
```

**Teamcity (Pest v2+):**
```
testStarted name='it has emails with data set "(|'enunomaduro@gmail.com|')"'
testStarted name='it has emails with data set "(|'other@example.com|')"'
```

注意：Pest v2+ 用 `|'` 轉義單引號，值本身成為 dataset name。

**AST 解析：✅** — 每一列以值命名，和 Pest v2+ 相同。

---

### 15. `->with([...])` — named keys ✅

```php
it('has emails', function (string $email) {
    expect($email)->not->toBeEmpty();
})->with([
    'james'  => 'james@laravel.com',
    'taylor' => 'taylor@laravel.com',
]);
```

**Teamcity (Pest v1):**
```
testStarted name='it has emails with data set "james"'
testStarted name='it has emails with data set "taylor"'
```

**Teamcity (Pest v2+):**
```
testStarted name='it has emails with data set "dataset "james""'
testStarted name='it has emails with data set "dataset "taylor""'
```

**AST 解析：✅** — string literal keys。

---

### 16. `->with([...])` — tuples ✅

```php
it('has users', function (string $name, string $email) {
    // ...
})->with([
    ['Nuno', 'enunomaduro@gmail.com'],
    ['Other', 'other@example.com'],
]);
```

**Teamcity (Pest v1):**
```
testStarted name='it has users with data set #0'
testStarted name='it has users with data set #1'
```

**Teamcity (Pest v2+):**
```
testStarted name='it has users with data set "(|'Nuno|', |'enunomaduro@gmail.com|')"'
testStarted name='it has users with data set "(|'Other|', |'other@example.com|')"'
```

**AST 解析：✅** — 每一列以各個值命名，和 Pest v2+ 相同。

---

### 17. `->with('name')` — shared dataset ❌

```php
// tests/Datasets/Emails.php
dataset('emails', ['a@b.com', 'b@b.com']);

// tests/Unit/ExampleTest.php
it('has emails', function (string $email) {
    expect($email)->not->toBeEmpty();
})->with('emails');
```

**Teamcity:** 取決於 dataset 定義的內容。

**AST 解析：❌** — 需要跨檔找到 `dataset('emails', ...)` 定義並解析。目前未實作，靠 Teamcity 補。

---

### 18. `->with(function(){})` — anonymous function ⚠️

```php
// ✅ 支援：規則與 provider 方法相同
it('works', function (int $a, int $b, int $expected) {
    expect($a + $b)->toBe($expected);
})->with(function () {
    yield 'one' => [1, 0, 1];
    yield 'two' => [0, 1, 1];
});

// ✅ 支援：closure 內含迴圈
->with(function () {
    for ($i = 0; $i < 3; $i++) { yield "case $i" => [$i]; }
})

// ❌ 不支援：closure 內含動態邏輯
->with(function () {
    foreach (User::all() as $user) { yield $user->name => [$user]; }
})
```

**Teamcity:**
```
testStarted name='it works with data set "dataset "one""'
testStarted name='it works with data set "dataset "two""'
```

**AST 解析：⚠️** — body 的求值方式和 provider 方法相同，限制同 #4-7。最外層沒有 key 的 `yield` 由 Teamcity 補。

---

### 19. `->with(fn() => ...)` — arrow function ⚠️

```php
// ✅ 支援：range() 呼叫
it('works', function (int $i) {
    expect($i)->toBeInt();
})->with(fn(): array => range(1, 99));

// ✅ 支援：array literal
it('works', function (string $v) {
    expect($v)->not->toBeEmpty();
})->with(fn() => ['a', 'b', 'c']);

// ❌ 不支援：動態表達式
it('works', function ($user) {
    // ...
})->with(fn() => User::all());
```

**Teamcity:**
```
testStarted name='it works with data set "(1)"'
... (共 99 個)
```

**AST 解析：⚠️** — body 可以是 array literal、`range()`，或 `evaluate()` 能求出 array 的其他寫法；其餘由 Teamcity 補。

---

### 20. `->with([fn() => ...])` — bound dataset N/A

```php
it('generates name', function (User $user) {
    expect($user->full_name)->toBe("{$user->first_name} {$user->last_name}");
})->with([
    fn() => User::factory()->create(['first_name' => 'Nuno']),
    fn() => User::factory()->create(['first_name' => 'Luke']),
]);
```

**Teamcity (Pest v1):**
```
testStarted name='it generates name with data set #0'
testStarted name='it generates name with data set #1'
```

**Teamcity (Pest v2+):**
```
testStarted name='it generates name with data set "(Closure Object ()) #1"'
testStarted name='it generates name with data set "(Closure Object ()) #2"'
```

**AST 解析：N/A** — Pest v2+ 以 closure 物件本身的輸出命名，不是它的值；名稱由實際執行取得。

---

### 21. `->with()->with()` — combined（笛卡爾積）✅

```php
it('business closed', function (string $business, string $day) {
    // ...
})->with(['Office', 'Bank', 'School'])
  ->with(['Saturday', 'Sunday']);
```

**Teamcity (Pest v2+):**
```
testStarted name='it business closed with data set "(|'Office|') / (|'Saturday|')"'
testStarted name='it business closed with data set "(|'Office|') / (|'Sunday|')"'
testStarted name='it business closed with data set "(|'Bank|') / (|'Saturday|')"'
testStarted name='it business closed with data set "(|'Bank|') / (|'Sunday|')"'
testStarted name='it business closed with data set "(|'School|') / (|'Saturday|')"'
testStarted name='it business closed with data set "(|'School|') / (|'Sunday|')"'
```

**AST 解析：✅** — 兩邊都是 literal array，計算笛卡爾積。若任一邊不可解析，則整個 combined dataset 靠 Teamcity 補。

---

## Teamcity 執行後補漏

所有 AST 無法靜態解析的 pattern，都能在第一次執行後透過 Teamcity 輸出動態補上 dataset 子節點。

| 元件 | 說明 |
|------|------|
| `DatasetNaming`（phpunit） | 把回報的名稱拆成測試與 data set |
| `TestIndex.addDatasetChild`（phpunit） | 靜態分析沒列出的 data set，補到它的測試底下 |
| `DatasetCollector`（language server） | 把每個開始執行的測試交給 `TestIndex`，並在結果之前先通知新的 data set |
| `TestTree.addDataset`（extension） | 顯示通知過來的 data set |

### 補漏流程

1. 使用者開啟檔案 → AST 靜態解析產出已知的 dataset 子節點
2. 使用者執行測試 → Teamcity 輸出中出現 `with data set` 的 test name
3. `DatasetCollector` 把 `TestIndex` 缺少的 data set 補上去，再由 extension 顯示
4. 下次開啟檔案時仍走 AST 靜態解析（Teamcity 補漏不持久化，每次執行後重建）

---

## 待辦

- [ ] **#17 Pest shared dataset** — 需跨檔找到 `dataset('name', ...)` 定義並解析，改動較大
