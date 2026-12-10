#!/usr/bin/env node
import { buildProject, extractProject } from '../src/index.js';

const help = `scratch-js-sb3-converter build <project.js> -o <file.sb3>
scratch-js-sb3-converter extract <file.sb3> -o <new-directory>`;
const [command, input, opt, output, ...rest] = process.argv.slice(2);
if (command === '--help' || command === '-h') {
  console.log(help);
} else if (!['build','extract'].includes(command) || !input || !['-o','--output'].includes(opt) || !output || rest.length) {
  console.error(help);
  process.exitCode = 2;
} else {
  try {
    if (command === 'build') buildProject(input, output);
    else for (const warning of extractProject(input, output)) console.warn(warning);
    console.log(output);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
