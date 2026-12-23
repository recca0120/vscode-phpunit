import { XmlElement } from '../Xml/XmlElement';

export interface LineCoverage {
    line: number;
    count: number;
}

export interface MethodCoverage {
    name: string;
    line: number;
    count: number;
}

export interface FileCoverageData {
    filePath: string;
    covered: number;
    total: number;
    lines: LineCoverage[];
    methods?: { covered: number; total: number; declarations: MethodCoverage[] };
}

export class CloverParser {
    async parseFile(file: string): Promise<FileCoverageData[]> {
        try {
            return this.parseElement(await XmlElement.loadFile(file));
        } catch (_ex) {
            return [];
        }
    }

    parseXml(xml: string): FileCoverageData[] {
        return this.parseElement(XmlElement.load(xml));
    }

    private parseElement(element: XmlElement): FileCoverageData[] {
        return [
            ...element.querySelectorAll('coverage project file'),
            ...element.querySelectorAll('coverage project package file'),
        ].map((node) => this.parseFileNode(node));
    }

    private parseFileNode(file: XmlElement): FileCoverageData {
        const metrics = file.querySelector('metrics');
        const lines = file.querySelectorAll('line');

        return {
            filePath: file.getAttribute('name') ?? '',
            covered: this.numberOf(metrics, 'coveredstatements'),
            total: this.numberOf(metrics, 'statements'),
            lines: lines.map((line) => this.parseLine(line)),
            methods: {
                covered: this.numberOf(metrics, 'coveredmethods'),
                total: this.numberOf(metrics, 'methods'),
                declarations: lines
                    .filter((line) => line.getAttribute('type') === 'method')
                    .map((line) => ({
                        name: line.getAttribute('name') ?? '',
                        ...this.parseLine(line),
                    })),
            },
        };
    }

    private parseLine(line: XmlElement): { line: number; count: number } {
        return { line: this.numberOf(line, 'num', 1), count: this.numberOf(line, 'count') };
    }

    private numberOf(element: XmlElement | undefined, name: string, missing = 0): number {
        return parseInt(element?.getAttribute(name) ?? String(missing), 10);
    }
}
