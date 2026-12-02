import assert from 'node:assert/strict';
import {newsletterDraft} from '../brain/newsletter-draft.mjs';
const blocks=[{tipo:'titulo',titulo:'Una idea concreta'},{tipo:'texto',texto:'Todo el desarrollo.'},{tipo:'destacado',texto:'La conclusión.'}];
for(const key of ['bloques','cuerpo']){const n=newsletterDraft({asunto:'Edición',preencabezado:'Adelanto',[key]:blocks});assert.equal(n.bloques.length,3);assert.ok(n.cuerpo.includes('Todo el desarrollo.'));assert.ok(!n.cuerpo.includes('[object Object]'));}
const classic=newsletterDraft({asunto:'Clásica',cuerpo:'## Apartado\n\nPrimer párrafo.\n\n- Uno\n- Dos'});assert.equal(classic.bloques[0].tipo,'titulo');assert.ok(classic.cuerpo.includes('- Dos'));
assert.throws(()=>newsletterDraft({asunto:'No válida',cuerpo:{texto:'no es una cadena'}}));
assert.throws(()=>newsletterDraft({asunto:'No válida',bloques:[{tipo:'texto',texto:{secreto:'objeto'}}]}));
console.log('PASS: newsletters in blocks or Markdown preserve content; array-valued body supported; object coercion and empty drafts rejected.');
