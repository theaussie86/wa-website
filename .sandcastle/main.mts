// Sandcastle-Loop: pro Durchlauf ein Linear-Issue umsetzen, dann reviewen.
//
// Implementer und Reviewer teilen sich einen Container und einen Branch. Erst
// nach dem Review wird der Branch lokal in den ausgecheckten Branch gemergt.
// Vorher wäre der Diff für den Reviewer leer, und das nächste Issue würde ohne
// die Änderungen des vorigen starten.
//
//   npm run sandcastle

import { execFileSync } from "node:child_process";
import * as sandcastle from "@ai-hero/sandcastle";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";

// Ein Durchlauf bearbeitet ein Issue.
const MAX_ITERATIONS = 10;

const MODEL = "claude-opus-5-5";

for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
  console.log(`\n=== Durchlauf ${iteration}/${MAX_ITERATIONS} ===\n`);

  const branch = `sandcastle/${Date.now()}`;

  const sandbox = await sandcastle.createSandbox({
    branch,
    sandbox: docker(),
    // `npm ci` statt `npm install`, damit das Lockfile unverändert bleibt.
    hooks: {
      sandbox: { onSandboxReady: [{ command: "npm ci", timeoutMs: 300_000 }] },
    },
  });

  let finished = false;
  try {
    const implement = await sandbox.run({
      name: "implementer",
      // Mehr als 1 würde mehrere Issues auf einen Branch legen.
      maxIterations: 1,
      agent: sandcastle.claudeCode(MODEL),
      promptFile: "./.sandcastle/implement-prompt.md",
    });

    if (implement.commits.length === 0) {
      console.log("Keine Commits: nichts mehr zu tun oder alles blockiert.");
      finished = true;
    } else {
      await sandbox.run({
        name: "reviewer",
        maxIterations: 1,
        agent: sandcastle.claudeCode(MODEL),
        promptFile: "./.sandcastle/review-prompt.md",
        promptArgs: { BRANCH: branch },
      });
    }
  } finally {
    await sandbox.close();
  }

  // Bricht ab, wenn sich der ausgecheckte Branch inzwischen bewegt hat. Der
  // Sandcastle-Branch bleibt dann zum Mergen von Hand stehen.
  execFileSync("git", ["merge", "--ff-only", branch], { stdio: "inherit" });
  execFileSync("git", ["branch", "-d", branch], { stdio: "inherit" });

  if (finished) break;
}
