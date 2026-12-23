import { StringDecoder } from 'node:string_decoder';

export class LineReader {
    private readonly decoder = new StringDecoder('utf8');
    private unfinishedLine = '';

    constructor(private readonly onLine: (line: string) => void) {}

    read(data: Buffer | string): string {
        const text = typeof data === 'string' ? data : this.decoder.write(data);
        const lines = (this.unfinishedLine + text).split(/\r\n|\n/);
        this.unfinishedLine = lines.pop() ?? '';
        for (const line of lines) {
            this.onLine(line);
        }

        return text;
    }

    finish(): void {
        this.onLine(this.unfinishedLine);
        this.unfinishedLine = '';
    }
}
