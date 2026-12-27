// Keeps a tool that opens a browser from taking the whole computer.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** An installed browser, or undefined. CHROME=/path/to/chrome chooses another. */
export const installedBrowser = () => [process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find((p) => fs.existsSync(p));

/** Call it before the browser starts, which inherits it: on Windows both keep to two cores. ALL_CORES=1 lifts that. */
export function keepToTwoCores() {
  if (process.platform !== 'win32' || process.env.ALL_CORES) return;
  try { execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).ProcessorAffinity = 3`], { stdio: 'ignore' }); }
  catch { console.log('Could not keep to two cores'); }
}

/** Flags for drawing: on the graphics card, or on the processor with SOFTWARE=1 and on build servers, which have no card. */
export const drawingFlags = () => ['--ignore-gpu-blocklist',
  ...(process.env.SOFTWARE || process.env.CI ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
