import stripAnsi from 'strip-ansi';

const PLEASE_RUN_PATTERN = /Please run \[(?:\.\/)?(?<binary>[^\]]+)\] instead\./;

export const requiredPestBinary = (output: string): string | undefined =>
    stripAnsi(output).match(PLEASE_RUN_PATTERN)?.groups?.binary;
