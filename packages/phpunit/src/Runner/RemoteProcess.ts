import { spawn } from 'node:child_process';
import type { ProcessCommand } from './ProcessCommand';

const PROCESS_ID = /##teamcity\[.*\sflowId='(\d+)'/;
const WAIT_FOR_ID = 3000;

export class RemoteProcess {
    private id?: number;
    private identified?: () => void;

    constructor(private readonly command: ProcessCommand) {}

    isElsewhere(): boolean {
        return this.command.buildStop() !== undefined;
    }

    isIdentified(): boolean {
        return this.id !== undefined;
    }

    readLine(line: string): void {
        const id = this.id === undefined ? PROCESS_ID.exec(line)?.[1] : undefined;
        if (id === undefined) {
            return;
        }

        this.id = Number(id);
        this.identified?.();
    }

    waitForId(): Promise<void> {
        return new Promise((resolve) => {
            const timer = setTimeout(resolve, WAIT_FOR_ID);
            this.identified = () => {
                clearTimeout(timer);
                resolve();
            };
        });
    }

    stop(): void {
        const stop = this.command.buildStop(this.id);
        if (!stop) {
            return;
        }

        spawn(stop.runtime, stop.args, { ...stop.options, stdio: 'ignore' }).on('error', () => {});
    }
}
