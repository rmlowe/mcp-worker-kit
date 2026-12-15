import { checkWorker } from './contract.js';
import worker from '../.baselines/lastfm-mcp/src/index.js';

await checkWorker(worker, 'lastfm-mcp', ['get_listening_profile'], {
  name: 'get_listening_profile', arguments: {},
});
