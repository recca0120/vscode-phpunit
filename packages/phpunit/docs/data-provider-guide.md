# Data Provider / Dataset Complete Guide

Issue: https://github.com/recca0120/vscode-phpunit/issues/297

This document consolidates all PHP DataProvider / Pest Dataset syntax references, Teamcity output formats, and the actual static analysis support status.

Strategy: **AST first + Teamcity fallback** — Static analysis covers the most common patterns (~70-80%). Teamcity output covers 100% as a fallback, dynamically adding dataset child nodes after the first test run.

**Legend**: ✅ Done | ⚠️ Partial | ❌ Not implemented | N/A Not analyzed by design (Teamcity fallback)

---

## Overview

| # | Pattern | AST Analysis | Impl | Test | Teamcity | Notes |
|---|---------|:------------:|:----:|:----:|:--------:|-------|
| 1 | `#[DataProvider]` + named array | ✅ | ✅ | ✅ | ✅ | Most common |
| 2 | `#[DataProvider]` + numeric array | ✅ | ✅ | ✅ | ✅ | |
| 3 | `#[DataProvider]` + mixed keys | ✅ | ✅ | ✅ | ✅ | |
| 4 | `#[DataProvider]` + yield named | ✅ | ✅ | ✅ | ✅ | Supports variable/interpolated/concat/ternary keys |
| 5 | `#[DataProvider]` + yield no key | ✅ | ✅ | ✅ | ✅ | |
| 6 | `#[DataProvider]` + loop/dynamic | ⚠️ | ✅ | ✅ | ✅ | Supports for/foreach/while/nested |
| 7 | `#[DataProvider]` + method call | ⚠️ | ✅ | ✅ | ✅ | array_map/array_combine support range()/array/const |
| 8 | `#[DataProviderExternal]` | ✅ | ✅ | ✅ | ✅ | Read by `TestIndex`, same limitations as #1-7 |
| 9 | `#[TestWith]` numeric | ✅ | ✅ | ✅ | ✅ | |
| 10 | `#[TestWith]` named | ✅ | ✅ | ✅ | ✅ | |
| 11 | `#[TestWithJson]` | ✅ | ✅ | ✅ | ✅ | |
| 12 | `@dataProvider` (legacy) | Same as 1-7 | ✅ | ✅ | ✅ | Removed in PHPUnit 12 |
| 13 | Multiple DataProviders | ✅ | ✅ | ✅ | ✅ | |
| 14 | Pest `->with([])` no keys | ✅ | ✅ | ✅ | ✅ | |
| 15 | Pest `->with([])` named keys | ✅ | ✅ | ✅ | ✅ | |
| 16 | Pest `->with([[]])` tuples | ✅ | ✅ | ✅ | ✅ | |
| 17 | Pest `->with('name')` shared | ❌ | ❌ | ❌ | ✅ | Requires cross-file dataset() lookup |
| 18 | Pest `->with(function(){})` | ⚠️ | ✅ | ✅ | ✅ | Same limitations as #4-7 |
| 19 | Pest `->with(fn() =>)` arrow | ⚠️ | ✅ | ✅ | ✅ | Supports range()/array literal body |
| 20 | Pest bound dataset `[fn()=>...]` | N/A | N/A | N/A | ✅ | Named after the dumped closure |
| 21 | Pest `->with()->with()` combined | ✅ | ✅ | ✅ | ✅ | Cartesian product |
| 22 | `#[DataProviderClosure]` | ✅ | ✅ | ✅ | ✅ | PHPUnit 13.1+ and PHP 8.5+, after the rows of `#[DataProvider]` |

---

## Implementation Architecture

Both PHP parsers (tree-sitter and php-parser) produce the same AST, and everything below works on that AST. Paths are relative to `src/`.

| Where | Responsibility |
|------|---------------|
| `Interpreter/Metadata/` | Reads `#[DataProvider]`, `#[TestWith]`, `#[TestWithJson]` and their docblock forms |
| `Interpreter/Resolvers/PhpUnitResolver.ts` | Finds the provider methods of a test in the same class |
| `Interpreter/Resolvers/Pest/DatasetLabelReader.ts` | Reads `->with()` and names the rows like Pest does, including combined datasets |
| `Interpreter/Expressions/evaluate.ts` | Evaluates an AST node by passing it to the expression that supports it |
| `Interpreter/Expressions/ControlFlow/BodyExecutor.ts` | Runs the statements of a method, closure or loop and collects the rows they yield |
| `Interpreter/Expressions/{Access,Callables,ControlFlow,Functions,Literals,Operators}/` | One class per kind of PHP expression |
| `Dataset/DatasetNaming.ts` | The names of data sets: `data set "name"`, `data set #0` |

To support another PHP function or expression, add a class in `Interpreter/Expressions/` and list it in `evaluate.ts`. An expression that cannot be evaluated returns `undefined`.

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

**AST analysis: ✅** — return array with string literal keys.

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

