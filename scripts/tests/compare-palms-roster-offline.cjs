// Existing dependency only. No shell-specific compiler-option quoting required.
require('ts-node').register({ compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
require('./compare-palms-roster-offline.ts').runComparisonCli();
