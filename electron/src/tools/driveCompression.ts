import { spawn } from "node:child_process";
import generateRcloneParams, { generateRcloneParamsStrings } from "./generateRcloneParams.js";
import { timeHumanReadable } from "./timeHumanReadable.js";
import { determineBinaryAbsolutePath } from "./determineBinaryAbsolutePath.js";
import { escapeFilePath } from "./escapeFilePath.js";
import { LogBufferer } from "./LogBufferer.js";
import { parseProgressPercent, isStatsLine } from "./parseProgress.js";

import type { DriveCompressionOptions } from "./commonTypes.js";

/**
 * Executes a single rclone command and tracks its progress.
 */
export default async function driveCompression(options: DriveCompressionOptions) {
  const { source, target, progressEvent, log, end } = options;
  const logBufferer = new LogBufferer(log);

  /**
   * Internal state to avoid duplicate progress events if needed,
   * although rclone with 1s stats interval is fine.
   */
  let lastPercent = "";
  function processOneLog(line: string) {
    // Parse progress from rclone aggregate stats line (see parseProgress.ts)
    const percent = parseProgressPercent(line);
    if (percent !== null) {
      const match = [line, String(percent)];
      // Trigger progressEvent only if the percentage changed
      if (match[1] !== lastPercent) {
        lastPercent = match[1];

        const progressPercentNum = parseInt(match[1], 10);

        const now = Date.now();
        const totalTimePassedMs = now - startTime;

        let estimatedRemainingTimeMs = 0;
        let estimatedTotalTimeMs = 0;

        if (progressPercentNum > 0) {
          const totalMs = (totalTimePassedMs / progressPercentNum) * 100;
          estimatedTotalTimeMs = Math.round(totalMs);
          estimatedRemainingTimeMs = Math.round(totalMs - totalTimePassedMs);
        }

        if (progressEvent) {
          progressEvent({
            progressPercentHuman: `${match[1]}%`,
            totalTimePassedHuman: timeHumanReadable(totalTimePassedMs),
            estimatedTotalTimeHuman: progressPercentNum > 0 ? timeHumanReadable(estimatedTotalTimeMs) : "?",
            estimatedRemainingTimeHuman: progressPercentNum > 0 ? timeHumanReadable(estimatedRemainingTimeMs) : "?",
          });
        }
      }
    }
  }

  let mainExec;
  let action, flags, sourcePath, destPath;
  try {
    mainExec = determineBinaryAbsolutePath();

    [action, flags, sourcePath, destPath] = generateRcloneParams({
      source,
      target,
      delete: options.delete ?? false,
    });
  } catch (e) {
    end(e instanceof Error ? e.message : String(e), "0.0s");
    return;
  }

  const args = [action, ...flags, sourcePath, destPath];

  const startTime = Date.now();

  return new Promise<void>((resolve) => {
    try {
      const child = spawn(mainExec, args, { signal: options.signal });

      // after abort both "error" and "close" are emitted: end() has to be called only once
      let ended = false;

      let stdoutRemainder = "";
      let stderrRemainder = "";

      logBufferer.collect(
        `${escapeFilePath(mainExec)} ${generateRcloneParamsStrings({
          source,
          target,
          delete: options.delete ?? false,
        })}`,
      );

      const handleData = (data: Buffer, isStdout: boolean) => {
        const text = (isStdout ? stdoutRemainder : stderrRemainder) + data.toString();
        const lines = text.split(/\r?\n/);
        const remainder = lines.pop() || "";

        if (isStdout) {
          stdoutRemainder = remainder;
        } else {
          stderrRemainder = remainder;
        }

        for (const line of lines) {
          if (!line.trim()) continue;

          // every line is checked for progress, also when no log callback was given
          processOneLog(line);

          // the stats line comes every second and is already shown as the progress bar:
          // in the log it would be 3600 lines of noise per hour
          if (isStatsLine(line)) continue;

          logBufferer.collect(line);
        }
      };

      child.stdout.on("data", (data) => handleData(data, true));
      child.stderr.on("data", (data) => handleData(data, false));

      child.on("error", (err) => {
        if (ended) return;
        ended = true;
        logBufferer.flush();
        const duration = timeHumanReadable(Date.now() - startTime);
        end(err.message, duration);
        resolve();
      });

      child.on("close", (code) => {
        if (ended) return;
        ended = true;
        // Process remaining content if any
        if (stdoutRemainder) logBufferer.collect(stdoutRemainder);
        if (stderrRemainder) logBufferer.collect("[stderr] " + stderrRemainder);

        logBufferer.flush();

        const duration = timeHumanReadable(Date.now() - startTime);
        if (code === 0) {
          end(null, duration);
        } else {
          // Collect some stderr for context if available
          end(`Process exited with code ${code}`, duration);
        }
        resolve();
      });
    } catch (e) {
      logBufferer.flush();
      end(e instanceof Error ? e.message : String(e), "0.0s");
      resolve();
    }
  });
}
