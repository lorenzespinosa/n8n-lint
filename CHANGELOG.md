# Changelog

All notable changes to this project are documented here. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.1.0] - 2026-12-24

### Added
- First release on the npm registry, as `@lorenzespinosa/n8n-lint`: `npx @lorenzespinosa/n8n-lint` and `npm install -g @lorenzespinosa/n8n-lint`. The command is still `n8n-lint`.
- `--max-warnings <N>` fails the run with exit code `1` when there are more than `N` warnings.
- `--version` prints the version. The bug report form already asked for it.

### Security
- The GitHub Action runs its own checked-out copy with the locked dependencies (`npm ci --ignore-scripts`). Before this it fetched the linter again with `npx` by ref name, which ran the upstream default branch for `uses: ./` and when `github.action_ref` was empty, not the version the caller pinned.

### Fixed
- A run that checks nothing now exits `2` with a message on stderr. Before this, a file holding a list of workflows, or a folder with no workflow in it, was skipped and the run exited `0` as if it had passed.
- BP-05 no longer warns on HTTP Request nodes whose `onError` setting is `continueRegularOutput` or `continueErrorOutput`. Current n8n exports store the "On Error" choice there instead of the legacy `continueOnFail` flag, so those nodes were reported as unhandled. `onError: stopWorkflow` (the default) is still reported.

### Changed
- Finding messages use a semicolon where they used an em dash, for example `meta.instanceId found: "a1b2c3d4..."; strip before sharing`. Rule ids, severities, exit codes, and JSON fields are unchanged. A test now checks that messages stay plain.
- README: a verified quick start with real sample output, why the tool exists, limitations, related tools, and support and contact.
- CI runs on Node 18, 20, 22, and 24 with current action versions, and weekly update checks now cover the actions too.

## [3.0.0] - 2026-11-08

### Added
- `.n8nlintrc.json` discovery from the current working directory upward; the nearest file wins, and `--config PATH` still pins an exact file
- Profiles as rule packs: `default` (built-in severities), `strict` (every rule an error, including rules that normally warn), and `security` (only security rules, all errors). Multiple profiles compose in the order listed
- `--print-config`: prints the resolved config (discovered file + profiles + CLI overrides) as JSON and exits 0, for CI-friendly debugging
- `--rule <id>=<off|warn|error>`: repeatable CLI rule override that wins over any config file entry
- Strict config validation with clear `Config error:` messages and exit code 2: unknown rule ids, bad severity values, unknown profile names, unknown top-level keys, non-object roots, and invalid JSON
- Central rule catalog in `src/rules/index.js`, shared by the linter, config validation, and profiles, so new rules join the packs automatically
- `--format text|json|html` reporter selection: `text` is the existing terminal output, `json` prints the documented stable findings array (fields and semantics in the README), and `html` prints one self-contained report (inline CSS, no scripts, no external resources) that can be redirected to a file. Unknown or missing format values fail with exit code 2
- Reusable GitHub Action (`action.yml`): a composite action that runs the linter via `npx` with a `workflows` glob input (default `**/*.json`) and a `format` input (default `text`); it fails the step on error-severity findings and on misconfiguration. `.github/workflows/lint-example.yml` demonstrates it by linting this repository's `examples/` on push
- `--fix-dry-run`: prints a unified diff of everything `--fix` would change and writes nothing; it wins over `--fix` and over `fix: true` in the config. Backed by a dependency-free unified diff generator (`src/diff.js`)
- `--fix` hardening: fixes are idempotent (a second run reports no changes and writes nothing), and files with unresolved merge conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`, `|||||||`) are refused in both fix and dry-run modes

### Changed
- Rule severity precedence is now explicit: built-in severities, then profiles, then `rules` entries from the config file, then `--rule` flags
- Exit code 2 now covers config errors as well as usage errors; findings still exit 1 purely by severity
- Test count: 21 to 279 (config discovery, validation, profile composition, CLI precedence, print-config, output formats and format validation, action/workflow YAML validation, fixer idempotence, dry-run diffs, and conflict-marker refusal coverage)

### Fixed
- `npm test` only executed `test/rules/linter.test.js` because the `test/**/*.test.js` glob does not expand recursively in plain `sh`; the script now discovers every test file under `test/`

### Breaking
- Severity values in config files must now be exactly `"off"`, `"warn"`, or `"error"`. The legacy `"warning"` and `false` values are rejected with exit code 2
- Unknown top-level config keys are rejected instead of silently ignored
- `SCHEMA-01` (JSON syntax) cannot be disabled or re-leveled, since parsing happens before rule evaluation; configuring it is a config error

## [1.3.0] - 2025-08-12

### Added
- GitHub Actions CI workflow (`npm ci` + `npm test` on a Node 18 + 20 matrix) on push/PR to `main`
- Dedicated test coverage for the 6 previously-untested rules: SCHEMA-03, SEC-03, SEC-04, SEC-05, BP-06, BP-07 (every rule now has a focused test)
- New fixtures: `node-missing-fields`, `root-id`, `url-token`, `credential-name`, `large-workflow`, `infinite-loop`
- `examples/` directory with a clean workflow and an intentionally-flawed workflow demonstrating the linter
- CI status badge in the README

### Changed
- Test count: 13 → 21
- Synced `package.json` version with the changelog history
- Corrected the README sample output to match real linter formatting

## [1.2.0] - 2025-07-01

### Added
- README with comprehensive rule reference, CI examples, architecture diagram
- CONTRIBUTING.md with rule development guide
- Related projects section linking to n8n template repos
- Issue templates (bug report + rule request)

## [1.1.0] - 2025-05-20

### Added
- `.n8nlintrc.json` config file support (enable/disable/override severity per rule)
- `--fix` flag: auto-strips meta.instanceId, root-level id, sets active:false
- `--format json`: machine-readable JSON output for CI pipelines
- `--quiet` / `-q`: show only errors
- `--config <path>`: custom config file path
- BP-05: HTTP Request nodes without error handling detection
- BP-06: Large workflow detection (>50 nodes)
- BP-07: Infinite loop risk detection (cycle DFS with termination condition check)

### Changed
- Rule count: 13 → 16
- Test count: 11 → 13

## [1.0.0] - 2025-04-15

### Added
- Core linting engine with 13 rules
- Schema rules: SCHEMA-01 (JSON syntax), SCHEMA-02 (required fields), SCHEMA-03 (node fields), SCHEMA-04 (orphaned connections)
- Security rules: SEC-01 (credential leaks), SEC-02 (instanceId), SEC-03 (root id), SEC-04 (URL tokens), SEC-05 (credential names)
- Best practice rules: BP-01 (active flag), BP-02 (deprecated nodes), BP-03 (orphaned nodes), BP-04 (duplicate names)
- Colored terminal output with per-file results
- Summary line (files checked, errors, warnings)
- Exit code 1 on errors for CI integration
- Test suite with fixtures for every rule
