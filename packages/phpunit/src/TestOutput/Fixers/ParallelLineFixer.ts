const MESSAGE_START = '##teamcity[';
const WHOLE_MESSAGE = /^##teamcity\[\w+(?: \w+='(?:[^'|]|\|.)*')*\s*\]$/s;

const isWhole = (line: string) => WHOLE_MESSAGE.test(line);
const startsMessage = (text: string) =>
    text.startsWith(MESSAGE_START) || MESSAGE_START.startsWith(text);

export class ParallelLineFixer {
    private readonly cutLines: string[] = [];

    restore(line: string): string[] {
        const joined = this.join(line);
        if (joined) {
            return [joined];
        }

        const next = line.lastIndexOf(MESSAGE_START);
        const head = line.slice(0, Math.max(next, 0));
        if (!head || !startsMessage(head)) {
            return [line];
        }

        const rest = line.slice(next);
        if (isWhole(head)) {
            return [head, rest];
        }
        this.cutLines.push(head);

        return [rest];
    }

    private join(line: string): string | undefined {
        if (this.cutLines.length === 0 || line.startsWith(MESSAGE_START)) {
            return undefined;
        }

        const index = this.cutLines.findIndex((head) => isWhole(head + line));

        return index === -1 ? undefined : this.cutLines.splice(index, 1)[0] + line;
    }
}
