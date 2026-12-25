import { datasetNaming } from '../../Dataset/DatasetNaming';
import { DescribeFilterStrategy } from './DescribeFilterStrategy';

export class DatasetFilterStrategy extends DescribeFilterStrategy {
    protected filterArgument(filter: string) {
        return `--filter='/${filter}$/'`;
    }

    protected methodNamePattern() {
        const { id, reportedName } = this.testDefinition;
        const { dataset } = datasetNaming.parse(reportedName ?? id ?? '');

        const escapedMethod = this.escapedMethodName().replace(/'/g, "\\'");
        return `${escapedMethod}${dataset.replace(/[.*+?^${}()|[\]\\/']/g, '\\$&')}`;
    }
}
