import type { WorkspaceConfiguration } from 'vscode';

export class Configuration {
    constructor(private workspaceConfiguration: WorkspaceConfiguration) {}

    updateWorkspaceConfiguration(workspaceConfiguration: WorkspaceConfiguration) {
        this.workspaceConfiguration = workspaceConfiguration;
    }

    get(key: string): unknown {
        return this.workspaceConfiguration.get(key);
    }

    has(key: string): boolean {
        const inspected = this.workspaceConfiguration.inspect(key);
        return (
            inspected?.workspaceFolderValue !== undefined ||
            inspected?.workspaceValue !== undefined ||
            inspected?.globalValue !== undefined
        );
    }

    async update(key: string, value: unknown): Promise<void> {
        return this.workspaceConfiguration.update(key, value);
    }
}