**AST analysis: ✅** — counts indices.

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
testStarted name='addition_provider with data set #2'   ← [1,0,2] failed, listed first
testStarted name='addition_provider with data set #0'   ← [0,1,1]
testStarted name='addition_provider with data set #1'   ← no #1, occupied by "foo-bar_%$"
```

**Teamcity (PHPUnit 10+):**
```
testStarted name='addition_provider with data set #1'
testStarted name='addition_provider with data set ""foo-bar_%$"'
testStarted name='addition_provider with data set #0'
```

**AST analysis: ✅** — mixed keys: named entries use string key, others get numeric index.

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

**AST analysis: ✅** — keys are evaluated with the variables assigned earlier in the method.

| yield key type | Top-level yield | In-loop yield | Example |
|---------------|:--------------:|:------------:|---------|
| string literal | ✅ | ✅ | `yield 'foo' => [1]` |
| variable | ✅ | ✅ | `yield $v => [$v]` (requires assignment in body) |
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

> Every key goes through `evaluate()`, inside and outside loops. A key that cannot be evaluated is numbered outside a loop; inside a loop the data sets of that provider are left to Teamcity.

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

**AST analysis: ✅** — counts indices.

---

### 6. `#[DataProvider]` + loop / dynamic generation ⚠️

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
... (100 total)
```

**Supported loop patterns:**

```php
// ✅ for loop + yield
for ($i = 0; $i < 3; $i++) { yield "case $i" => [$i]; }

// ✅ foreach + array literal
foreach (['a', 'b'] as $v) { yield $v => [$v]; }

// ✅ foreach + class constant
foreach (self::CASES as $v) { yield $v => [$v]; }

// ✅ foreach + range()
foreach (range(1, 3) as $i) { yield "case $i" => [$i]; }

// ✅ while loop ($i++ / $i-- only)
$i = 0; while ($i < 3) { yield "item $i" => [$i]; $i++; }

// ✅ while loop with break
$i = 0; while ($i < 10) { if ($i >= 3) { break; } yield "item $i" => [$i]; $i++; }

// ✅ while loop with continue
$i = 0; while ($i < 5) { $i++; if ($i % 2 === 0) { continue; } yield "item $i" => [$i]; }

// ✅ nested loops
foreach (['a', 'b'] as $x) {
    foreach ([1, 2] as $y) { yield "$x$y" => [$x, $y]; }
}
```

**Not supported (Teamcity fallback):**

```php
// ❌ dynamic iterable source
foreach ($this->getItems() as $v) { yield $v => [$v]; }

// ❌ complex while condition
while ($iterator->hasNext()) { yield $iterator->current(); }

// ✅ compound increment ($i += N, $i -= N, including variable step)
$i = 0; while ($i < 10) { yield "item $i" => [$i]; $i += 2; }
$step = 3; $i = 0; while ($i < 9) { yield "item $i" => [$i]; $i += $step; }
```

**Loop type constraints:**

| Loop | Constraints |
|------|------------|
| `for` | one variable that starts at a number; condition `$var op value` (`<`, `<=`, `>`, `>=`, `!=`), where the value can be a variable; update `$var++` or `$var--` |
| `foreach` | an array literal, a variable that holds one, a class constant (`self::CONST`, `static::CONST`) or `range(start, end[, step])`; `$key => $value` is supported; a method call is not |
| `while` | condition `$var op value`; the body may change the variable with `$var++`, `$var--`, `$var += N`, `$var -= N` or an assignment; `do … while` is not supported |
| nested | any combination of `for`, `foreach` and `while`; loops share the variables of the method |
| `if` / `else`, `break`, `continue` | supported when the condition can be evaluated |
| `yield from` | an array literal; a method call is not supported |
| safety limit | unrolling stops after about 1,000 iterations (`MAX_ITERATIONS`) |

---

### 7. `#[DataProvider]` + method call / expression ⚠️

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

**Teamcity:** depends on runtime result, may be named or indexed.

