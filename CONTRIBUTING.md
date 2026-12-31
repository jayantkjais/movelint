# Contributing to MoveLint

The most useful test case is two filenames, the smallest rule that behaves unexpectedly, and what GitHub or your local tool actually did. Replace any internal names or email addresses. Please omit private workflow contents and instruction text.

Use Node.js 22 or newer, Git, and Chrome for the browser smoke test.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run test:web
```

Add pattern tests to `tests/pattern.test.mjs`, rule combination tests to `tests/coverage.test.mjs`, and real Git cases to `tests/git.test.mjs`. For changes to the matcher, include a positive example and a near miss. Keep the browser example and CLI on the same comparison engine.

Folder indexing tests live in `tests/folder.test.mjs`. Keep the browser and Git snapshots consistent. `scripts/folder-smoke.mjs` verifies a real local folder, compares destinations, checks downloads and confirms file contents stay unchanged. After a visible change, run `npm run previews` and review all light and dark screenshots in `docs/brand/`.

Use fixtures that run without accounts or network access. If the expected result depends on permissions or runner settings, document that limitation and report uncertainty.
