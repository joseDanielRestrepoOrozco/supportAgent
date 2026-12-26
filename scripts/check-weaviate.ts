import { connectToLocal } from '@weaviate/node';
import { loadWeaviateConfig } from '../src/core/config.js';

const client = await connectToLocal(loadWeaviateConfig());

try {
  const ready = await client.isReady();
  process.stdout.write(`${String(ready)}\n`);
  process.exitCode = ready ? 0 : 1;
} finally {
  await client.close();
}
