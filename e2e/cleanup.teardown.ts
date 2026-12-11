import { test as teardown } from "@playwright/test";
import { removeTestData } from "./support/database";
import { removeRun } from "./support/run";

teardown("remove the rows and accounts of the browser tests", async () => {
  await removeTestData();
  await removeRun();
});
