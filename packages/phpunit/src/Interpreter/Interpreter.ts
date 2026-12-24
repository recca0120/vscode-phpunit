import type { AstNode } from './AstParser/AstNode';
import { NamespaceScope } from './NamespaceScope';
import { PestResolver } from './Resolvers/PestResolver';
import { PhpUnitResolver } from './Resolvers/PhpUnitResolver';
import type { FileInfo, Range } from './types';

const EMPTY_RANGE: Range = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };

export class Interpreter {
    private readonly phpUnit = new PhpUnitResolver();
    private readonly pest = new PestResolver();

    interpret(ast: AstNode): FileInfo {
        const scopes = NamespaceScope.allIn(ast);

        return {
            namespace: scopes[0].name,
            namespaceRange: scopes[0].range,
            programRange: ast.loc ?? EMPTY_RANGE,
            classes: scopes.flatMap((scope) => this.phpUnit.resolve(scope)),
            pestCalls: scopes.flatMap((scope) => this.pest.resolve(scope)),
        };
    }
}

const interpreter = new Interpreter();
export const interpret = (ast: AstNode): FileInfo => interpreter.interpret(ast);
