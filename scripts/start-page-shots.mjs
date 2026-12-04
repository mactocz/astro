// The visual gate of the views that read the design tokens: screenshots taken in a headless Chromium browser (Edge by
// default) over the DevTools protocol, with no dependency. For a change of the look, run it before and after and compare
// the two folders. There are two sets: `start` (the start page `/` and the pages its tokens and focus ring reach) and
// `auth` (the sign-in and set-password pages in their states, and one form of the planner, which shares their fields).
//
// Run against a live server (`npm run build` and `npm run preview`, so the code that ships and no dev toolbar):
//   BASE_URL=http://localhost:4321 SUPABASE_URL=<API_URL> SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY> \
//     node scripts/start-page-shots.mjs --out <dir> [--only start|auth]
// Without SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY it takes the anonymous pages only. BROWSER_PATH names another
// browser. With them it creates a planner account and an account with no role through the admin API and removes both
// again, so, like the smoke test, it refuses to run against anything but a local app and a local Supabase. No page with
// the data of an employee is on its list, because screenshots go into the repository.

import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const { BASE_URL = "http://localhost:4321", SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const BROWSER_PATH = process.env.BROWSER_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const DESKTOP = 1280;
const MOBILE = 390;
const HEIGHT = 900;
// What a page gets to hydrate after it has loaded, and an element to finish its transition.
const HYDRATE_MS = 1500;
const TRANSITION_MS = 500;
// Room around an element in a focus or hover shot, so that a ring outside it is in the picture.
const PADDING = 16;
const HOVER_TARGETS = `[...document.querySelectorAll("a[href], button")].filter((element) => element.checkVisibility())`;

function abort(message) {
  console.error(`shots: ${message}`);
  process.exit(1);
}

// Runs before the first request, so neither the service-role key nor a throwaway account can reach a hosted project.
function localOrigin(name, value) {
  const url = URL.canParse(value) ? new URL(value) : abort(`${name} is not a valid URL`);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    abort(`refusing to run: ${name} host must be 127.0.0.1 or localhost (got ${url.hostname})`);
  }
  return url.origin;
}

const SETS = ["start", "auth"];
const USAGE = "usage: node scripts/start-page-shots.mjs --out <dir> [--only start|auth]";

const outFlag = process.argv.indexOf("--out");
const outDir = outFlag === -1 ? undefined : process.argv[outFlag + 1];
if (!outDir) abort(USAGE);
const onlyFlag = process.argv.indexOf("--only");
if (onlyFlag !== -1 && !SETS.includes(process.argv[onlyFlag + 1])) abort(USAGE);
const sets = onlyFlag === -1 ? SETS : [process.argv[onlyFlag + 1]];

// The set-password page renders its form for any token of the right shape: opening a link spends nothing, and nothing
// here sends the form to the app.
const SET_PASSWORD_PATH = "/auth/set-password?token_hash=shots&type=invite";

const baseOrigin = localOrigin("BASE_URL", BASE_URL);
if (Boolean(SUPABASE_URL) !== Boolean(SUPABASE_SERVICE_ROLE_KEY)) {
  abort("set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or neither (anonymous pages only)");
}
const supabaseOrigin = SUPABASE_URL ? localOrigin("SUPABASE_URL", SUPABASE_URL) : null;
if (!existsSync(BROWSER_PATH)) abort(`no browser at ${BROWSER_PATH}; set BROWSER_PATH`);

const runId = Date.now();
const password = `Shots-${randomUUID()}`;
const accounts = [];