| Function call | Supported | Resolution method | Example |
|--------------|:---------:|------------------|---------|
| `array_map(fn, source)` | ✅ | Counts second argument length, produces `#0`, `#1`, ...; source can be array literal, `range()`, or class constant | `return array_map(fn($x) => [$x], range(0, 2))` |
| `array_combine(keys, values)` | ✅ | Uses first argument as labels; keys can be array literal, `range()`, or class constant | `return array_combine(['foo', 'bar'], [[1], [2]])` |
| `range(start, end)` | ✅ | As foreach iterable source (see #6) | `foreach (range(1, 3) as $i)` |
| Custom method call | ❌ | — | `return self::baseData() + self::extraData()` |
| Chained calls | ❌ | — | `return collect([...])->map(...)->toArray()` |

> **Note**: `array_map` and `array_combine` arguments can be array literals, `range()` calls, or class constants (`self::CONST`). Dynamic sources like method calls or chained expressions cannot be resolved.

---

### 8. `#[DataProviderExternal(Class, 'method')]` ✅

```php
#[DataProviderExternal(ExternalData::class, 'provider')]
public function testAdd(int $a, int $b, int $expected): void { ... }

// In another file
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

**AST analysis: ✅** — `TestIndex` finds the class through Composer's PSR-4 autoload or a `require` in the test file, then reads the method from the class, its traits or its parents. `@dataProvider Class::method` works the same way.

- Rows follow the order of the attributes, and unnamed rows are numbered across all providers.
- When a provider cannot be read, the unnamed rows after it are left out, because their numbers are unknown. Teamcity fallback.
- `TestParser` alone reads one file, so it only lists the rows of the providers in that file.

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

**AST analysis: ✅** — data is directly in the attribute, counts indices.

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

**AST analysis: ✅** — second argument is a string literal.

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

**AST analysis: ✅** — JSON string literal, counts indices.

---

### 12. `@dataProvider` — legacy annotation ⚠️

```php
/**
 * @dataProvider additionProvider
 */
public function testAdd(int $a, int $b, int $expected): void { ... }
```

**Teamcity:** same as patterns 1-7, depends on provider method implementation.

**AST analysis:** same as #1-7, the only difference is declaration method (docblock vs attribute), subject to the same limitations. Removed in PHPUnit 12.

---

### 13. Multiple DataProviders ✅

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

**AST analysis: ✅** — each provider is analyzed independently and results are merged. If any provider is unresolvable, that provider's portion falls back to Teamcity.

---

## Pest Patterns

### 14. `->with([...])` — no keys (string values) ✅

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

Note: Pest v2+ uses `|'` to escape single quotes; the value itself becomes the dataset name.

**AST analysis: ✅** — each row is named after its value, like Pest v2+ does.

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

**AST analysis: ✅** — string literal keys.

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

**AST analysis: ✅** — each row is named after its values, like Pest v2+ does.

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

**Teamcity:** depends on dataset definition content.

**AST analysis: ❌** — requires cross-file lookup of `dataset('emails', ...)` definition. Not yet implemented, Teamcity fallback.

---

### 18. `->with(function(){})` — anonymous function ⚠️

```php
// ✅ Supported: same rules as a provider method
it('works', function (int $a, int $b, int $expected) {
    expect($a + $b)->toBe($expected);
})->with(function () {
    yield 'one' => [1, 0, 1];
    yield 'two' => [0, 1, 1];
});

// ✅ Supported: closure with loop
->with(function () {
    for ($i = 0; $i < 3; $i++) { yield "case $i" => [$i]; }
})

// ❌ Not supported: closure with dynamic logic
->with(function () {
    foreach (User::all() as $user) { yield $user->name => [$user]; }
})
```

**Teamcity:**
```
testStarted name='it works with data set "dataset "one""'
testStarted name='it works with data set "dataset "two""'
```

**AST analysis: ⚠️** — the body is evaluated like a provider method, with the limits of #4-7. Rows that a top-level `yield` gives without a key are left to Teamcity.

---

### 19. `->with(fn() => ...)` — arrow function ⚠️

```php
// ✅ Supported: arrow function returning range()
it('works', function (int $i) {
    expect($i)->toBeInt();
})->with(fn(): array => range(1, 99));

// ✅ Supported: arrow function returning array literal
it('works', function (string $v) {
    expect($v)->not->toBeEmpty();
})->with(fn() => ['a', 'b', 'c']);

// ❌ Not supported: dynamic expression
it('works', function ($user) {
    // ...
})->with(fn() => User::all());
```

**Teamcity:**
```
testStarted name='it works with data set "(1)"'
... (99 total)
```

**AST analysis: ⚠️** — the body can be an array literal, `range()` or anything else `evaluate()` turns into an array. Other expressions fall back to Teamcity.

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

**AST analysis: N/A** — Pest v2+ names the rows after the dumped closure, not after its value. The names come from the test run.

---

### 21. `->with()->with()` — combined (Cartesian product) ✅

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

**AST analysis: ✅** — both sides are literal arrays, computes Cartesian product. If either side is unresolvable, the entire combined dataset falls back to Teamcity.

---

## Teamcity Post-Execution Fallback

All patterns that AST cannot statically resolve are dynamically populated with dataset child nodes from Teamcity output after the first test run.

| Component | Description |
|-----------|------------|
| `DatasetNaming` (phpunit) | Splits a reported name into the test and its data set |
| `TestIndex.addDatasetChild` (phpunit) | Adds the data set below its test when static analysis did not list it |
| `DatasetCollector` (language server) | Passes each started test to `TestIndex` and announces each new data set before its result |
| `TestTree.addDataset` (extension) | Shows the announced data set |

### Fallback Flow

1. User opens file → AST static analysis produces known dataset child nodes
2. User runs tests → Teamcity output contains test names with `with data set`
3. `DatasetCollector` adds the data sets that are missing from `TestIndex`, and the extension shows them
4. Next time the file is opened, AST static analysis runs again (Teamcity fallback is not persisted, rebuilt after each execution)

---

## Backlog

- [ ] **#17 Pest shared dataset** — requires cross-file lookup of `dataset('name', ...)` definitions, significant implementation effort
