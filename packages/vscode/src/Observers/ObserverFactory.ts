import {
    AliasMap,
    type PresetName,
    Printer,
    type PrinterFormat,
    type RunObserver,
    resolveFormat,
    type TestDefinition,
} from '@vscode-phpunit/phpunit';
import { inject, injectable } from 'inversify';
import type { OutputChannel, TestItem, TestRun } from 'vscode';
import { Configuration } from '../Configuration';
import { TYPES } from '../symbols';
import { TestTree } from '../TestTree/TestTree';
import { DatasetObserver } from './DatasetObserver';
import { DebugOutputObserver } from './DebugOutputObserver';
import { ErrorDialogObserver } from './ErrorDialogObserver';
import { PrinterObserver } from './PrinterObserver';
import { ResultObserver } from './ResultObserver';
import { RunWriter } from './Writers';

@injectable()
export class ObserverFactory {
    constructor(
        @inject(TestTree) private testTree: TestTree,
        @inject(TYPES.OutputChannel) private outputChannel: OutputChannel,
        @inject(Configuration) private configuration: Configuration,
    ) {}

    create(
        queue: Map<TestDefinition, TestItem>,
        testRun: TestRun,
        notRunByOnly: ReadonlySet<string>,
    ): RunObserver[] {
        const testItemById = new AliasMap<TestItem>(
            [...queue.values()].map((item) => [item.id, item]),
        );
        const format = resolveFormat(
            (this.configuration.get('output.preset') ?? 'collision') as PresetName,
            this.configuration.get('output.format') as Partial<PrinterFormat> | undefined,
        );

        return [
            new DatasetObserver(this.testTree, testItemById),
            new ResultObserver(queue, testRun, testItemById, notRunByOnly),
            new DebugOutputObserver(this.outputChannel, this.configuration, testItemById),
            new PrinterObserver(new RunWriter(testRun, testItemById), new Printer(format)),
            new ErrorDialogObserver(this.configuration, this.outputChannel),
        ];
    }
}
