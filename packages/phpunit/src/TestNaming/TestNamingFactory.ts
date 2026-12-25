import { isPest } from './isPest';
import { PestNaming } from './PestNaming';
import { PHPUnitNaming } from './PHPUnitNaming';

const pestNaming = new PestNaming();
const phpunitNaming = new PHPUnitNaming();

export const TestNamingFactory = {
    isPest,

    create(text: string) {
        return TestNamingFactory.isPest(text) ? pestNaming : phpunitNaming;
    },
};
