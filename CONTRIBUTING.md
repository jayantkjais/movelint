# Contributing to MoveLint

The most useful test case is two filenames, the smallest rule that behaves unexpectedly, and what GitHub or your local tool actually did. Replace any internal names or email addresses. Please omit private workflow contents and instruction text.

Use Node.js 22 or newer, Git, and Chrome for the browser smoke test.

```sh
npm ci --ignore-scripts
npm test
npm run build
node scripts/smoke.mjs
```

Add pattern tests to `tests/pattern.test.mjs`, rule combination tests to `tests/coverage.test.mjs`, and real Git cases to `tests/git.test.mjs`. For changes to the matcher, include a positive example and a near miss. Keep the browser example and CLI on the same comparison engine.

Use fixtures that run without accounts or network access. If the expected result depends on permissions or runner settings, document that limitation and report uncertainty.
