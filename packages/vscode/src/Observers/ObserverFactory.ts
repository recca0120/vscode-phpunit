import {
    AliasMap,
    type IConfiguration,
    type PresetName,
    Printer,
    type PrinterFormat,
    resolveFormat,
    type TestDefinition,
    type TestRunnerObserver,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import type { OutputChannel, TestItem, TestRun } from 'vscode';
import { Configuration } from '../Configuration';
import { TestTree } from '../TestTree/TestTree';
import { TYPES } from '../types';
import { DatasetObserver } from './DatasetObserver';
import { DebugOutputObserver } from './DebugOutputObserver';
import { ErrorDialogObserver } from './ErrorDialogObserver';
import { PrinterObserver } from './PrinterObserver';
import { TestResultObserver } from './TestResultObserver';
import { TestRunWriter } from './Writers';

@injectable()
export class ObserverFactory {
    constructor(
        @inject(TestTree) private testTree: TestTree,
        @inject(TYPES.OutputChannel) private outputChannel: OutputChannel,
        @inject(Configuration) private configuration: IConfiguration,
    ) {}

    create(
        queue: Map<TestDefinition, TestItem>,
        testRun: TestRun,
        notRunByOnly: ReadonlySet<string>,
    ): TestRunnerObserver[] {
        const testItemById = new AliasMap<TestItem>(
            [...queue.values()].map((item) => [item.id, item]),
        );
        const format = resolveFormat(
            (this.configuration.get('output.preset') ?? 'collision') as PresetName,
            this.configuration.get('output.format') as Partial<PrinterFormat> | undefined,
        );

        return [
            new DatasetObserver(this.testTree, testItemById),
            new TestResultObserver(queue, testRun, testItemById, (queued) =>
                queued.filter(({ id }) => notRunByOnly.has(id)),
            ),
            new DebugOutputObserver(this.outputChannel, this.configuration, testItemById),
            new PrinterObserver(new TestRunWriter(testRun, testItemById), new Printer(format)),
            new ErrorDialogObserver(this.configuration, this.outputChannel),
        ];
    }
}
