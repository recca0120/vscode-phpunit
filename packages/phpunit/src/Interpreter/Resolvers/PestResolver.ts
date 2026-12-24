import type { Interpreter } from '../Interpreter';
import type { FileInfo, PestCallDescriptor, Resolver } from '../types';
import { CallVisitor } from '../Visitors/CallVisitor';
import { FQNResolver } from './FQNResolver';
import { PestCallReader } from './Pest/PestCallReader';

export class PestResolver implements Resolver {
    private pestCalls: PestCallDescriptor[] = [];

    reset(): void {
        this.pestCalls = [];
    }

    resolve(interpreter: Interpreter): void {
        const names = interpreter.getResolver(FQNResolver);
        const visitor = interpreter.getVisitor(CallVisitor);
        this.pestCalls = visitor.calls.flatMap((call) => {
            const scope = visitor.scopeOf(call);

            return new PestCallReader((name) => names.resolveFQN(name, scope)).read(call);
        });
    }

    contribute(result: Partial<FileInfo>): void {
        result.pestCalls = this.pestCalls;
    }
}
