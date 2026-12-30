// Fails if any server-only secret appears in the browser bundle (.next/static).
// Run after `npm run build`. Build with placeholder values (see scripts/build-with-canaries.sh)
// so there is something concrete to search for even when your real keys are not set.
import fs from "node:fs";
import path from "node:path";

const SERVER_ONLY = ["GOOGLE_PLACES_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"];
const root = path.join(process.cwd(), ".next", "static");
if (!fs.existsSync(root)) {
  console.error("No .next/static folder. Run `npm run build` first.");
  process.exit(1);
}

const needles = [];
for (const name of SERVER_ONLY) {
  needles.push({ label: `variable name ${name}`, text: name });
  const value = (process.env[name] ?? "").trim();
  if (value.length >= 8) needles.push({ label: `value of ${name}`, text: value });
}

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(p);
  }
})(root);

let leaks = 0;
for (const file of files) {
  const body = fs.readFileSync(file, "utf8");
  for (const n of needles) {
    if (body.includes(n.text)) {
      leaks += 1;
      console.error(`LEAK: ${n.label} found in ${path.relative(process.cwd(), file)}`);
    }
  }
}

const checkedValues = needles.filter((n) => n.label.startsWith("value")).length;
if (leaks) process.exit(1);
console.log(`Bundle check passed: ${files.length} browser files, ${needles.length} patterns (${checkedValues} secret values), no server-only key found.`);
