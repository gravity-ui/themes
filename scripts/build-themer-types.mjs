import {copyFile, cp} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, extname, join} from 'node:path';

const require = createRequire(import.meta.url);
const themer = dirname(require.resolve('@gravity-ui/uikit-themer'));
const output = new URL('../dist/themer-types/', import.meta.url);

// Ship Themer's option types with the CommonJS declarations for Node16 consumers.
await cp(themer, output, {
    recursive: true,
    filter: (file) => !extname(file) || file.endsWith('.d.ts'),
});
await copyFile(join(themer, '../LICENSE'), new URL('LICENSE', output));
