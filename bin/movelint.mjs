#!/usr/bin/env node
import { main } from '../src/cli.mjs';

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error('movelint: ' + error.message.replace(/[\0-\x1f\x7f]/gu,' '));
  process.exitCode = 2;
}
