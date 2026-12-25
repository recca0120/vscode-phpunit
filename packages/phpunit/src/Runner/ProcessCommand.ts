import type { PathMapper } from '../Path/PathMapper';
import type { SpawnSpec } from '../RunCommand/SpawnSpec';

export interface ProcessCommand {
    readonly paths: PathMapper;
    build(): SpawnSpec;
    buildStop(processId?: number): SpawnSpec | undefined;
    cloverFile(): string | undefined;
    toString(): string;
}
