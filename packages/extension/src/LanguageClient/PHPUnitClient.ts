import type { Disposable } from 'vscode';
import { LanguageClient, TransportKind } from 'vscode-languageclient/node';

export class PHPUnitClient implements Disposable {
    private readonly client: LanguageClient;

    constructor(serverModule: string) {
        this.client = new LanguageClient(
            'phpunit',
            'PHPUnit Language Server',
            { module: serverModule, transport: TransportKind.ipc },
            {},
        );
    }

    get serverName(): string | undefined {
        return this.client.initializeResult?.serverInfo?.name;
    }

    isRunning(): boolean {
        return this.client.isRunning();
    }

    start(): Promise<void> {
        return this.client.start();
    }

    async stop(): Promise<void> {
        if (this.client.needsStop()) {
            await this.client.stop();
        }
    }

    dispose(): void {
        this.stop().catch(() => {});
    }
}
