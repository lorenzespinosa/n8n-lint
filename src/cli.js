#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { Linter } from './linter.js';
import { discoverFiles } from './utils.js';
import { reportResults, reportJSON, reportHTML } from './reporter.js';
import { loadCliConfig, resolveRuleSettings, parseRuleFlag, ConfigError } from './config.js';
import { fixFile } from './fixer.js';

const args = process.argv.slice(2);

/** Output formats accepted by --format. text is the default. */
const FORMATS = ['text', 'json', 'html'];

// Parse flags
const flags = {
  quiet: args.includes('--quiet') || args.includes('-q'),
  fix: args.includes('--fix'),
  fixDryRun: args.includes('--fix-dry-run'),
  help: args.includes('--help') || args.includes('-h'),
  config: args.includes('--config') ? args[args.indexOf('--config') + 1] : null,
  printConfig: args.includes('--print-config'),
};

if (args.includes('--version')) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
  process.exit(0);
}

// Resolve --format <text|json|html>; a missing or unknown value is a usage error
let format = 'text';
if (args.includes('--format')) {
  const value = args[args.indexOf('--format') + 1];
  if (!value || value.startsWith('-')) {
    console.error(`Usage error: --format expects one of: ${FORMATS.join(', ')}`);
    process.exit(2);
  }
  if (!FORMATS.includes(value)) {
    console.error(`Usage error: unknown format ${JSON.stringify(value)}. Expected one of: ${FORMATS.join(', ')}`);
    process.exit(2);
  }
  format = value;
}

// Collect repeatable --rule values (validated after the help branch)
const ruleFlagValues = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--rule') continue;
  const value = args[i + 1];
  if (!value || value.startsWith('-')) {
    console.error('Config error: --rule expects a value like BP-05=error');
    process.exit(2);
  }
  ruleFlagValues.push(value);
}

// Resolve --config <path>; a missing value is a usage error, not silent discovery
if (args.includes('--config')) {
  const value = args[args.indexOf('--config') + 1];
  if (!value || value.startsWith('-')) {
    console.error('Usage error: --config expects a file path');
    process.exit(2);
  }
}

let maxWarnings = Infinity;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg !== '--max-warnings' && !arg.startsWith('--max-warnings=')) continue;
  const value = arg === '--max-warnings' ? args[i + 1] : arg.slice('--max-warnings='.length);
  maxWarnings = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(maxWarnings)) {
    console.error(`Usage error: --max-warnings expects a non-negative integer up to ${Number.MAX_SAFE_INTEGER}`);
    process.exit(2);
  }
}

// Remove flags from args to get paths
const flagsWithValues = new Set(['--format', '--config', '--rule', '--max-warnings']);
const paths = args.filter((a, i) => {
  if (a.startsWith('--') || a.startsWith('-')) return false;
  // Skip values that follow flags expecting a value
  if (i > 0 && flagsWithValues.has(args[i - 1])) return false;
  return true;
});

if (flags.help || (paths.length === 0 && !flags.printConfig)) {
  console.log(`
n8n-lint - Validate n8n workflow JSON files

Usage:
  n8n-lint <file-or-directory> [options]

Examples:
  n8n-lint workflows/my-workflow.json
  n8n-lint workflows/
  n8n-lint .
  n8n-lint --format json workflows/
  n8n-lint --format html workflows/ > report.html
  n8n-lint --fix-dry-run workflows/
  n8n-lint --print-config
  n8n-lint --rule BP-05=error workflows/

Options:
  --quiet, -q          Hide clean files and fix hints in text output
  --max-warnings <N>   Fail above N warnings (also --max-warnings=N, default: unlimited)
  --format <type>      Output format: text (default), json, or html
  --fix                Auto-fix safe issues (strip instanceId, set active:false)
  --fix-dry-run        Print a unified diff of what --fix would change; writes nothing
  --config <path>      Path to .n8nlintrc.json config file
  --rule <id>=<level>  Override one rule (repeatable), e.g. --rule BP-05=error
  --print-config       Print the resolved config as JSON and exit 0
  --version            Print the version and exit 0
  --help, -h           Show this help

Output formats:
  text   Colored terminal output with a summary line (default)
  json   Stable array: [{ file, issues: [{ ruleId, severity, message, node, fix }] }]
  html   One self-contained HTML report on stdout (inline CSS, no scripts)

Auto-fix:
  --fix is idempotent: a second run reports no changes and writes nothing.
  --fix-dry-run wins over --fix and "fix": true, so nothing is ever written.
  Files with unresolved merge conflict markers (<<<<<<<, =======, >>>>>>>)
  are refused in both modes.

Config (.n8nlintrc.json), discovered from the current directory upward:
  {
    "profiles": ["strict"],
    "rules": {
      "BP-01": "off",       // disable rule
      "SEC-02": "warn",     // override severity
      "BP-05": "error"      // override severity
    },
    "fix": false
  }

Profiles:
  default   Built-in severities for every rule
  strict    Every rule is reported as an error
  security  Only security rules, all as errors

Precedence: built-in severities < profiles < rules entries < --rule flags.
Invalid configs (unknown rule ids, bad severity values, unknown profiles)
fail with exit code 2.

Exit codes:
  0  no errors and within the warning budget, if set
  1  one or more error-severity findings or --max-warnings exceeded
  2  usage, config, or file errors (bad flags, invalid config, missing paths),
     or no n8n workflow among the files, so nothing was checked

Rules:
  SCHEMA-01  Valid JSON syntax
  SCHEMA-02  Required top-level fields
  SCHEMA-03  Node required fields
  SCHEMA-04  Orphaned connections
  SEC-01     Credential leaks
  SEC-02     meta.instanceId present
  SEC-03     Root-level id present
  SEC-04     Auth tokens in URLs
  SEC-05     Credential name leaks
  BP-01      active: true (should be false)
  BP-02      Deprecated Function node
  BP-03      Orphaned/unconnected nodes
  BP-04      Duplicate node names
  BP-05      HTTP Request without error handling
  BP-06      Large workflow (>50 nodes)
  BP-07      Infinite loop risk
`);
  process.exit(0);
}

