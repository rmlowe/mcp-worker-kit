import { checkWorker } from './contract.js';
import worker from '../.baselines/tfl-mcp/src/index.js';

await checkWorker(worker, 'tfl-mcp', ['plan_journey', 'get_line_status'], {
  name: 'get_line_status', arguments: { lineIds: ['northern'] },
});
