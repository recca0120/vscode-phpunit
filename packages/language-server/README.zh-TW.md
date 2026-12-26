# phpunit-language-server

[English](README.md)

負責找出、執行與偵錯專案中 [PHPUnit](https://phpunit.de/) 和 [Pest](https://pestphp.com/) 測試的語言伺服器。它以 [`@vscode-phpunit/phpunit`](../phpunit) 為基礎，使用 [Language Server Protocol](https://microsoft.github.io/language-server-protocol/) 溝通，並為測試加上幾個自訂訊息。

目前由 VS Code 擴充套件 [PHPUnit & Pest Test Explorer](../vscode) 使用，每個視窗啟動一個伺服器。還沒有其他編輯器的 client。

## 它做什麼

- **列出測試** — 讀取每個 workspace 資料夾的 `phpunit.xml` 與 `composer.json`，並分析測試檔
- **保持更新** — 跟著檔案變更與尚未存檔的文字更新；`phpunit.xml`、`composer.json` 或 `composer.lock` 變更時重新列出全部測試
- **執行測試** — 組出命令、啟動 PHPUnit 或 Pest、即時回報每個結果，並在請求被取消時停止程序
- **補上執行時才發現的 data set** — 分析找不到的 data set，會在它的結果之前先通知
- **涵蓋率與偵錯** — 回傳一次執行的涵蓋率，以及 Xdebug 要連線的 port

## 邊界

| 套件 | 知道什麼 |
|---|---|
| `@vscode-phpunit/phpunit` | PHPUnit 與 Pest：解析 PHP 與 `phpunit.xml`、組命令、啟動程序、讀取輸出 |
| `phpunit-language-server` | 專案：何時重新分析、要監看哪些檔案、尚未存檔的文字、執行、取消、涵蓋率與偵錯 port |
| 編輯器的 client | 如何呈現：測試樹、結果、輸出、對話框、選擇測試與偵錯 session |

伺服器不能 import `vscode`，由 lint 檢查。Client 只需要 [`src/protocol.ts`](src/protocol.ts)，匯出名稱是 `phpunit-language-server/protocol`。

## 訊息

`folder` 一律是 workspace 資料夾的 URI。

### Client 送出

| 請求 | 參數 | 回應 |
|---|---|---|
| `phpunit/listFiles` | `folder`、`uris` | 檔案分析完後回傳 `null` |
| `phpunit/reload` | `folder` | 全部測試重新列出後回傳 `null` |
| `phpunit/run` | `folder`、`run`、`tests?`、`knownTestIds`、`mode?`、`launch?` | `coverage`，以及 `notRunByOnly`：因為 Pest 的 `->only()` 而沒有執行的測試 id |
| `phpunit/debugPort` | `folder`、`launch?` | `port?` |

`run` 是 client 自訂的 id，該次執行的每個回報都會帶著它。沒有 `tests` 時執行全部測試。取消這個請求就會停止執行。

### 伺服器送出

| 訊息 | 種類 | 意義 |
|---|---|---|
| `phpunit/didChangeProject` | 通知 | 資料夾的 root 與 test suite，或 `phpunit.xml` 的錯誤 |
| `phpunit/didChangeTests` | 通知 | 測試有變動的檔案，以及已經不存在的檔案 |
| `phpunit/didAddTest` | 通知 | 執行時發現的 data set，以及它所屬測試的 id |
| `phpunit/didChangeLoading` | 通知 | 資料夾是否正在列出測試 |
| `phpunit/didReportRun` | 通知 | 執行中的一個事件：命令、一行輸出、一個結果、錯誤或結束代碼 |
| `phpunit/findFiles` | 請求 | Client 回傳符合 `include` 且不符合 `exclude` 的 URI |

### 標準訊息

| 訊息 | 用途 |
|---|---|
| `workspace/configuration` | 讀取 `phpunit.args`、`command`、`environment`、`paths`、`php`、`phpunit` 與 `xdebugPort`；`null` 代表沒有設定 |
| `client/registerCapability` | 請 client 監看測試、原始碼與設定檔 |
| `workspace/didChangeWatchedFiles` | 檔案被建立、存檔或刪除 |
| `textDocument/didOpen`、`didChange`、`didClose` | 尚未存檔的文字，一律傳送全文 |
| `workspace/didChangeWorkspaceFolders` | 新增或移除資料夾 |

第一次列出由 client 發起：送出 `phpunit/reload` 列出全部測試、`phpunit/listFiles` 列出部分檔案，或是開啟檔案。

## 結構

| 檔案 | 職責 |
|---|---|
| `server.ts` | 啟動伺服器 |
| `LanguageServer.ts` | 接收訊息並轉交 |
| `Projects.ts` | 已開啟的資料夾；找出包含某個檔案的最內層資料夾 |
| `Project.ts` | 一個資料夾：設定、測試、重新載入與執行 |
| `ProjectFiles.ts` | 哪些檔案是測試、原始碼或設定檔 |
| `EditedDocuments.ts` | 尚未存檔的文字 |
| `RunExecutor.ts` | 執行一次 run 的所有命令、取消並收集涵蓋率 |
| `DatasetCollector.ts` | 補上執行時發現的 data set |
| `Editor.ts` | 伺服器送給 client 的所有內容 |
| `protocol.ts` | 上述訊息的定義 |

## 使用

這個套件沒有發佈到 npm。Extension 會把它打包成 `packages/vscode/dist/server.js`：

```bash
pnpm compile
```

## 測試

```bash
pnpm --filter phpunit-language-server test
```

測試會和記憶體中的真實伺服器溝通，並執行真實的 PHPUnit 與 Pest；`phpunit-language-server/testing` 匯出這個伺服器。`packages/vscode` 的驗收測試也使用它，所以這裡只測那邊沒有涵蓋的部分。

## 授權

[MIT](../../LICENSE.md)
