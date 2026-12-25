import { Configuration } from '../src/Configuration';
import { RemotePathMapper } from '../src/Path';
import { RunCommand } from '../src/RunCommand/RunCommand';
import { phpUnitProject } from './fixtures';

export const givenCommand = (configuration: Record<string, unknown>, cwd?: string) => {
    const config = new Configuration({ php: 'php', ...configuration });
    const options = { cwd: cwd ?? phpUnitProject('') };
    const pathMapper = new RemotePathMapper(options, config.get('paths') as Record<string, string>);
    return new RunCommand(config, options, pathMapper);
};
