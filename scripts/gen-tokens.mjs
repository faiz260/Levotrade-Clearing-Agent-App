// Generates public/ds/tokens.css from design-system/tokens.json (Levotrade Design System).
// CSS variables for every token, plus .type-* classes for the typography styles.
import { readFileSync, writeFileSync } from 'node:fs';

const t = JSON.parse(readFileSync(new URL('../design-system/tokens.json', import.meta.url)));
const groups = ['color', 'spacing', 'size', 'radius', 'shadow', 'border', 'opacity', 'blur'];
const vars = {};
for (const g of groups) for (const tok of t[g].tokens) vars[tok.name] = String(tok.value);

const resolve = (v) => v.replace(/\{([a-z0-9-]+)\}/gi, (_, n) => `var(--${n})`);
const families = t.type.families || {};
let css = '/* Generated from design-system/tokens.json — do not edit by hand. */\n:root {\n';
for (const [k, v] of Object.entries(families)) css += `  --font-${k}: ${v};\n`;
for (const [k, v] of Object.entries(vars)) css += `  --${k}: ${resolve(v)};\n`;
css += '}\n\n';

for (const grp of t.type.groups) {
  for (const s of grp.styles) {
    const fam = families[s.family || grp.family] ? `var(--font-${s.family || grp.family})` : 'var(--font-sans)';
    const lh = typeof s.lineHeight === 'number' ? s.lineHeight : s.lineHeight || 'normal';
    css += `.${s.name} { font-family: ${fam}; font-size: ${s.fontSize}; line-height: ${lh}; font-weight: ${s.fontWeight}; letter-spacing: ${s.letterSpacing || 'normal'};${s.textTransform ? ` text-transform: ${s.textTransform};` : ''} }\n`;
  }
}
writeFileSync(new URL('../public/ds/tokens.css', import.meta.url), css);
console.log('tokens.css written:', Object.keys(vars).length, 'tokens');
