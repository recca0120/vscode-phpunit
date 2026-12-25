import { datasetNaming } from '../../Dataset/DatasetNaming';
import type { Annotations } from '../../types';
import type { Metadata } from './Metadata';

export function toAnnotations(metadata: Metadata[]): Annotations {
    const annotations = {} as Annotations;
    let unnamedDatasets = 0;
    const nextIndex = () => unnamedDatasets++;

    for (const item of metadata) {
        const annotation = toAnnotation(item, nextIndex);
        if (!annotation) {
            continue;
        }
        const [key, value] = annotation;
        annotations[key] = [...((annotations[key] as string[] | undefined) ?? []), value];
    }

    return annotations;
}

function toAnnotation(item: Metadata, nextIndex: () => number): [string, string] | undefined {
    switch (item.kind) {
        case 'group':
            return ['group', item.name];
        case 'testDox':
            return ['testdox', item.text];
        case 'dataProvider':
            return item.className ? undefined : ['dataProvider', item.methodName];
        case 'dependsOnMethod':
            return item.className ? undefined : ['depends', item.methodName];
        case 'testWith':
            return ['dataset', datasetLabel(item.name, nextIndex)];
        default:
            return undefined;
    }
}

function datasetLabel(name: string | undefined, nextIndex: () => number): string {
    return name ? datasetNaming.named(name) : datasetNaming.indexed(nextIndex());
}
