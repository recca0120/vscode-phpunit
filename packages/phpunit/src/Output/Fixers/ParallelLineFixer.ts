const MESSAGE_START = '##teamcity[';
const NEXT_MESSAGE = /(?=##teamcity\[)/;
const MESSAGE = /^##teamcity\[(?<event>\w+)(?<attributes>(?: \w+='(?:[^'|]|\|.)*')*)\s*\]$/s;
const ATTRIBUTE = / (?<name>\w+)='(?:[^'|]|\|.)*'/gs;
const CUT_POINT = / \w+='(?:[^'|]|\|.)*'|\s*\]$/gs;
const FLOW_ID = / flowId='(?<flowId>[^']*)'\s*\]$/;

const FAULT = {
    required: ['name', 'message', 'flowId'],
    optional: ['details', 'duration', 'type', 'actual', 'expected'],
};
const ATTRIBUTES: Record<string, { required: string[]; optional: string[] }> = {
    testCount: { required: ['count', 'flowId'], optional: [] },
    testSuiteStarted: { required: ['name', 'flowId'], optional: ['locationHint'] },
    testSuiteFinished: { required: ['name', 'flowId'], optional: ['locationHint'] },
    testStarted: { required: ['name', 'flowId'], optional: ['locationHint'] },
    testFinished: { required: ['name', 'duration', 'flowId'], optional: [] },
    testFailed: FAULT,
    testIgnored: FAULT,
};

type CutLine = { text: string; writtenSince: Set<string> };

const startsMessage = (text: string) =>
    text.startsWith(MESSAGE_START) || MESSAGE_START.startsWith(text);

const flowIdOf = (line: string) => line.match(FLOW_ID)?.groups?.flowId;

function hasItsOwnAttributes(line: string): boolean {
    const message = line.match(MESSAGE)?.groups;
    if (!message) {
        return false;
    }

    const names = [...message.attributes.matchAll(ATTRIBUTE)].map(([, name]) => name);
    const known = ATTRIBUTES[message.event] ?? { required: [], optional: names };
    const allowed = [...known.required, ...known.optional];

    return (
        new Set(names).size === names.length &&
        names.every((name) => allowed.includes(name)) &&
        known.required.every((name) => names.includes(name))
    );
}

export class ParallelLineFixer {
    private cutLines: CutLine[] = [];

    restore(line: string): string[] {
        const parts = line.split(NEXT_MESSAGE);
        const last = parts.pop() ?? '';
        if (parts.length > 0 && !startsMessage(parts[0]) && !this.extendCutLine(parts[0])) {
            return [line];
        }

        const restored: string[] = [];
        for (const part of parts.filter(startsMessage)) {
            if (MESSAGE.test(part)) {
                restored.push(this.restoreEnd(part));
            } else {
                this.keep(part);
            }
        }
        restored.push(this.restoreEnd(last));
        this.rememberWorkers(restored);

        return restored;
    }

    private restoreEnd(text: string): string {
        return this.join(text) ?? this.separate(text) ?? text;
    }

    private join(end: string): string | undefined {
        if (end.startsWith(MESSAGE_START)) {
            return undefined;
        }

        const flowId = flowIdOf(end) ?? '';
        const matches = this.cutLines.filter(({ text }) => hasItsOwnAttributes(text + end));
        const cutLine = matches.find(({ writtenSince }) => !writtenSince.has(flowId)) ?? matches[0];
        if (!cutLine) {
            return undefined;
        }
        this.cutLines = this.cutLines.filter((other) => other !== cutLine);

        return cutLine.text + end;
    }

    private separate(line: string): string | undefined {
        if (this.cutLines.length === 0 || !MESSAGE.test(line) || hasItsOwnAttributes(line)) {
            return undefined;
        }

        for (const { index } of line.matchAll(CUT_POINT)) {
            const joined = this.join(line.slice(index));
            if (joined) {
                this.keep(line.slice(0, index));
                return joined;
            }
        }

        return undefined;
    }

    private extendCutLine(middle: string): boolean {
        const cutLine = this.cutLines.find(({ text }) => MESSAGE.test(`${text}${middle}]`));
        if (!cutLine) {
            return false;
        }
        cutLine.text += middle;

        return true;
    }

    private keep(text: string): void {
        this.cutLines.push({ text, writtenSince: new Set() });
    }

    private rememberWorkers(lines: string[]): void {
        const flowIds = lines.flatMap((line) => flowIdOf(line) ?? []);
        for (const { writtenSince } of this.cutLines) {
            for (const flowId of flowIds) {
                writtenSince.add(flowId);
            }
        }
    }
}
