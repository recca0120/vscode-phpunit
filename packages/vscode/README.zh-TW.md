# PHPUnit & Pest Test Explorer for VS Code

[![Version](https://vsmarketplacebadges.dev/version/recca0120.vscode-phpunit.svg)](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
[![Installs](https://vsmarketplacebadges.dev/installs/recca0120.vscode-phpunit.svg)](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
[![License](https://img.shields.io/github/license/recca0120/vscode-phpunit.svg?style=flat-square)](LICENSE.md)

[English](https://github.com/recca0120/vscode-phpunit/blob/main/packages/vscode/README.md)

在 VS Code 中使用原生 Test Explorer UI 直接執行 [PHPUnit](https://phpunit.de/) 和 [Pest](https://pestphp.com/) 測試。

![PHPUnit](https://raw.githubusercontent.com/recca0120/vscode-phpunit/main/packages/vscode/img/phpunit.gif)

## 快速開始

1. 從 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit) 安裝擴充套件
2. 開啟包含 `phpunit.xml` 或 `phpunit.xml.dist` 的 PHP 專案
3. 測試會自動出現在 Test Explorer 側邊欄 — 點擊即可執行

> PHPUnit 和 Pest 會從 `vendor/bin` 自動偵測，大多數專案不需要任何設定。
>
> 需要 VS Code 1.93 以上。

## 功能

- **Test Explorer 整合** — 從側邊欄探索、執行和除錯測試
- **PHPUnit 7 – 13 & Pest 1 – 5** — 廣泛的版本支援
- **自動偵測執行檔** — 讀取 `composer.json`，Pest 專案自動使用 `vendor/bin/pest`；Pest 拒絕 PHPUnit 執行檔時，會詢問是否把 `phpunit.phpunit` 改成它
- **自動重新載入** — `phpunit.xml`（或 `-c` 指定的檔案）、`composer.json`、`composer.lock` 變更時自動重新載入所有測試
- **獨立的語言伺服器** — 分析與執行測試都在自己的程序裡，不佔用 VS Code 所有擴充套件共用的程序；意外停止時會重新啟動
- **繼承的測試** — 類別從 abstract 父類別與 trait 繼承的測試會列在它底下，父類別或 trait 變更時跟著更新
- **未存檔的編輯** — 在開啟中的測試檔裡打的測試，存檔前就會出現
- **彩色輸出** — 語法高亮的結果，內嵌 PHP 原始碼片段
- **可點擊的堆疊追蹤** — 從錯誤輸出直接跳到對應的檔案和行號
- **遠端環境** — 透過自訂命令支援 Docker、SSH、Laravel Sail、DDEV
- **多工作區 Docker** — 多個工作區資料夾共用單一容器
- **平行執行** — 支援 ParaTest 與 Pest `--parallel`
- **Xdebug 除錯** — 一鍵啟動逐步除錯
- **持續執行** — 檔案變更時自動執行測試
- **錯誤與失敗** — 丟出例外顯示為錯誤（error），斷言失敗顯示為失敗（failure）
- **程式碼覆蓋率** — **Run with Coverage** 顯示每一行與每個方法的覆蓋率（需要 Xdebug）
- **結果過期** — 修改測試檔後，它上次的結果會標示為過期
- **設定檔錯誤** — 格式錯誤的 `phpunit.xml` 會顯示檔案與行號，修正前不列出它的測試
- **說明無法啟動的原因** — 測試無法啟動時（找不到 PHP 或 PHPUnit、Docker 或容器沒有執行、對應的路徑不存在），對話框會說明原因，並可開啟要檢查的設定
- **Pest `->only()`** — 因 `->only()` 而沒有執行的測試顯示為略過
- **從 Test Explorer 開設定** — run profile 的齒輪會開啟本擴充套件的設定；多工作區時，每個資料夾重新載入測試期間會顯示忙碌狀態
- **英文與繁體中文** — 命令、設定與對話框會跟隨 VS Code 的顯示語言

![Pest](https://raw.githubusercontent.com/recca0120/vscode-phpunit/main/packages/vscode/img/pest.png)

## 設定

加入 `.vscode/settings.json`。所有設定使用 `phpunit.*` 前綴。

```jsonc
{
  // PHP 執行檔路徑（預設："php"）
  "phpunit.php": "php",

  // PHPUnit 或 Pest 執行檔路徑
  // 從 composer.json 自動偵測：如果 pestphp/pest 是依賴則使用 "vendor/bin/pest"，
  // 否則預設為 "vendor/bin/phpunit"。僅在自動偵測不足時才需設定。
  "phpunit.phpunit": "vendor/bin/phpunit",

  // 自訂命令範本
  // 變數：${php}, ${phpargs}, ${phpunit}, ${phpunitargs}, ${cwd}
  //   ${workspaceFolder}         — 工作區資料夾的絕對路徑
  //   ${workspaceFolderBasename} — 僅資料夾名稱（例如 "myproject"）
  //   ${userHome}                — 使用者家目錄
  //   ${pathSeparator}           — 作業系統路徑分隔符號（"/" 或 "\"）
  "phpunit.command": "\"${php}\" ${phpargs} \"${phpunit}\" ${phpunitargs}",

  // 傳遞給 PHPUnit 的額外參數，例如 ["--configuration", "tests/phpunit.xml"]
  "phpunit.args": [],

  // 遠端環境的路徑對應 { "本地路徑": "遠端路徑" }
  "phpunit.paths": {},

  // 執行前設定的環境變數
  "phpunit.environment": {},

  // 執行測試前儲存所有開啟的檔案（預設：false）
  "phpunit.saveBeforeTest": false,

  // 輸出格式預設："collision"（逐條詳細顯示）、"progress"（點進度模式）或 "pretty"（逐條無圖示）
  "phpunit.output.preset": "collision",

  // 覆寫預設的個別格式欄位（詳見 phpunit 套件文件）
  "phpunit.output.format": {},

  // 每次執行前清除除錯輸出頻道（預設：true）
  "phpunit.clearDebugOutputOnRun": true,

  // 控制 Test Results 面板何時自動開啟（VS Code 內建設定）：
  // - "openOnTestStart"    — 測試開始時開啟
  // - "openOnTestFailure"  — 只在測試失敗時開啟（適合查看 dd() 輸出）
  // - "neverOpen"          — 永不自動開啟
  // "testing.openTesting": "openOnTestFailure"

  // 除錯用的 launch.json 設定名稱
  "phpunit.debuggerConfig": "",

  // 除錯用的 Xdebug 連接埠。0（預設）使用 debuggerConfig 那個 launch 設定的 port，
  // 沒設 debuggerConfig 時使用一個空閒的 port
  "phpunit.xdebugPort": 0
}
```

## 設定範例

### 本機

大多數本機專案不需要任何設定。若要使用不同的測試執行器：

```jsonc
// Pest
{ "phpunit.phpunit": "vendor/bin/pest" }

// Laravel Artisan
{ "phpunit.phpunit": "artisan test" }

// ParaTest（平行執行）
{ "phpunit.phpunit": "vendor/bin/paratest" }

// Pest 平行執行
{ "phpunit.args": ["--parallel"] }
```

### `phpunit.xml` 在子資料夾

如果 `phpunit.xml` 不在工作區根目錄，用 `--configuration` 指定它：

```jsonc
{
  "phpunit.args": ["--configuration", "tests/phpunit.xml"]
}
```

PHPUnit 會在那個 `phpunit.xml` 所在的資料夾執行，所以 bootstrap 檔與測試裡的相對路徑都從那裡開始算，不需要自己 `cd`。

### Docker

在 Docker 容器內執行測試時，需要設定兩項：

1. **`phpunit.command`** — 告訴擴充套件如何在容器內執行命令
2. **`phpunit.paths`** — 將本機檔案路徑對應到容器路徑，讓擴充套件能定位測試檔案和解析錯誤輸出

> **重要：** `${workspaceFolder}` 在 macOS 或 WSL 上可能無法正確解析。如果遇到路徑問題，請替換為實際的絕對路徑（例如 `/home/user/myproject`）。

**`docker exec`（既有容器）：**

```jsonc
{
  "phpunit.command": "docker exec -t my_container /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

**`docker run`（暫時容器）：**

```jsonc
{
  "phpunit.command": "docker run --rm -t -v ${PWD}:/app -w /app php:latest ${php} ${phpargs} ${phpunit} ${phpunitargs}",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

**Docker Compose：**

```jsonc
{
  "phpunit.command": "docker compose exec -t app /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

如果 `docker-compose.yml` 不在工作區根目錄，使用 `-f` 旗標：

```jsonc
{
  "phpunit.command": "docker compose -f /path/to/docker-compose.yml exec -t app /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\""
}
```

若要在測試前先啟動容器，用 `&&` 或 `;` 把命令接起來：

```jsonc
{
  "phpunit.command": "docker compose up -d app && docker compose exec -t app ${php} ${phpargs} ${phpunit} ${phpunitargs}"
}
```

### Docker 多工作區

在[多根工作區](https://code.visualstudio.com/docs/editor/multi-root-workspaces)中使用單一共用 Docker 容器時，使用 `${workspaceFolderBasename}` 為每個資料夾切換目錄：

```jsonc
// .code-workspace 設定
{
  "folders": [
    { "path": "./project-a" },
    { "path": "./project-b" }
  ],
  "settings": {
    "phpunit.command": "docker exec -t vscode-phpunit /bin/sh -c \"cd /${workspaceFolderBasename} && ${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
    "phpunit.paths": {
      "${workspaceFolder}": "/${workspaceFolderBasename}"
    }
  }
}
```

每個專案資料夾在容器中以其基本名稱分別掛載：

```yaml
# docker-compose.yml
services:
  vscode-phpunit:
    # ...
    volumes:
      - ./project-a:/project-a
      - ./project-b:/project-b
```

命令 `cd /${workspaceFolderBasename}` 會在執行測試前切換到正確的目錄。每個資料夾應有自己的 `phpunit.xml` — 擴充套件會自動偵測。**請勿**在工作區層級設定 `--configuration` 搭配容器內的絕對路徑（例如 `--configuration=/project-a/phpunit.xml`），這會導致每個資料夾載入相同的設定並出現重複的測試。

### Laravel Sail

```jsonc
{
  "phpunit.command": "docker compose exec -u sail laravel.test ${php} ${phpargs} ${phpunit} ${phpunitargs}",
  "phpunit.phpunit": "artisan test",
  "phpunit.paths": {
    "${workspaceFolder}": "/var/www/html"
  }
}
```

### SSH

```jsonc
{
  "phpunit.command": "ssh user@host \"cd /app; ${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

### DDEV

```jsonc
{
  "phpunit.command": "ddev exec ${php} ${phpargs} ${phpunit} ${phpunitargs}"
}
```

### WSL + Docker

從 WSL 工作區使用 Docker 時，使用完整的 WSL 路徑作為本機路徑的鍵：

```jsonc
{
  "phpunit.command": "docker exec -t my_container /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "//wsl.localhost/Ubuntu/var/www/myproject": "/var/www/myproject"
  }
}
```

## 使用 Xdebug 除錯

1. 在 `.vscode/launch.json` 加入啟動設定：

    ```jsonc
    {
      "name": "Listen for Xdebug",
      "type": "php",
      "request": "launch",
      "port": 9003,
      "pathMappings": {
        "/app": "${workspaceFolder}"
      }
    }
    ```

2. 在設定中指定設定名稱：

    ```jsonc
    {
      "phpunit.debuggerConfig": "Listen for Xdebug"
    }
    ```

3. 在 Test Explorer 中點擊 **Debug Test** 按鈕。

那個 launch 設定的 port（上例的 9003）會傳給 Xdebug，除非有設定 `phpunit.xdebugPort`。

**在 Docker 中使用 `xdebug.start_with_request=trigger`：**

```jsonc
{
  "phpunit.command": "docker compose exec -e XDEBUG_TRIGGER=VSCODE app bash -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.debuggerConfig": "Listen for Xdebug"
}
```

**中斷點沒有觸發？** 請檢查：
- Xdebug 已設定 `xdebug.mode=debug` 和 `xdebug.start_with_request=yes`（或 `trigger`）
- `phpunit.debuggerConfig` 與 `launch.json` 中的**名稱完全一致**
- `launch.json` 中的 `pathMappings` 正確對應容器路徑到本機路徑
- Xdebug 連接埠未被防火牆阻擋

## 程式碼覆蓋率

在 Test Explorer 點擊 **Run with Coverage**。擴充套件會以 Xdebug 的 coverage 模式執行 PHPUnit（`XDEBUG_MODE=coverage`、`--coverage-clover`），所以需要安裝 Xdebug；要量測哪些檔案，取自 `phpunit.xml` 的 `<source>`（PHPUnit 10+）或 `<coverage>`（PHPUnit 9）。Test Coverage 檢視與編輯器邊欄會顯示每一行的覆蓋率，每個方法也會列出是否執行過。

## 命令

| 命令 | 說明 | 快捷鍵 |
|---|---|---|
| `phpunit.reload` | 重新載入測試 | — |
| `phpunit.run-all` | 執行所有測試 | `Cmd+T Cmd+S` |
| `phpunit.run-file` | 執行目前檔案的測試 | `Cmd+T Cmd+F` |
| `phpunit.run-test-at-cursor` | 執行游標所在的測試 | `Cmd+T Cmd+T` |
| `phpunit.run-by-group` | 依群組執行測試 | — |
| `phpunit.rerun` | 重新執行上次的測試 | `Cmd+T Cmd+L` |

### 快捷鍵技巧

使用 VS Code 的 `runCommands` 將開啟 Test Results 面板與執行測試合併為單一快捷鍵：

```jsonc
// .vscode/keybindings.json
[
  {
    "key": "cmd+k cmd+r",
    "command": "runCommands",
    "args": {
      "commands": [
        "testing.showMostRecentOutput",
        "phpunit.run-test-at-cursor"
      ]
    }
  },
  {
    "key": "cmd+k cmd+p",
    "command": "runCommands",
    "args": {
      "commands": [
        "testing.showMostRecentOutput",
        "phpunit.rerun"
      ]
    }
  },
  {
    "key": "cmd+k cmd+f",
    "command": "runCommands",
    "args": {
      "commands": [
        "testing.showMostRecentOutput",
        "phpunit.run-file"
      ]
    }
  }
]
```

## 疑難排解

測試無法啟動時，對話框會指出原因：**開啟設定**會前往要檢查的設定，**顯示輸出**會顯示完整輸出。

其他情況，先看擴充套件執行了什麼命令：執行所有測試，開啟 **View → Output**，選擇 **PHPUnit Debug**。第一行就是完整的命令，在 `phpunit.xml` 所在的資料夾用終端機執行它。如果在終端機也失敗，問題就在設定或環境。

如果 Test Explorer 裡缺少測試，在同一個畫面選擇 **PHPUnit Language Server**：尋找測試時發生的錯誤會寫在那裡。

<details>
<summary><code>${workspaceFolder}</code> 解析為 <code>/</code></summary>

在某些系統（macOS、WSL）上，`${workspaceFolder}` 可能無法正確解析。在 `phpunit.paths` 中使用實際的絕對路徑替代：

```jsonc
{
  "phpunit.paths": {
    "/home/user/myproject": "/app"
  }
}
```
</details>

<details>
<summary><code>spawn ${php} ENOENT</code></summary>

通常是其他擴充套件（例如 [DEVSENSE PHP Tools](https://marketplace.visualstudio.com/items?itemName=DEVSENSE.phptools-vscode)）將 `${php}` 作為字面變數注入。修正方式：

```jsonc
{
  "phpunit.command": ""
}
```

如果問題仍存在，先停用衝突的 PHP 擴充套件，再重新啟用 **PHPUnit Test Explorer**。
</details>

<details>
<summary>包含空格的路徑導致錯誤</summary>

確保 `phpunit.command` 範本中的變數有加引號（這是預設值）：

```jsonc
{
  "phpunit.command": "\"${php}\" ${phpargs} \"${phpunit}\" ${phpunitargs}"
}
```
</details>

<details>
<summary>Test Results 面板不會自動開啟</summary>

VS Code 預設不會自動開啟 Test Results 面板。若要在測試失敗時自動開啟（適合查看 `dd()` 輸出或錯誤訊息）：

```jsonc
{
  "testing.openTesting": "openOnTestFailure"
}
```

其他選項：`"openOnTestStart"`（測試開始時開啟）、`"neverOpen"`（永不自動開啟）。

> **注意：** `dd()` 的輸出會以原始輸出的形式顯示在 Test Results 面板中，因為它會在產生任何結構化測試結果之前就終止 PHP 程序。
</details>

<details>
<summary>多根工作區中出現重複的測試</summary>

如果相同的測試出現在多個工作區資料夾下，請檢查 `phpunit.args` 設定。在工作區層級使用指向容器絕對路徑的 `--configuration` 旗標（例如 `--configuration=/var/www/project-a/phpunit.xml`）會導致每個資料夾載入相同的 `phpunit.xml`。

**修正：** 從 `phpunit.args` 移除 `--configuration`，讓每個資料夾自動偵測自己的 `phpunit.xml`。參見 [Docker 多工作區](#docker-多工作區) 章節了解正確設定。
</details>

## 貢獻

發現 bug？有想法？歡迎貢獻！

- [回報 bug](https://github.com/recca0120/vscode-phpunit/issues/new?template=bug_report.yml)
- [功能請求](https://github.com/recca0120/vscode-phpunit/issues/new?template=feature_request.yml)
- [開發指南](https://github.com/recca0120/vscode-phpunit)

## 授權

[MIT](LICENSE.md)
