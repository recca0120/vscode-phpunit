import type { ClassDescriptor } from '../Interpreter/types';
import type { TestParser } from '../TestParser/TestParser';
import { isInsideDirectory, withLowerDrive } from '../utils';

export class ProviderFiles {
    private readonly classesIn = new Map<string, Promise<ClassDescriptor[]>>();
    private readonly usersByFile = new Map<string, Set<string>>();
    private readonly filesByUser = new Map<string, Set<string>>();

    constructor(private readonly testParser: TestParser) {}

    read(path: string, user: string): Promise<ClassDescriptor[]> {
        const file = withLowerDrive(path);
        this.addUser(file, user);

        const classes =
            this.classesIn.get(file) ?? this.testParser.readClasses(path).catch(() => []);
        this.classesIn.set(file, classes);

        return classes;
    }

    usersOf(path: string): string[] {
        return [...(this.usersByFile.get(withLowerDrive(path)) ?? [])];
    }

    usersInside(path: string): string[] {
        return this.filesInside(path).flatMap((file) => this.usersOf(file));
    }

    releaseUser(user: string): void {
        for (const file of this.filesByUser.get(user) ?? []) {
            const users = this.usersByFile.get(file);
            users?.delete(user);
            if (users?.size === 0) {
                this.usersByFile.delete(file);
                this.classesIn.delete(file);
            }
        }
        this.filesByUser.delete(user);
    }

    forget(path: string): void {
        this.classesIn.delete(withLowerDrive(path));
    }

    forgetInside(path: string): void {
        for (const file of this.filesInside(path)) {
            this.classesIn.delete(file);
        }
    }

    clear(): void {
        this.classesIn.clear();
        this.usersByFile.clear();
        this.filesByUser.clear();
    }

    private addUser(file: string, user: string): void {
        const users = this.usersByFile.get(file) ?? new Set<string>();
        this.usersByFile.set(file, users.add(user));

        const files = this.filesByUser.get(user) ?? new Set<string>();
        this.filesByUser.set(user, files.add(file));
    }

    private filesInside(path: string): string[] {
        return [...this.usersByFile.keys()].filter((file) =>
            isInsideDirectory(withLowerDrive(path), file),
        );
    }
}
