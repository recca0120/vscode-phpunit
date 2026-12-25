# phpunit-language-server

[繁體中文](README.zh-TW.md)

Language server that finds, runs and debugs the [PHPUnit](https://phpunit.de/) and [Pest](https://pestphp.com/) tests of a project. It is built on [`@vscode-phpunit/phpunit`](../phpunit) and speaks the [Language Server Protocol](https://microsoft.github.io/language-server-protocol/), with a few messages of its own for tests.

Used by the [PHPUnit & Pest Test Explorer](../vscode) VS Code extension, which starts one server per window. There is no client for another editor yet.

## What it does

- **Lists tests** — reads `phpunit.xml` and `composer.json` of each workspace folder and analyzes its test files
- **Keeps them up to date** — follows file changes and text that is not saved yet, and lists everything again when `phpunit.xml`, `composer.json` or `composer.lock` changes
- **Runs tests** — builds the command, starts PHPUnit or Pest, reports each result as it arrives and stops the processes when the request is cancelled
- **Adds data sets found while running** — a data set the analysis could not find is announced before its result
- **Coverage and debugging** — returns the coverage of a run, and the port Xdebug connects to

## Boundaries

| Package | Knows |
|---|---|
| `@vscode-phpunit/phpunit` | PHPUnit and Pest: parses PHP and `phpunit.xml`, builds commands, starts processes, reads output |
| `phpunit-language-server` | The project: when to analyze again, which files to watch, unsaved text, running, cancelling, coverage and the debug port |
| The editor's client | How things look: the test tree, results, output, dialogs, choosing tests and debug sessions |

The server never imports `vscode`; lint enforces it. A client only needs [`src/protocol.ts`](src/protocol.ts), exported as `phpunit-language-server/protocol`.

## Messages

`folder` is always the URI of a workspace folder.

### From the client

| Request | Parameters | Answer |
|---|---|---|
| `phpunit/listFiles` | `folder`, `uris` | `null`, once the files are analyzed |
| `phpunit/reload` | `folder` | `null`, once every test is listed again |
| `phpunit/run` | `folder`, `run`, `tests?`, `knownTestIds`, `mode?`, `launch?` | `coverage`, and `notRunByOnly`: the ids that Pest's `->only()` kept from running |
| `phpunit/debugPort` | `folder`, `launch?` | `port?` |

`run` is an id the client chooses; every report of that run carries it. Without `tests`, everything runs. Cancel the request to stop the run.

### From the server

| Message | Kind | Meaning |
|---|---|---|
| `phpunit/didChangeProject` | notification | The root and test suites of a folder, or the error in its `phpunit.xml` |
| `phpunit/didChangeTests` | notification | The files whose tests changed, and the files that are gone |
| `phpunit/didAddTest` | notification | A data set found while running, and the id of the test it belongs to |
| `phpunit/didChangeLoading` | notification | Whether a folder is being listed |
| `phpunit/didReportRun` | notification | One event of a run: the command, a line of output, a result, an error or the exit code |
| `phpunit/findFiles` | request | The client answers with the URIs that match `include` and not `exclude` |

### Standard messages

| Message | Used for |
|---|---|
| `workspace/configuration` | Reads `phpunit.args`, `command`, `environment`, `paths`, `php`, `phpunit` and `xdebugPort`; `null` means not set |
| `client/registerCapability` | Asks the client to watch the test, source and configuration files |
| `workspace/didChangeWatchedFiles` | A file was created, saved or deleted |
| `textDocument/didOpen`, `didChange`, `didClose` | Text that is not saved yet; always the full text |
| `workspace/didChangeWorkspaceFolders` | Folders added or removed |

The client starts the first listing: it sends `phpunit/reload` for every test, `phpunit/listFiles` for some files, or opens a file.

## Structure

| File | Responsibility |
|---|---|
| `server.ts` | Starts the server |
| `LanguageServer.ts` | Receives the messages and passes them on |
| `Projects.ts` | The open folders; finds the innermost one that contains a file |
| `Project.ts` | One folder: its configuration, tests, reloads and runs |
| `ProjectFiles.ts` | Which files are tests, sources or configuration |
| `EditedDocuments.ts` | Text that is not saved yet |
| `RunExecutor.ts` | Runs the commands of one run, cancels them and collects the coverage |
| `DatasetCollector.ts` | Adds the data sets found while running |
| `Editor.ts` | Everything the server sends to the client |
| `protocol.ts` | The messages above |

## Use it

This package is not published to npm. The extension bundles it into `packages/vscode/dist/server.js`:

```bash
pnpm compile
```

## Test

```bash
pnpm --filter phpunit-language-server test
```

The tests talk to a real server in memory, which runs real PHPUnit and Pest; `phpunit-language-server/testing` exports that server. The acceptance tests in `packages/vscode` use it too, so the tests here only cover what those do not.

## License

[MIT](../../LICENSE.md)
