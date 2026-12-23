import { datasetNaming } from '../../../Dataset/DatasetNaming';
import type { AstNode } from '../../AstParser/AstNode';
import { evaluate } from '../../Expressions/evaluate';
import { exportPestValue } from './exportPestValue';

const READABLE_SOURCES = new Set([
    'array_creation_expression',
    'anonymous_function',
    'arrow_function',
]);

type Rows = Map<string, unknown>;

export function readDatasetLabels(datasets: AstNode[]): string[] {
    const sources = datasets.filter(({ kind }) => READABLE_SOURCES.has(kind)).map(readRowNames);
    if (sources.length > 1) {
        return combineSources(sources);
    }

    return sources.flatMap(labelsOfOneSource);
}

function combineSources(sources: (string | undefined)[][]): string[] {
    if (sources.some((rowNames) => rowNames.includes(undefined))) {
        return [];
    }
    if (sources.some((rowNames) => rowNames.length === 0)) {
        return sources.flatMap(labelsOfOneSource);
    }

    return sources
        .reduce((combined, rowNames) =>
            combined.flatMap((before) => rowNames.map((rowName) => `${before} / ${rowName}`)),
        )
        .map((rowName) => datasetNaming.named(String(rowName)));
}

function labelsOfOneSource(rowNames: (string | undefined)[]): string[] {
    const known = rowNames.filter((rowName) => rowName !== undefined);
    if (known.length < rowNames.length) {
        return [];
    }

    return numberDuplicates(known.map((rowName) => datasetNaming.named(rowName)));
}

function readRowNames(source: AstNode): (string | undefined)[] {
    return [...(readRows(source) ?? [])].map(([key, value]) =>
        /^\d+$/.test(key) ? exportPestValue(value) : `dataset "${key}"`,
    );
}

function readRows(source: AstNode): Rows | undefined {
    const value = evaluate(source);
    if (value instanceof Map) {
        return value;
    }

    return Array.isArray(value) ? rowsFromLabels(value) : undefined;
}

function rowsFromLabels(labels: unknown[]): Rows | undefined {
    const keys = labels.map((label) =>
        typeof label === 'string' ? datasetNaming.keyOf(label) : undefined,
    );
    const known = keys.filter((key) => key !== undefined);

    return known.length === keys.length ? new Map(known.map((key) => [key, undefined])) : undefined;
}

function numberDuplicates(labels: string[]): string[] {
    const totals = new Map<string, number>();
    for (const label of labels) {
        totals.set(label, (totals.get(label) ?? 0) + 1);
    }

    const seen = new Map<string, number>();
    return labels.map((label) => {
        if (totals.get(label) === 1) {
            return label;
        }
        const number = (seen.get(label) ?? 0) + 1;
        seen.set(label, number);

        return `${label} #${number}`;
    });
}
