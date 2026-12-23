import type { TestResultIdentify } from '../types';

export interface LocationHintParser {
    parse(locationHint: string, name: string, root?: string): TestResultIdentify;
}
