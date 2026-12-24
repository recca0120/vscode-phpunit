import type { Annotations, DataProvider, PestMarks, Range } from '../types';

export type { Range };

export interface FileInfo {
    namespace?: string;
    namespaceRange?: Range;
    programRange: Range;
    classes: ClassDescriptor[];
    pestCalls: PestCallDescriptor[];
}

export interface TraitAdaptation {
    kind: 'insteadof' | 'as';
    trait?: string;
    method: string;
    instead?: string[];
    alias?: string;
    visibility?: string;
}

export interface TraitUseDescriptor {
    traitFQN: string;
    adaptations: TraitAdaptation[];
}

export interface ConstantDescriptor {
    name: string;
}

export interface ClassDescriptor {
    name: string;
    fqn: string;
    namespaceRange?: Range;
    parentFQN?: string;
    isAbstract: boolean;
    isTrait: boolean;
    range: Range;
    annotations: Annotations;
    traitUses: TraitUseDescriptor[];
    constants: ConstantDescriptor[];
    methods: MethodDescriptor[];
}

export interface MethodDescriptor {
    name: string;
    visibility: string;
    isAbstract: boolean;
    range: Range;
    annotations: Annotations;
    isTestMethod: boolean;
    dataProviderLabels: string[];
    dataProviders?: DataProvider[];
    dataSets(): string[];
}

export interface PestCallDescriptor extends PestMarks {
    fnName: string;
    description?: string;
    range: Range;
    datasets: string[];
    children: PestCallDescriptor[];
    chainCalls: string[];
    browserTest?: boolean;
}
