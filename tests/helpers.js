import { readFileSync } from 'node:fs';
export const example = () => JSON.parse(readFileSync(new URL('../beispiel.lernpfad.json', import.meta.url), 'utf8'));
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const lines = (issues) => issues.map((i) => `${i.path}: ${i.msg}`);