function adminRequest(method, path, json) {
  return fetch(`${supabaseOrigin}/auth/v1/admin/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
}

async function createAccount(label, role) {
  const email = `shots-${runId}-${label}@example.com`;
  const response = await adminRequest("POST", "users", {
    email,
    password,
    email_confirm: true,
    ...(role ? { app_metadata: { role } } : {}),
  });
  if (!response.ok) throw new Error(`creating the ${label} account failed with status ${response.status}`);
  const { id } = await response.json();
  const account = { id, email };
  accounts.push(account);
  return account;
}

async function removeAccounts() {
  for (const { id, email } of accounts) {
    // One account that cannot be removed must not keep the others.
    let problem;
    try {
      const response = await adminRequest("DELETE", `users/${id}`);
      if (!response.ok) problem = `status ${response.status}`;
    } catch (error) {
      problem = error.message;
    }
    if (problem) {
      console.error(`shots: the account ${email} was not removed (${problem})`);
      process.exitCode = 1;
    }
  }
}

// A sign-in through the app, so the cookies are the ones a visitor gets and nothing of another account is in them.
async function sessionCookies({ email }) {
  const response = await fetch(`${baseOrigin}/api/auth/signin`, {
    method: "POST",
    redirect: "manual",
    headers: { Origin: baseOrigin, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password }).toString(),
  });
  const location = response.headers.get("location") ?? "";
  const cookies = response.headers
    .getSetCookie()
    .map((raw) => {
      const [pair] = raw.split(";");
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: baseOrigin };
    })
    .filter((cookie) => cookie.value !== "");
  if (response.status !== 302 || location.includes("error=") || cookies.length === 0) {
    throw new Error(`sign-in of ${email} failed (status ${response.status}, location "${location}")`);
  }
  return cookies;
}

// A headless browser with a profile of its own, and the one tab of it spoken to over the DevTools protocol.
async function openBrowser() {
  const profile = await mkdtemp(join(tmpdir(), "start-page-shots-"));
  const child = spawn(
    BROWSER_PATH,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  // The browser picks a free port and writes it into its profile.
  let target;
  for (let attempt = 0; attempt < 100 && !target; attempt++) {
    await sleep(200);
    try {
      const [port] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n");
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = targets.find(({ type }) => type === "page");
    } catch {
      // Not up yet.
    }
  }
  if (!target) {
    child.kill();
    throw new Error("the browser did not open a page to talk to");
  }

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    // A browser left running would keep the script from ending.
    socket.onerror = () => {
      child.kill();
      reject(new Error("cannot open the DevTools socket"));
    };
  });

  let lastId = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) {
      listeners.get(message.method)?.(message.params);
      return;
    }
    const call = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`));
    else call.resolve(message.result);
  };

  // A browser that is gone answers nothing, so what waits for it has to fail: only then does the script reach the
  // `finally` that removes the accounts.
  const gone = new Promise((_, reject) => {
    socket.onclose = () => reject(new Error("the browser closed the connection"));
  });
  gone.catch(() => undefined);

  const send = (method, params = {}) =>
    Promise.race([
      gone,
      new Promise((resolve, reject) => {
        const id = ++lastId;
        pending.set(id, { method, resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      }),
    ]);

  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) {
      throw new Error(`in the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    }
    return result.value;
  };

  const close = async () => {
    // A browser that has exited already would never report it again.
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      send("Browser.close").catch(() => undefined);
      await Promise.race([exited, sleep(5000, undefined, { ref: false })]);
      child.kill();
    }
    socket.close();
    // A profile the browser still holds on to stays in the temporary directory.
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => undefined);
  };

  await send("Page.enable");
  await send("Network.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });

  return {
    send,
    evaluate,
    close,
    gone,
    kill: () => child.kill(),
    on: (method, listener) => listeners.set(method, listener),
  };
}

function resize(tab, width, height, scale = 1) {
  return tab.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: width === MOBILE,
  });
}

// Opens the path and returns the status of the document that was shown, after any redirect. Only the expected status will
// do, 200 unless the caller wants an error page: a screenshot of one would otherwise pass for a screenshot of the view.
async function open(tab, path, width, scale = 1, expected = 200) {
  await resize(tab, width, HEIGHT, scale);
  let status = 0;
  tab.on("Network.responseReceived", ({ type, response }) => {
    if (type === "Document") status = response.status;
  });
  const loaded = new Promise((resolve) => tab.on("Page.loadEventFired", resolve));
  const { errorText } = await tab.send("Page.navigate", { url: baseOrigin + path });
  if (errorText) throw new Error(`cannot open ${path}: ${errorText}`);
  await Promise.race([
    loaded,
    tab.gone,
    sleep(30_000, undefined, { ref: false }).then(() => {
      throw new Error(`${path} did not finish loading`);
    }),
  ]);
  await tab.evaluate("document.fonts.ready.then(() => true)");
  await sleep(HYDRATE_MS);
  await tab.evaluate("document.querySelector('astro-dev-toolbar')?.remove()");
  if (status !== expected) throw new Error(`${path} answered ${status}`);
  return status;
}

async function capture(tab, name, options) {
  const { data } = await tab.send("Page.captureScreenshot", { format: "png", ...options });
  await writeFile(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
}

async function contentHeight(tab) {
  const { cssContentSize } = await tab.send("Page.getLayoutMetrics");
  return Math.max(HEIGHT, Math.ceil(cssContentSize.height));
}

async function captureWholePage(tab, name, width) {
  const clip = { x: 0, y: 0, width, height: await contentHeight(tab), scale: 1 };
  await capture(tab, name, { captureBeyondViewport: true, clip });
}

function captureElement(tab, name, box) {
  const clip = {
    x: Math.max(0, box.x - PADDING),
    y: Math.max(0, box.y - PADDING),
    width: box.width + 2 * PADDING,
    height: box.height + 2 * PADDING,
    scale: 1,
  };
  return capture(tab, name, { clip });
}

// A whole page. With an account the page must name it, so that a lost session cannot pass for the signed-in view.
async function pageShot(tab, name, path, width, account) {
  const status = await open(tab, path, width);
  if (account && !(await tab.evaluate(`document.body.textContent.includes(${JSON.stringify(account.email)})`))) {
    throw new Error(`${name}: the page does not show the signed-in account`);
  }
  await captureWholePage(tab, `${name}-${width}`, width);
  console.log(`${name}-${width}: ${status} ${await tab.evaluate("location.href")}`);
}

// The focused element and what shows its focus: the outline and the shadows with a size (Tailwind lists empty ones too).
const FOCUSED = `(() => {
  const element = document.activeElement;
  if (!element || element === document.body) return null;
  const style = getComputedStyle(element);
  const box = element.getBoundingClientRect();
  return {
    position: [...document.querySelectorAll("*")].indexOf(element),
    tag: element.tagName.toLowerCase(),
    id: element.id,
    type: element.getAttribute("type"),
    href: element.getAttribute("href"),
    outline: [style.outlineStyle, style.outlineWidth, style.outlineColor].join(" "),
    shadow:
      style.boxShadow
        .split(/,(?![^(]*\\))/)
        .map((part) => part.trim())
        .filter((part) => !part.endsWith(" 0px 0px 0px 0px"))
        .join(", ") || "none",
    box: { x: box.x, y: box.y, width: box.width, height: box.height },
  };
})()`;

// Every Tab stop of the page in order, until the focus leaves the page or comes round again.
async function* tabStops(tab) {
  const seen = new Set();
  for (;;) {
    for (const type of ["rawKeyDown", "keyUp"]) {
      await tab.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    }
    await sleep(TRANSITION_MS);
    const stop = await tab.evaluate(FOCUSED);
    if (!stop || seen.has(stop.position)) return;
    seen.add(stop.position);
    yield stop;
  }
}

function describeFocus(name, { tag, id, type, href, outline, shadow }) {
  console.log(`${name}: <${tag}${id ? ` id=${id}` : ""}${type ? ` type=${type}` : ""}${href ? ` href=${href}` : ""}>`);
  console.log(`  outline: ${outline}`);
  console.log(`  box-shadow: ${shadow}`);
}

// Opens a page in a viewport as tall as its content, so that no element has to be scrolled to.
async function openInFull(tab, path) {
  await open(tab, path, DESKTOP, 2);
  await resize(tab, DESKTOP, await contentHeight(tab), 2);
  await sleep(TRANSITION_MS);
}

// `view` names the files after the page and who is looking: the cookies of the tab decide which controls a page has.
async function focusShots(tab, view, path = "/") {
  await openInFull(tab, path);
  let number = 0;
  for await (const stop of tabStops(tab)) {
    const name = `${view}-focus-${++number}`;
    await captureElement(tab, name, stop.box);
    // Read again after the capture: the styles of a page in forced colours can lag behind the focus until it is painted.
    describeFocus(name, await tab.evaluate(FOCUSED));
  }
  if (number === 0) throw new Error(`nothing on ${path} takes the focus`);
}

// The same stops in the high contrast mode of a system, which drops the shadow a ring is drawn with.
async function forcedFocusShots(tab, view, path) {
  const emulate = (features) => tab.send("Emulation.setEmulatedMedia", { features });
  await emulate([{ name: "forced-colors", value: "active" }]);
  try {
    await focusShots(tab, `${view}-forced`, path);
  } finally {
    await emulate([]);
  }
}

async function hoverShots(tab, view, path = "/") {
  await openInFull(tab, path);
  const count = await tab.evaluate(`${HOVER_TARGETS}.length`);
  for (let index = 0; index < count; index++) {
    const read = () =>
      tab.evaluate(`(() => {
        const element = ${HOVER_TARGETS}[${index}];
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return {
          look: [style.color, style.backgroundColor, style.textDecorationLine].join(" | "),
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
        };
      })()`);
    await tab.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
    await sleep(TRANSITION_MS);
    const idle = await read();
    const { x, y, width, height } = idle.box;
    await tab.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + width / 2, y: y + height / 2 });
    await sleep(TRANSITION_MS);
    const hovered = await read();
    const name = `${view}-hover-${index + 1}`;
    await captureElement(tab, name, hovered.box);
    console.log(`${name}: ${idle.look === hovered.look ? "no change under the pointer" : hovered.look}`);
  }
}

// The submit button of the sign-in form: a `Button`, so its ring is the one every `Button` of the app draws.
async function signInFocusShot(tab) {
  await open(tab, "/auth/signin", DESKTOP);
  for await (const stop of tabStops(tab)) {
    if (stop.tag === "button" && stop.type === "submit") {
      await captureWholePage(tab, "anon-signin-focus", DESKTOP);
      describeFocus("anon-signin-focus", stop);
      return;
    }
  }
  throw new Error("the submit button of the sign-in form never took the focus");
}

// Types into a field the way a keyboard would, so that the React state behind it follows, and leaves the field.
async function typeInto(tab, id, text) {
  await tab.evaluate(`document.getElementById(${JSON.stringify(id)}).focus()`);
  await tab.send("Input.insertText", { text });
  await tab.evaluate("document.activeElement.blur()");
}

// The forms of these pages check their fields themselves (`novalidate`). The sign-out button of the header of a planner
// page is a submit button too, so "the first one on the page" would sign the account out.
const SUBMIT = `document.querySelector("form[novalidate] button[type=submit]")`;

async function pressSubmit(tab) {
  await tab.evaluate(`${SUBMIT}.click()`);
  await sleep(TRANSITION_MS);
}

// A state of a page: a whole page at desktop width, after `act` when the state is reached by using it. The page must still
// be the one that was opened, so that a state that navigated away cannot pass for it.
async function stateShot(tab, name, path, act, expected = 200) {
  await open(tab, path, DESKTOP, 1, expected);
  await act?.();
  const shown = await tab.evaluate("location.pathname + location.search");
  if (shown !== path) throw new Error(`${name}: expected to stay on ${path}, got ${shown}`);
  await captureWholePage(tab, `${name}-${DESKTOP}`, DESKTOP);
  console.log(`${name}-${DESKTOP}: ${expected} ${shown}`);
}

async function anonymousAuthShots(tab) {
  await pageShot(tab, "signin-default", "/auth/signin", DESKTOP);
  await pageShot(tab, "signin-default", "/auth/signin", MOBILE);
  await pageShot(tab, "signin-error", "/auth/signin?error=invalid_credentials", DESKTOP);
  await pageShot(tab, "signin-error", "/auth/signin?error=invalid_credentials", MOBILE);
  await stateShot(tab, "signin-validation", "/auth/signin", () => pressSubmit(tab));
  // The form as it looks while it is being sent: the window stops the submission after the form has handled it.
  await stateShot(tab, "signin-loading", "/auth/signin", async () => {
    await typeInto(tab, "email", "nobody@example.com");
    await typeInto(tab, "password", "Shots-1!");
    await tab.evaluate(`window.addEventListener("submit", (event) => event.preventDefault())`);
    await pressSubmit(tab);
    const button = await tab.evaluate(`${SUBMIT}.textContent.trim() + ", disabled=" + ${SUBMIT}.disabled`);
    console.log(`signin-loading button: ${button}`);
  });
  await focusShots(tab, "signin", "/auth/signin");
  await forcedFocusShots(tab, "signin", "/auth/signin");
  await hoverShots(tab, "signin", "/auth/signin");

  await pageShot(tab, "setpassword-default", SET_PASSWORD_PATH, DESKTOP);
  await pageShot(tab, "setpassword-default", SET_PASSWORD_PATH, MOBILE);
  await stateShot(tab, "setpassword-rules", SET_PASSWORD_PATH, async () => {
    await typeInto(tab, "password", "Shots-1!x");
    await typeInto(tab, "passwordRepeat", "inne");
    await sleep(TRANSITION_MS);
  });
  await stateShot(tab, "setpassword-invalid", "/auth/set-password?type=invite", null, 400);
  await focusShots(tab, "setpassword", SET_PASSWORD_PATH);
  await forcedFocusShots(tab, "setpassword", SET_PASSWORD_PATH);
  await hoverShots(tab, "setpassword", SET_PASSWORD_PATH);
  await stateShot(tab, "setpassword-validation", SET_PASSWORD_PATH, () => pressSubmit(tab));
  // The answer of the app is stood in for in the page, so that the made-up token is never sent anywhere.
  const sendWith = async (fetchStandIn) => {
    await tab.evaluate(`window.fetch = ${fetchStandIn}`);
    await typeInto(tab, "password", "Shots-1!x");
    await typeInto(tab, "passwordRepeat", "Shots-1!x");
    await pressSubmit(tab);
  };
  await stateShot(tab, "setpassword-error", SET_PASSWORD_PATH, () =>
    sendWith(`async () => new Response('{"error":"invalid_link"}', { status: 400 })`),
  );
  await stateShot(tab, "setpassword-loading", SET_PASSWORD_PATH, async () => {
    await sendWith("() => new Promise(() => undefined)");
    const button = await tab.evaluate(`${SUBMIT}.textContent.trim() + ", disabled=" + ${SUBMIT}.disabled`);
    console.log(`setpassword-loading button: ${button}`);
  });
}

async function signInAs(tab, account) {
  await tab.send("Network.clearBrowserCookies");
  await tab.send("Network.setCookies", { cookies: await sessionCookies(account) });
}

async function signedInStartShots(tab, noRole, planner) {
  await signInAs(tab, noRole);
  await pageShot(tab, "norole-home", "/", DESKTOP, noRole);
  await pageShot(tab, "norole-home", "/", MOBILE, noRole);
  // The one control such an account gets, "Wyloguj się", has a focus and a hover of its own to show.
  await focusShots(tab, "norole-home");
  await hoverShots(tab, "norole-home");

  await signInAs(tab, planner);
  await pageShot(tab, "planner-home", "/", DESKTOP, planner);
  await pageShot(tab, "planner-panel", "/planner", DESKTOP, planner);
  await pageShot(tab, "planner-panel", "/planner", MOBILE, planner);
}

async function signedInAuthShots(tab, noRole, planner) {
  // The page names no account here, so the warning about the open session is what shows that there is one.
  await signInAs(tab, noRole);
  await stateShot(tab, "setpassword-signedin", SET_PASSWORD_PATH, async () => {
    if (!(await tab.evaluate(`document.body.textContent.includes("jest już zalogowany")`))) {
      throw new Error("setpassword-signedin: the page does not warn about the open session");
    }
  });

  // An empty form of the planner: it shares the fields with the pages above and shows no data.
  await signInAs(tab, planner);
  await pageShot(tab, "planner-shift-form", "/shifts/new", DESKTOP, planner);
  await pageShot(tab, "planner-shift-form", "/shifts/new", MOBILE, planner);
  await stateShot(tab, "planner-shift-form-errors", "/shifts/new", () => pressSubmit(tab));
}

async function signedInShots(tab) {
  const noRole = await createAccount("norole");
  const planner = await createAccount("planner", "planner");
  if (sets.includes("start")) await signedInStartShots(tab, noRole, planner);
  if (sets.includes("auth")) await signedInAuthShots(tab, noRole, planner);
  await tab.send("Network.clearBrowserCookies");
}

await mkdir(outDir, { recursive: true });
const tab = await openBrowser();
// Ctrl+C would end the script on the spot, with the accounts left behind. With a listener it goes on: the browser is
// killed, the run fails at its next step and the `finally` below cleans up.
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, tab.kill);
try {
  if (sets.includes("start")) {
    await pageShot(tab, "anon-home", "/", DESKTOP);
    await pageShot(tab, "anon-home", "/", MOBILE);
  }
  if (supabaseOrigin) await signedInShots(tab);
  else console.log("shots: no Supabase variables, so the anonymous pages only");
  // The anonymous views come after the accounts, whose cookies are gone by now.
  if (sets.includes("start")) {
    await focusShots(tab, "anon-home");
    await hoverShots(tab, "anon-home");
    await signInFocusShot(tab);
  }
  if (sets.includes("auth")) await anonymousAuthShots(tab);
} finally {
  try {
    await removeAccounts();
  } finally {
    await tab.close();
  }
}