// Load config: explicit --config path, else nearest .n8nlintrc.json upward
let configFile;
let config;
let cliRules;
try {
  ({ configFile, config } = loadCliConfig(flags.config));
  cliRules = ruleFlagValues.map(parseRuleFlag);
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  console.error(`Config error: ${err.message}`);
  process.exit(2);
}

// Resolve built-in severities < profiles < rules < --rule flags
const resolved = resolveRuleSettings({
  profiles: config.profiles,
  rules: config.rules,
  cliRules,
});

// --print-config: dump the effective config for CI debugging and stop
if (flags.printConfig) {
  console.log(JSON.stringify({
    configFile,
    profiles: config.profiles,
    fix: flags.fix || config.fix,
    rules: resolved.rules,
  }, null, 2));
  process.exit(0);
}

// Merge --fix flag (CLI flag overrides config); --fix-dry-run never writes
const shouldFix = flags.fix || config.fix;

// Discover files
let files = [];
for (const p of paths) {
  try {
    files.push(...discoverFiles(p));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

if (files.length === 0) {
  console.error('No JSON files found');
  process.exit(2);
}

// Auto-fix pass (runs before lint so lint shows clean results). In dry-run
// mode the would-be changes are printed as a unified diff and nothing is
// written, so the lint report below reflects the files as they are.
// Fix diagnostics go to stderr under json/html so machine output stays parseable.
let hadFixError = false;
if (shouldFix || flags.fixDryRun) {
  const emit = format === 'text' ? console.log : console.error;
  for (const file of files) {
    const { fixed, changes, error, diff } = fixFile(file, { dryRun: flags.fixDryRun });
    if (error) {
      hadFixError = true;
      console.error(`Fix error (${file}): ${error}`);
    } else if (flags.fixDryRun) {
      if (diff) emit(diff.trimEnd());
    } else if (fixed && !flags.quiet) {
      emit(`Fixed: ${file}`);
      for (const change of changes) {
        emit(`  → ${change}`);
      }
    }
  }
}

// Lint
const linter = new Linter({
  disabledRules: [...resolved.disabledRules],
  severityOverrides: resolved.severityOverrides,
});
const allResults = linter.lintFiles(files);

// Report
let totalErrors;
if (format === 'json') {
  ({ totalErrors } = reportJSON(allResults));
} else if (format === 'html') {
  ({ totalErrors } = reportHTML(allResults));
} else {
  ({ totalErrors } = reportResults(allResults, { quiet: flags.quiet }));
}

// Count resolved warnings independently of the output format.
let totalWarnings = 0;
if (maxWarnings !== Infinity) {
  for (const { results, skipped } of allResults) {
    if (!skipped) totalWarnings += results.filter(r => r.severity === 'warning').length;
  }
}

// A failed fix pass is a file error and wins over finding counts.
const overBudget = totalWarnings > maxWarnings;
if (overBudget) {
  console.error(`Warning limit exceeded: ${totalWarnings} found, ${maxWarnings} allowed.`);
}
// Skipping every file must not look like a pass: say so and fail.
const checkedNothing = allResults.every(r => r.skipped);
if (checkedNothing) {
  console.error(
    `Nothing was checked: ${files.length} JSON file${files.length !== 1 ? 's' : ''} found, none is a single n8n workflow.\n` +
    'A file holding a list of workflows is not read. Export one file per workflow, for example: n8n export:workflow --all --separate'
  );
}
const failed = totalErrors > 0 || overBudget;
process.exit(hadFixError || checkedNothing ? 2 : failed ? 1 : 0);
