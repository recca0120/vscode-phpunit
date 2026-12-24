import stripAnsi from 'strip-ansi';

export type StartupProblemKind =
    | 'commandNotFound'
    | 'testRunnerNotFound'
    | 'dockerNotRunning'
    | 'containerNotRunning'
    | 'pathNotFound';

const DOCKER_NOT_RUNNING = [
    /^failed to connect to the docker API at (?<subject>[^\s;]+)/im,
    /^Cannot connect to the Docker daemon at (?<subject>\S+)\. Is the docker daemon running/im,
];

const CONTAINER_NOT_RUNNING = [
    /^service "(?<subject>[^"]+)" is not running/m,
    /^Error response from daemon: container (?<subject>\S+) is not running/im,
    /^Error response from daemon: No such container: (?<subject>\S+)/im,
];

const PATH_NOT_FOUND = [
    /chdir to cwd \("(?<subject>[^"]+)"\) .*no such file or directory/,
    /Test file "(?<subject>[^"]+)" not found/,
    /Cannot open file "(?<subject>[^"]+)"/,
    /Could not read (?:XML from file )?"(?<subject>[^"]+)"/,
];

const COMMAND_NOT_FOUND = [
    /^Error: spawn (?<subject>.+) ENOENT/,
    /^Could not open input file: (?<subject>.+)$/m,
    /exec: "(?<subject>[^"]+)": (?:executable file not found|stat .*no such file or directory)/,
    /^'"?(?<subject>[^'"]+)"?' is not recognized as an internal or external command/m,
];

const SHELL_COMMAND_NOT_FOUND = [
    /^\S*sh:(?:\d+:)? command not found: (?<subject>.+)$/,
    /^\S*sh: (?:(?:line )?\d+: )?(?<subject>.+): (?:command not found|not found|No such file or directory)$/,
];

const TEST_RUNNER = /(?:^|[\\/])(?:phpunit|pest|paratest)[^\\/]*$/i;
const CONTAINER_ID = /^[0-9a-f]{64}$/;
const SHORT_ID_LENGTH = 12;

export class StartupProblem {
    private constructor(
        readonly kind: StartupProblemKind,
        readonly subject: string,
    ) {}

    static from(output: string): StartupProblem | undefined {
        const text = stripAnsi(output).replace(/\r\n/g, '\n').trim();

        const docker = StartupProblem.find(DOCKER_NOT_RUNNING, text);
        if (docker) {
            return new StartupProblem('dockerNotRunning', docker);
        }

        const container = StartupProblem.find(CONTAINER_NOT_RUNNING, text);
        if (container) {
            const subject = CONTAINER_ID.test(container)
                ? container.slice(0, SHORT_ID_LENGTH)
                : container;
            return new StartupProblem('containerNotRunning', subject);
        }

        const path = StartupProblem.find(PATH_NOT_FOUND, text);
        if (path) {
            return new StartupProblem('pathNotFound', path);
        }

        const lastLine = text.slice(text.lastIndexOf('\n') + 1);
        const command =
            StartupProblem.find(COMMAND_NOT_FOUND, text) ??
            StartupProblem.find(SHELL_COMMAND_NOT_FOUND, lastLine);
        if (!command) {
            return undefined;
        }

        return new StartupProblem(
            TEST_RUNNER.test(command) ? 'testRunnerNotFound' : 'commandNotFound',
            command,
        );
    }

    private static find(patterns: RegExp[], text: string): string | undefined {
        for (const pattern of patterns) {
            const subject = text.match(pattern)?.groups?.subject;
            if (subject) {
                return subject;
            }
        }
        return undefined;
    }
}
