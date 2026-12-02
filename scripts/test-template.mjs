import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import postcss from 'postcss';
const files=(await fs.readdir(new URL('../src/',import.meta.url))).filter(f=>f.endsWith('.css'));
let declarations=0;for(const file of files){const css=await fs.readFile(new URL('../src/'+file,import.meta.url),'utf8');const root=postcss.parse(css,{from:file});root.walkDecls(decl=>{declarations++;assert.match(decl.prop,/^(?:--[\w-]+|[a-zA-Z-]+)$/,`Propiedad CSS inválida: ${file}:${decl.source.start.line} ${decl.prop}`);});}
const entry=await fs.readFile(new URL('../src/main.jsx',import.meta.url),'utf8');assert.ok(entry.includes('"./template.css"'));assert.ok(!entry.includes('unified-theme.css'));
console.log(`PASS: ${files.length} hojas CSS, ${declarations} declaraciones válidas y una plantilla de aspecto canónica en la entrada.`);
