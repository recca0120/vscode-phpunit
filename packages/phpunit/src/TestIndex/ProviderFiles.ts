import type { ClassDescriptor } from '../Interpreter/types';
import { isInsideDirectory, Multimap, withLowerDrive } from '../utils';
import type { PhpFileReader } from './PhpFileReader';

export class ProviderFiles {
    private readonly classesIn = new Map<string, Promise<ClassDescriptor[]>>();
    private readonly usersByFile = new Multimap<string, string>();
    private readonly filesByUser = new Multimap<string, string>();

    constructor(private readonly files: PhpFileReader) {}

    read(path: string, user: string): Promise<ClassDescriptor[]> {
        const file = withLowerDrive(path);
        this.usersByFile.add(file, user);
        this.filesByUser.add(user, file);

        const classes = this.classesIn.get(file) ?? this.files.readClasses(path).catch(() => []);
        this.classesIn.set(file, classes);

        return classes;
    }

    usersOf(path: string): string[] {
        return this.usersByFile.get(withLowerDrive(path));
    }

    usersInside(path: string): string[] {
        return this.filesInside(path).flatMap((file) => this.usersOf(file));
    }

    releaseUser(user: string): void {
        for (const file of this.filesByUser.get(user)) {
            this.usersByFile.remove(file, user);
            if (!this.usersByFile.has(file)) {
                this.classesIn.delete(file);
            }
        }
        this.filesByUser.removeAll(user);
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

    private filesInside(path: string): string[] {
        return this.usersByFile
            .keys()
            .filter((file) => isInsideDirectory(withLowerDrive(path), file));
    }
}
