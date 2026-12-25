import { isPest } from '../../TestIdentifier/isPest';
import type { LocationHintParser } from './LocationHintParser';
import { PestLocationHintParser } from './PestLocationHintParser';
import { PHPUnitLocationHintParser } from './PHPUnitLocationHintParser';

const pestLocationHintParser = new PestLocationHintParser();
const phpunitLocationHintParser = new PHPUnitLocationHintParser();

export const LocationHintParserFactory = {
    create(locationHint: string): LocationHintParser {
        return isPest(locationHint) ? pestLocationHintParser : phpunitLocationHintParser;
    },
};
