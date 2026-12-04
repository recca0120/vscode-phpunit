import type { IConfiguration } from '../Configuration';
import { type PathMappings, RemotePathMapper } from '../Path';
import { type Mode, Xdebug } from './Option/Xdebug';
import { TestCommand } from './TestCommand';

export type TestCommandInputs = {
    cwd: string;
    folder: string;
    mode?: Mode;
    launchPort?: number;
};

export async function createTestCommand(
    configuration: IConfiguration,
    { cwd, folder, mode, launchPort }: TestCommandInputs,
): Promise<TestCommand> {
    const options = { cwd };
    const pathMapper = new RemotePathMapper(
        options,
        configuration.get('paths') as PathMappings,
        folder,
    );
    const xdebug = await new Xdebug(configuration).setMode(mode, launchPort);

    return new TestCommand(configuration, options, pathMapper, xdebug.options());
}
