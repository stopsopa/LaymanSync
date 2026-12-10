import fs from "node:fs";
import { fileURLToPath } from "node:url";

import type { DriveCompressionOptions } from "./commonTypes.js";

import driveCompression from "./driveCompression.js";

import type { ProgressData, MainTypes } from "./commonTypes.js";

const __filename = fileURLToPath(import.meta.url);

export default async function driveCompressionMultiple(options: DriveCompressionOptions[]) {
  for (const [i, option] of options.entries()) {
    try {
      await driveCompression(option);
    } catch (e) {
      console.log(`driveCompressionMultiple(${i}) catch error: ${e}`);
    }
  }
}

// Integration for CI/CD or CLI usage: outputs the path to stdout
const isMain = process.argv[1] && process.argv[1] === __filename;

if (isMain) {
  try {
    const configFile = process.argv[2];

    // throw when file doesn't exist
    if (!fs.existsSync(configFile)) {
      throw new Error(`File not found: ${configFile}`);
    }

    // a file which is not valid JSON is an error, not an empty list of entries
    const config: MainTypes[] = JSON.parse(fs.readFileSync(configFile, "utf-8"));
    console.log(`configFile >${configFile}<`);

    console.log("config", config);

    const options = config.map((o: MainTypes, i: number): DriveCompressionOptions => {
      const option: DriveCompressionOptions = {
        ...o,

        progressEvent: (_data: ProgressData) => {
          // console.log(`progressEvent(${i}):`, _data);
        },
        log: (_line) => {
          // console.log(`log(${i}):`, _line);
        },
        end: (error, duration) => {
          console.log(`end(${i}):`, error, duration);
        },
      };

      return option;
    });

    await driveCompressionMultiple(options);
  } catch (e) {
    if (e instanceof Error) e.message = `driveCompressionMultiple.ts error: ${e.message}`;

    throw e;
  }
}
