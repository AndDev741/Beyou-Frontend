// Keeps openapi.json the same as the backend's own copy of its spec.
//
//   node scripts/backend-spec.mjs refresh [ref|path]   copy it here and generate the types
//   node scripts/backend-spec.mjs compare [ref|path]   fail when they differ
//
// The argument is a branch of Beyou-backend-spring (default: main) or a path to an openapi.json.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [action, from = "main"] = process.argv.slice(2);
const mine = new URL("../openapi.json", import.meta.url);

async function backendSpec() {
    if (existsSync(from)) return readFileSync(from, "utf8");
    const url = `https://raw.githubusercontent.com/AndDev741/Beyou-backend-spring/${from}/openapi.json`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.text();
}

const routes = (spec) =>
    new Set(Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map((m) => `${m.toUpperCase()} ${path}`)));

const theirs = await backendSpec();

if (action === "refresh") {
    writeFileSync(mine, theirs);
    execSync("npm run generate", { cwd: new URL("..", import.meta.url), stdio: "inherit" });
    console.log(`openapi.json is now the backend's (${from})`);
} else if (action === "compare") {
    const ours = readFileSync(mine, "utf8");
    if (ours === theirs) {
        console.log(`openapi.json matches the backend (${from})`);
    } else {
        const [here, there] = [ours, theirs].map((text) => routes(JSON.parse(text)));
        for (const route of there) if (!here.has(route)) console.log(`  only in the backend: ${route}`);
        for (const route of here) if (!there.has(route)) console.log(`  only here: ${route}`);
        console.error(
            `openapi.json differs from the backend's (${from}). Run: npm --workspace @beyou/contracts run refresh`,
        );
        process.exit(1);
    }
} else {
    console.error("usage: backend-spec.mjs refresh|compare [ref|path]");
    process.exit(2);
}
