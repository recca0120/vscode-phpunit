# PHPUnit & Pest Test Explorer for VS Code

[![Version](https://vsmarketplacebadges.dev/version/recca0120.vscode-phpunit.svg)](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
[![Installs](https://vsmarketplacebadges.dev/installs/recca0120.vscode-phpunit.svg)](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
[![License](https://img.shields.io/github/license/recca0120/vscode-phpunit.svg?style=flat-square)](LICENSE.md)

[繁體中文](https://github.com/recca0120/vscode-phpunit/blob/main/packages/vscode/README.zh-TW.md)

Run [PHPUnit](https://phpunit.de/) and [Pest](https://pestphp.com/) tests directly in VS Code using the native Test Explorer UI.

![PHPUnit](https://raw.githubusercontent.com/recca0120/vscode-phpunit/main/packages/vscode/img/phpunit.gif)

## Quick Start

1. Install the extension from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit)
2. Open a PHP project that contains a `phpunit.xml` or `phpunit.xml.dist`
3. Tests appear automatically in the Test Explorer sidebar — click to run

> PHPUnit and Pest are auto-detected from `vendor/bin`. No configuration needed in most projects.
>
> Requires VS Code 1.93 or later.

## Features

- **Test Explorer integration** — discover, run, and debug tests from the sidebar
- **PHPUnit 7 – 13 & Pest 1 – 5** — broad version support
- **Auto-detect binary** — reads `composer.json` to use `vendor/bin/pest` for Pest projects automatically, and offers to switch `phpunit.phpunit` to it when Pest refuses the PHPUnit binary
- **Auto-reload** — reloads all tests when `phpunit.xml` (or the file given with `-c`), `composer.json` or `composer.lock` changes
- **Separate language server** — tests are analyzed and run in a process of their own, not in the one VS Code shares between extensions; it is started again if it stops unexpectedly
- **Inherited tests** — tests a class gets from abstract parents and traits are listed under it, and update when the parent or trait changes
- **Unsaved edits** — tests typed into an open test file appear before you save it
- **Colored output** — syntax-highlighted results with embedded PHP source snippets
- **Clickable stack traces** — jump to file:line directly from error output
- **Remote environments** — Docker, SSH, Laravel Sail, DDEV via custom commands
- **Multi-workspace Docker** — single shared container for multiple workspace folders
- **Parallel execution** — ParaTest and Pest `--parallel`
- **Xdebug debugging** — step-through debugging with one click
- **Continuous runs** — auto-run tests on file changes
- **Errors and failures** — an exception is reported as an error, a failed assertion as a failure
- **Code coverage** — **Run with Coverage** shows line and method coverage (requires Xdebug)
- **Outdated results** — changing a test file marks its last results as outdated
- **Configuration errors** — a malformed `phpunit.xml` is reported with its file and line, and its tests are not listed until it is fixed
- **Startup problems explained** — when the tests cannot start (PHP or PHPUnit is missing, Docker or the container is not running, a mapped path does not exist), a dialog says why and opens the setting to check
- **Pest `->only()`** — the tests `->only()` keeps from running are shown as skipped
- **Settings from the Test Explorer** — the gear of a run profile opens the extension's settings; in a multi-root workspace each folder shows a busy indicator while its tests reload
- **English and Traditional Chinese** — commands, settings and dialogs follow the display language of VS Code

![Pest](https://raw.githubusercontent.com/recca0120/vscode-phpunit/main/packages/vscode/img/pest.png)

## Settings

Add to `.vscode/settings.json`. All settings use the `phpunit.*` prefix.

```jsonc
{
  // Path to the PHP binary (default: "php")
  "phpunit.php": "php",

  // Path to PHPUnit or Pest binary
  // Auto-detected from composer.json: uses "vendor/bin/pest" if pestphp/pest is a dependency,
  // otherwise defaults to "vendor/bin/phpunit". Only set this if auto-detection is not sufficient.
  "phpunit.phpunit": "vendor/bin/phpunit",

  // Custom command template
  // Variables: ${php}, ${phpargs}, ${phpunit}, ${phpunitargs}, ${cwd}
  //   ${workspaceFolder}         — absolute path to the workspace folder
  //   ${workspaceFolderBasename} — folder name only (e.g. "myproject")
  //   ${userHome}                — user home directory
  //   ${pathSeparator}           — OS path separator ("/" or "\")
  "phpunit.command": "\"${php}\" ${phpargs} \"${phpunit}\" ${phpunitargs}",

  // Extra arguments passed to PHPUnit, e.g. ["--configuration", "tests/phpunit.xml"]
  "phpunit.args": [],

  // Path mappings for remote environments { "local/path": "remote/path" }
  "phpunit.paths": {},

  // Environment variables set before running
  "phpunit.environment": {},

  // Save all open files before running tests (default: false)
  "phpunit.saveBeforeTest": false,

  // Output format preset: "collision" (detailed per-test), "progress" (dot-progress), or "pretty" (per-test without icons)
  "phpunit.output.preset": "collision",

  // Override individual format fields from the preset (see phpunit package docs)
  "phpunit.output.format": {},

  // Clear debug output channel before each run (default: true)
  "phpunit.clearDebugOutputOnRun": true,

  // Control when Test Results panel opens automatically (VS Code built-in setting):
  // - "openOnTestStart"    — open as soon as a run starts
  // - "openOnTestFailure"  — open only when a test fails (useful for seeing dd() output)
  // - "neverOpen"          — never open automatically
  // "testing.openTesting": "openOnTestFailure"

  // launch.json configuration name for debugging
  "phpunit.debuggerConfig": "",

  // Xdebug port for debugging. 0 (default) uses the port of the debuggerConfig
  // launch configuration, or a free port when no debuggerConfig is set
  "phpunit.xdebugPort": 0
}
```

## Configuration Examples

### Local

For most local projects, zero configuration is needed. To use a different test runner:

```jsonc
// Pest
{ "phpunit.phpunit": "vendor/bin/pest" }

// Laravel Artisan
{ "phpunit.phpunit": "artisan test" }

// ParaTest (parallel execution)
{ "phpunit.phpunit": "vendor/bin/paratest" }

// Pest in parallel
{ "phpunit.args": ["--parallel"] }
```

### `phpunit.xml` in a Subfolder

If `phpunit.xml` is not in the workspace root, point to it with `--configuration`:

```jsonc
{
  "phpunit.args": ["--configuration", "tests/phpunit.xml"]
}
```

PHPUnit runs in the folder of that `phpunit.xml`, so relative paths in your bootstrap file and tests start there. No `cd` is needed.

### Docker

When running tests inside a Docker container, you need two things:

1. **`phpunit.command`** — tells the extension how to execute commands in the container
2. **`phpunit.paths`** — maps your local file paths to container paths so the extension can locate test files and parse error output

> **Important:** `${workspaceFolder}` may not resolve correctly on macOS or WSL. If you encounter path issues, replace it with the actual absolute path (e.g. `/home/user/myproject`).

**`docker exec` (existing container):**

```jsonc
{
  "phpunit.command": "docker exec -t my_container /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

**`docker run` (ephemeral container):**

```jsonc
{
  "phpunit.command": "docker run --rm -t -v ${PWD}:/app -w /app php:latest ${php} ${phpargs} ${phpunit} ${phpunitargs}",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

**Docker Compose:**

```jsonc
{
  "phpunit.command": "docker compose exec -t app /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "${workspaceFolder}": "/app"
  }
}
```

If your `docker-compose.yml` is not in the workspace root, use the `-f` flag:

```jsonc
{
  "phpunit.command": "docker compose -f /path/to/docker-compose.yml exec -t app /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\""
}
```

To start the container before the tests, join the commands with `&&` or `;`:

```jsonc
{
  "phpunit.command": "docker compose up -d app && docker compose exec -t app ${php} ${phpargs} ${phpunit} ${phpunitargs}"
}
```

### Docker Multi-Workspace

When using a [multi-root workspace](https://code.visualstudio.com/docs/editor/multi-root-workspaces) with a single shared Docker container, use `${workspaceFolderBasename}` to switch directories per folder:

```jsonc
// .code-workspace settings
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

Each project folder is mounted separately in the container under its basename:

```yaml
# docker-compose.yml
services:
  vscode-phpunit:
    # ...
    volumes:
      - ./project-a:/project-a
      - ./project-b:/project-b
```

The command `cd /${workspaceFolderBasename}` switches into the correct directory before running tests. Each folder should have its own `phpunit.xml` — the extension auto-detects it. **Do not** set `--configuration` with an absolute container path at workspace level (e.g. `--configuration=/project-a/phpunit.xml`), as this causes every folder to load the same config and discover duplicate tests.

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

When using Docker from a WSL workspace, use the full WSL path as the local key:

```jsonc
{
  "phpunit.command": "docker exec -t my_container /bin/sh -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.paths": {
    "//wsl.localhost/Ubuntu/var/www/myproject": "/var/www/myproject"
  }
}
```

## Debugging with Xdebug

1. Add a launch configuration to `.vscode/launch.json`:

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

2. Set the configuration name in settings:

    ```jsonc
    {
      "phpunit.debuggerConfig": "Listen for Xdebug"
    }
    ```

3. Click the **Debug Test** button in the Test Explorer.

The port of that launch configuration (9003 above) is passed to Xdebug, unless `phpunit.xdebugPort` is set.

**Using `xdebug.start_with_request=trigger` in Docker:**

```jsonc
{
  "phpunit.command": "docker compose exec -e XDEBUG_TRIGGER=VSCODE app bash -c \"${php} ${phpargs} ${phpunit} ${phpunitargs}\"",
  "phpunit.debuggerConfig": "Listen for Xdebug"
}
```

**Breakpoints not hit?** Check that:
- Xdebug is configured with `xdebug.mode=debug` and `xdebug.start_with_request=yes` (or `trigger`)
- `phpunit.debuggerConfig` matches the **exact name** in `launch.json`
- `pathMappings` in `launch.json` correctly maps container paths to local paths
- The Xdebug port is not blocked by a firewall

## Code Coverage

Click **Run with Coverage** in the Test Explorer. The extension runs PHPUnit with Xdebug in coverage mode (`XDEBUG_MODE=coverage`, `--coverage-clover`), so Xdebug must be installed; which files are measured comes from `<source>` (PHPUnit 10+) or `<coverage>` (PHPUnit 9) in `phpunit.xml`. The Test Coverage view and the editor gutter show line coverage, and each method is listed with whether it ran.

## Commands

| Command | Description | Keybinding |
|---|---|---|
| `phpunit.reload` | Reload tests | — |
| `phpunit.run-all` | Run all tests | `Cmd+T Cmd+S` |
| `phpunit.run-file` | Run tests in current file | `Cmd+T Cmd+F` |
| `phpunit.run-test-at-cursor` | Run test at cursor | `Cmd+T Cmd+T` |
| `phpunit.run-by-group` | Run tests by group | — |
| `phpunit.rerun` | Repeat last test run | `Cmd+T Cmd+L` |

### Keybinding Tips

Use VS Code's `runCommands` to combine opening the Test Results panel with running tests in a single shortcut:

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

## Troubleshooting

If the tests cannot start, the dialog names the cause: **Open Settings** goes to the setting to check and **Show Output** to the full output.

Otherwise, start with the command the extension runs: run all tests, open **View → Output** and select **PHPUnit Debug**. The first line is the full command. Run it in a terminal, in the folder of `phpunit.xml`. If it fails there too, the problem is in the settings or the environment.

If tests are missing from the Test Explorer, select **PHPUnit Language Server** in the same view: errors from finding tests are written there.

<details>
<summary><code>${workspaceFolder}</code> resolves to <code>/</code></summary>

On some systems (macOS, WSL), `${workspaceFolder}` may not resolve correctly. Replace it with the actual absolute path in `phpunit.paths`:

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

Usually caused by another extension (e.g. [DEVSENSE PHP Tools](https://marketplace.visualstudio.com/items?itemName=DEVSENSE.phptools-vscode)) injecting `${php}` as a literal variable. Fix:

```jsonc
{
  "phpunit.command": ""
}
```

If that doesn't help, disable conflicting PHP extensions, then re-enable **PHPUnit Test Explorer** first.
</details>

<details>
<summary>Paths with spaces cause errors</summary>

Ensure your `phpunit.command` template quotes the variables (this is the default):

```jsonc
{
  "phpunit.command": "\"${php}\" ${phpargs} \"${phpunit}\" ${phpunitargs}"
}
```
</details>

<details>
<summary>Test Results panel does not open automatically after a failure</summary>

By default VS Code does not automatically reveal the Test Results panel. To open it whenever a test fails (useful for inspecting `dd()` output or error messages):

```jsonc
{
  "testing.openTesting": "openOnTestFailure"
}
```

Other values: `"openOnTestStart"` (open as soon as a run starts), `"neverOpen"` (never open automatically).

> **Note:** `dd()` output appears in the Test Results panel as raw output, since it causes the PHP process to exit before producing any structured test results.
</details>

<details>
<summary>Duplicate tests in multi-root workspace</summary>

If the same tests appear under multiple workspace folders, check your `phpunit.args` setting. A `--configuration` flag pointing to an absolute container path (e.g. `--configuration=/var/www/project-a/phpunit.xml`) at workspace level causes every folder to load the same `phpunit.xml`.

**Fix:** Remove `--configuration` from `phpunit.args` and let each folder auto-detect its own `phpunit.xml`. See the [Docker Multi-Workspace](#docker-multi-workspace) section for the correct setup.
</details>

## Contributing

Found a bug? Have an idea? We welcome contributions!

- [Report a bug](https://github.com/recca0120/vscode-phpunit/issues/new?template=bug_report.yml)
- [Request a feature](https://github.com/recca0120/vscode-phpunit/issues/new?template=feature_request.yml)
- [Development guide](https://github.com/recca0120/vscode-phpunit)

## License

[MIT](LICENSE.md)
