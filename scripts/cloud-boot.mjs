// Starts the online console inside the container: open the console database, then run the console.
import { restore } from './lib/cloudstate.mjs';

process.env.MOONLOOM_CLOUD = '1';
await restore();
await import('../console/server/index.mjs');
