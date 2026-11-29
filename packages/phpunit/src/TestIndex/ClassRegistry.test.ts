import { sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ClassInfo } from '../TestParser/ClassInfo';
import { ClassRegistry } from './ClassRegistry';

const classInfo = (
    overrides: Partial<ClassInfo> & Pick<ClassInfo, 'uri' | 'classFQN'>,
): ClassInfo => ({
    traitFQNs: [],
    traitAdaptations: [],
    kind: 'class',
    isAbstract: false,
    methods: [],
    ...overrides,
});

describe('ClassRegistry', () => {
    it('should register and retrieve class info', () => {
        const registry = new ClassRegistry();
        registry.register(
            classInfo({
                uri: '/test.php',
                classFQN: 'App\\MyClass',
                parentFQN: 'App\\BaseClass',
            }),
        );

        const info = registry.get('App\\MyClass');
        expect(info).toBeDefined();
        expect(info?.parentFQN).toBe('App\\BaseClass');
    });
    it('should find child classes', () => {
        const registry = new ClassRegistry();
        registry.register(classInfo({ uri: '/parent.php', classFQN: 'Parent', isAbstract: true }));
        registry.register(
            classInfo({ uri: '/child1.php', classFQN: 'Child1', parentFQN: 'Parent' }),
        );
        registry.register(
            classInfo({ uri: '/child2.php', classFQN: 'Child2', parentFQN: 'Parent' }),
        );

        const children = registry.childrenOf('Parent');
        expect(children).toHaveLength(2);
    });
    it('should get classes by URI', () => {
        const registry = new ClassRegistry();
        registry.register(classInfo({ uri: '/test.php', classFQN: 'ClassA' }));
        registry.register(classInfo({ uri: '/test.php', classFQN: 'ClassB' }));
        registry.register(classInfo({ uri: '/other.php', classFQN: 'ClassC' }));

        const classes = registry.declaredIn('/test.php');
        expect(classes).toHaveLength(2);
    });
    it('usersOf returns classes that use a trait', () => {
        const registry = new ClassRegistry();
        registry.register(
            classInfo({
                uri: '/trait.php',
                classFQN: 'MyTrait',
                kind: 'trait',
            }),
        );
        registry.register(
            classInfo({
                uri: '/c1.php',
                classFQN: 'C1',
                traitFQNs: ['MyTrait'],
            }),
        );
        registry.register(
            classInfo({
                uri: '/c2.php',
                classFQN: 'C2',
                traitFQNs: ['MyTrait'],
            }),
        );
        registry.register(
            classInfo({
                uri: '/c3.php',
                classFQN: 'C3',
            }),
        );

        const users = registry.usersOf('MyTrait');
        expect(users).toHaveLength(2);
        expect(users.map((u) => u.classFQN)).toEqual(expect.arrayContaining(['C1', 'C2']));
    });

    it('moves a class that is registered again under a new parent and trait', () => {
        const registry = new ClassRegistry();
        registry.register(
            classInfo({ uri: '/a.php', classFQN: 'A', parentFQN: 'Old', traitFQNs: ['OldTrait'] }),
        );
        registry.register(
            classInfo({ uri: '/b.php', classFQN: 'A', parentFQN: 'New', traitFQNs: ['NewTrait'] }),
        );

        expect(registry.childrenOf('Old')).toEqual([]);
        expect(registry.usersOf('OldTrait')).toEqual([]);
        expect(registry.declaredIn('/a.php')).toEqual([]);
        expect(registry.childrenOf('New').map((info) => info.classFQN)).toEqual(['A']);
        expect(registry.usersOf('NewTrait').map((info) => info.classFQN)).toEqual(['A']);
        expect(registry.declaredIn('/b.php').map((info) => info.classFQN)).toEqual(['A']);
    });

    it('unregisters the classes of a file or of every file in a folder, but not of a folder sharing its prefix', () => {
        const registry = new ClassRegistry();
        const path = (...parts: string[]) => parts.join(sep);
        registry.register(
            classInfo({
                uri: path('', 'tests', 'Unit', 'ATest.php'),
                classFQN: 'A',
                parentFQN: 'Base',
            }),
        );
        registry.register(
            classInfo({
                uri: path('', 'tests', 'Unit', 'Sub', 'BTest.php'),
                classFQN: 'B',
                traitFQNs: ['T'],
            }),
        );
        registry.register(
            classInfo({
                uri: path('', 'tests', 'UnitExtra', 'CTest.php'),
                classFQN: 'C',
                parentFQN: 'Base',
            }),
        );

        const removed = registry.unregisterPath(path('', 'tests', 'Unit'));

        expect(removed.map((info) => info.classFQN)).toEqual(['A', 'B']);
        expect(registry.get('A')).toBeUndefined();
        expect(registry.childrenOf('Base').map((info) => info.classFQN)).toEqual(['C']);
        expect(registry.usersOf('T')).toEqual([]);
        expect(
            registry
                .unregisterPath(path('', 'tests', 'UnitExtra', 'CTest.php'))
                .map((info) => info.classFQN),
        ).toEqual(['C']);
        expect(registry.childrenOf('Base')).toEqual([]);
    });

    it('matches a Windows drive letter in either case', () => {
        const registry = new ClassRegistry();
        registry.register(classInfo({ uri: 'C:\\project\\ATest.php', classFQN: 'A' }));

        expect(registry.declaredIn('c:\\project\\ATest.php').map((info) => info.classFQN)).toEqual([
            'A',
        ]);
        expect(
            registry.unregisterPath('c:\\project\\ATest.php').map((info) => info.classFQN),
        ).toEqual(['A']);
    });

    it('lists the dependents of classes through parents and traits, each once, nearest first', () => {
        const registry = new ClassRegistry();
        registry.register(classInfo({ uri: '/base.php', classFQN: 'Base', isAbstract: true }));
        registry.register(classInfo({ uri: '/trait.php', classFQN: 'T', kind: 'trait' }));
        registry.register(
            classInfo({ uri: '/mid.php', classFQN: 'Mid', parentFQN: 'Base', traitFQNs: ['T'] }),
        );
        registry.register(classInfo({ uri: '/leaf.php', classFQN: 'Leaf', parentFQN: 'Mid' }));
        registry.register(classInfo({ uri: '/user.php', classFQN: 'User', traitFQNs: ['T'] }));
        registry.register(classInfo({ uri: '/other.php', classFQN: 'Other' }));

        const fqns = (infos: ClassInfo[]) => infos.map((info) => info.classFQN);

        expect(fqns(registry.dependentsOf(registry.declaredIn('/base.php')))).toEqual([
            'Mid',
            'Leaf',
        ]);
        expect(fqns(registry.dependentsOf(registry.declaredIn('/trait.php')))).toEqual([
            'Mid',
            'User',
            'Leaf',
        ]);
        expect(
            fqns(
                registry.dependentsOf([
                    ...registry.declaredIn('/base.php'),
                    ...registry.declaredIn('/trait.php'),
                ]),
            ),
        ).toEqual(['Mid', 'User', 'Leaf']);
    });

    it('forgets every class when cleared', () => {
        const registry = new ClassRegistry();
        registry.register(
            classInfo({ uri: '/a.php', classFQN: 'A', parentFQN: 'Base', traitFQNs: ['T'] }),
        );

        registry.clear();
        registry.register(classInfo({ uri: '/b.php', classFQN: 'A', parentFQN: 'Other' }));

        expect(registry.get('A')?.uri).toBe('/b.php');
        expect(registry.declaredIn('/a.php')).toEqual([]);
        expect(registry.childrenOf('Base')).toEqual([]);
        expect(registry.usersOf('T')).toEqual([]);
    });

    it('keeps a class registered again in its first place', () => {
        const registry = new ClassRegistry();
        registry.register(
            classInfo({ uri: '/a.php', classFQN: 'A', parentFQN: 'Base', traitFQNs: ['T'] }),
        );
        registry.register(
            classInfo({ uri: '/b.php', classFQN: 'B', parentFQN: 'Base', traitFQNs: ['T'] }),
        );
        registry.register(
            classInfo({ uri: '/a.php', classFQN: 'A', parentFQN: 'Base', traitFQNs: ['T'] }),
        );

        expect(registry.childrenOf('Base').map((info) => info.classFQN)).toEqual(['A', 'B']);
        expect(registry.usersOf('T').map((info) => info.classFQN)).toEqual(['A', 'B']);
    });
});
