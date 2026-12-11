import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

// What the setup of a run leaves for the tests, in a folder that git ignores.

const AUTH_DIR = "e2e/.auth";
/** The session of the planner, signed in once through the app. */
export const STORAGE_STATE = `${AUTH_DIR}/state.json`;
const RUN_FILE = `${AUTH_DIR}/run.json`;

/** The planner account of this run; `id` goes into the names of every row the run creates. */
export interface Run {
  id: number;
  email: string;
  password: string;
}

export async function writeRun(run: Run): Promise<void> {
  await mkdir(AUTH_DIR, { recursive: true });
  await writeFile(RUN_FILE, JSON.stringify(run));
}

export async function readRun(): Promise<Run> {
  return JSON.parse(await readFile(RUN_FILE, "utf8")) as Run;
}

export async function removeRun(): Promise<void> {
  await rm(AUTH_DIR, { recursive: true, force: true });
}
