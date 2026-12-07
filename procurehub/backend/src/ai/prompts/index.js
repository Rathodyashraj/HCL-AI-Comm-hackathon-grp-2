// Prompt texts live in this folder as <name>.txt and are read once, at startup.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const prompts = new Map(
  readdirSync(here)
    .filter((f) => f.endsWith('.txt'))
    .map((f) => [f.slice(0, -4), readFileSync(join(here, f), 'utf8').trim()]),
);

/** The system prompt called `name` (prompts/<name>.txt). */
export function getPrompt(name) {
  const text = prompts.get(name);
  if (!text) throw new Error(`Unknown prompt "${name}". Add src/ai/prompts/${name}.txt.`);
  return text;
}

export const promptNames = () => [...prompts.keys()];
