import { cpSync, existsSync, lstatSync, mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const sourceDir = resolve(__dirname, "../com.pomodorodesk.sdPlugin");

function getPluginsDir() {
  if (process.platform === "darwin") {
    return join(
      homedir(),
      "Library",
      "Application Support",
      "com.elgato.StreamDeck",
      "Plugins"
    );
  }
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
    return join(appData, "Elgato", "StreamDeck", "Plugins");
  }
  throw new Error(`Unsupported platform: ${process.platform}`);
}

const pluginsDir = getPluginsDir();
const targetDir = join(pluginsDir, "com.pomodorodesk.sdPlugin");

mkdirSync(pluginsDir, { recursive: true });

// If a symlink exists from older dev workflows, replace it with a real directory.
// Otherwise update files in place so Stream Deck's open directory handles and logs/ stay intact.
if (existsSync(targetDir) && lstatSync(targetDir).isSymbolicLink()) {
  rmSync(targetDir, { force: true });
}

mkdirSync(targetDir, { recursive: true });
cpSync(sourceDir, targetDir, { recursive: true, force: true });
console.log(`Installed plugin in place to: ${targetDir}`);
