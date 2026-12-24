// Emit JSON Lines without creating a second editable copy of the dictionary.
import { corpus } from './retrieve.js';
import {library} from './retrieved/index.js';
for (const row of [...corpus,...library])
  process.stdout.write(JSON.stringify(row) + '\n');
