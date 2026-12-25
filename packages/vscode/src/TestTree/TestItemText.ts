import { type TestDefinition, TestType } from '@vscode-phpunit/phpunit';

type Annotations = NonNullable<TestDefinition['annotations']>;

const TYPE_ICONS: Record<TestType, string> = {
    [TestType.workspace]: '$(folder)',
    [TestType.testsuite]: '$(symbol-namespace)',
    [TestType.namespace]: '$(symbol-namespace)',
    [TestType.class]: '$(symbol-class)',
    [TestType.method]: '$(symbol-method)',
    [TestType.describe]: '$(symbol-class)',
    [TestType.dataset]: '$(symbol-enum-member)',
};

const ANNOTATION_ICONS: [keyof Annotations, string][] = [
    ['only', '$(target)'],
    ['skipped', '$(circle-slash)'],
    ['todo', '$(issue-draft)'],
    ['conditionalSkip', '$(question)'],
    ['dataProvider', '$(symbol-enum)'],
    ['browserTest', '$(globe)'],
];

export const icon = (type: TestType): string => TYPE_ICONS[type] ?? '';

export class TestItemText {
    private readonly annotations: Annotations;
    private readonly mainAnnotation: keyof Annotations | undefined;
    private readonly icon: string;

    constructor(private readonly test: TestDefinition) {
        this.annotations = test.annotations ?? {};
        const [name, annotationIcon] =
            ANNOTATION_ICONS.find(
                ([key]) => test.type === TestType.method && this.annotations[key],
            ) ?? [];
        this.mainAnnotation = name;
        this.icon = annotationIcon ?? icon(test.type);
    }

    label(): string {
        return this.icon ? `${this.icon} ${this.test.label}` : this.test.label;
    }

    description(): string | undefined {
        if (this.mainAnnotation === 'conditionalSkip') {
            return this.annotations.conditionalSkip === 'onCi' ? 'skips on CI' : 'skips locally';
        }

        return this.annotations.todo ? this.todoDescription() : undefined;
    }

    private todoDescription(): string | undefined {
        const { todoAssignee, todoIssue } = this.annotations;
        const parts = [
            ...(todoAssignee ? [`assigned: ${todoAssignee}`] : []),
            ...(todoIssue ? [`issue #${todoIssue}`] : []),
        ];

        return parts.join(', ') || undefined;
    }
}
