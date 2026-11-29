import { defineConfig } from '@vscode/test-cli';
import * as os from 'os';
import * as path from 'path';

//short folder for the test data, a long project path breaks the tests
const userDataDir = path.join(os.tmpdir(), 'pcdit-tutor-test');

export default defineConfig({
	files: 'out/test/**/*.test.js',
	launchArgs: ['--user-data-dir', userDataDir],
});
