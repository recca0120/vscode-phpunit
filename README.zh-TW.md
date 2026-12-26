# vscode-phpunit

[English](README.md)

**PHPUnit & Pest Test Explorer** VS Code 擴充套件的 Monorepo。

[![Version](https://vsmarketplacebadges.dev/version/recca0120.vscode-phpunit.svg)](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
[![Installs](https://vsmarketplacebadges.dev/installs/recca0120.vscode-phpunit.svg)](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
[![License](https://img.shields.io/github/license/recca0120/vscode-phpunit.svg?style=flat-square)](LICENSE.md)

## 套件

| 套件 | 說明 |
|---|---|
| [`packages/phpunit`](packages/phpunit) | `@vscode-phpunit/phpunit` — PHPUnit/Pest 解析器、執行工具與 tree-sitter 工具。使用 **tsup** 建置（ESM）。 |
| [`packages/language-server`](packages/language-server) | `phpunit-language-server` — 語言伺服器，負責找出、執行與偵錯專案的測試。依賴 `@vscode-phpunit/phpunit`。 |
| [`packages/vscode`](packages/vscode) | VS Code 擴充套件 — PHPUnit & Pest 的 Test Explorer 整合。使用 **esbuild** 打包。顯示語言伺服器回報的內容。 |

### packages/phpunit

核心函式庫，負責解析 PHPUnit/Pest 測試檔案（透過 tree-sitter WASM，php-parser 作為備援）、建構命令列、處理測試輸出。它不知道 LSP 和 VS Code 的存在。它沒有發佈到 npm：其他套件直接從這個 workspace 以 `@vscode-phpunit/phpunit` 引用。

- **建置**：`tsup` 輸出 ESM 到 `dist/`，並複製 `tree-sitter.wasm` / `tree-sitter-php.wasm` 到 `dist/`。
- **測試**：Vitest

### packages/language-server

以 `@vscode-phpunit/phpunit` 為基礎的語言伺服器。它分析每個 workspace 資料夾的測試、在檔案變更時保持更新、執行與取消測試，並讀取涵蓋率。它不能 import `vscode`，之後其他編輯器才能使用。Extension 每個視窗啟動一個伺服器，兩者之間的訊息定義在 `src/protocol.ts`，說明在它的 [README](packages/language-server/README.zh-TW.md)。

- **建置**：由 extension 打包至 `dist/server.js`
- **測試**：Vitest，只測 extension 驗收測試沒有涵蓋的部分

### packages/vscode

VS Code 擴充套件，整合原生 Test Explorer UI。它負責選擇要執行的測試，並顯示測試與結果；分析與執行都在語言伺服器。

- **建置**：`esbuild` 打包至 `dist/extension.js` 與 `dist/server.js`，並從 `node_modules/@vscode/tree-sitter-wasm/wasm/` 複製 WASM 檔到 `dist/`。
- **測試**：Vitest — 單元測試，以及用假的 `vscode` 跑真實 PHPUnit/Pest 的驗收測試（`src/extension.*.test.ts`）— 加上在真實 VS Code 跑的 `@vscode/test-cli` e2e 測試（`tests/`）
- **打包**：`@vscode/vsce` 產出 `.vsix`

## 開發

### 前置需求

- [Node.js](https://nodejs.org/) >= 22
- [pnpm](https://pnpm.io/)

### 安裝

```bash
pnpm install
```

### 常用指令

```bash
# 編譯所有套件（phpunit tsup + extension esbuild）
pnpm compile

# 執行所有單元測試與驗收測試
pnpm test

# 執行 e2e 測試（僅 extension）
pnpm test:e2e

# Lint
pnpm lint

# 型別檢查
pnpm typecheck

# Extension 正式建置（壓縮）
pnpm package

# 產出 .vsix 檔案
cd packages/vscode && pnpm exec vsce package --no-dependencies
```

### 偵錯擴充套件

專案在 `.vscode/launch.json` 中提供啟動設定：

| 設定 | 說明 |
|---|---|
| **Run Extension (PHPUnit)** | 以本地 `phpunit-stub` 專案開啟 |
| **Run Extension (Pest)** | 以本地 `pest-stub` 專案開啟 |
| **Run Extension (Multi-Workspace)** | 開啟多資料夾工作區（本地） |
| **Run Extension (Docker Multi-Workspace)** | 開啟在 Docker 中執行的多資料夾工作區 |

#### Docker Multi-Workspace 設定

1. 啟動共用容器：

    ```bash
    cd packages/phpunit/tests/fixtures/workspaces
    docker compose up -d --build
    ```

2. 在偵錯面板選擇 **Run Extension (Docker Multi-Workspace)** 並按 `F5`。

3. 停止容器：

    ```bash
    docker compose down
    ```

## 貢獻

- [回報問題](https://github.com/recca0120/vscode-phpunit/issues/new?template=bug_report.yml)
- [功能建議](https://github.com/recca0120/vscode-phpunit/issues/new?template=feature_request.yml)
- [貢獻指南](CONTRIBUTING.md)

## 授權

[MIT](LICENSE.md)
