import { FilterStrategy } from './FilterStrategy';

const SPLIT_OR_DECODED = /[%\s"']/g;

export class ClassFilterStrategy extends FilterStrategy {
    filter() {
        const file = this.testDefinition.file?.replace(SPLIT_OR_DECODED, (char) =>
            this.encode(char),
        );

        return this.joinFilters(this.groupFilter(), file);
    }
}
