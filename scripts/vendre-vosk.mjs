// Prépare page/vendor/vosk/ à partir du paquet npm vosk-browser 0.0.8 (Apache-2.0) :
//   npm pack vosk-browser@0.0.8 && tar xzf vosk-browser-0.0.8.tgz
//   node scripts/vendre-vosk.mjs chemin/vers/package/dist/vosk.js
//
// Le paquet lance son worker depuis une adresse blob: (code en base64) et embarque le WASM en data:. FORGE sert
// plutôt deux fichiers à lui (CSP sans blob: ni data:) et retire du code d'Emscripten/embind tout `new Function` :
// le worker tourne ainsi sous une CSP sans 'unsafe-eval' (seul 'wasm-unsafe-eval' reste, pour compiler le WASM).
// Remplacements repris des versions « DYNAMIC_EXECUTION=0 » d'embind (mêmes appels, sans code généré).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) { console.error('Usage : node scripts/vendre-vosk.mjs …/vosk-browser/dist/vosk.js'); process.exit(1); }
const sortie = fileURLToPath(new URL('../page/vendor/vosk/', import.meta.url));
const paquet = readFileSync(source, 'utf8');
const sha = (/** @type {Buffer|string} */ b) => createHash('sha256').update(b).digest('hex');

const b64 = /createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'/.exec(paquet)?.[1];
if (!b64) throw new Error('Worker embarqué introuvable');
let worker = Buffer.from(b64, 'base64').toString('latin1');
worker = worker.slice(worker.indexOf('\n', 10) + 1); // retire l'en-tête du chargeur rollup (comme createURL)

/** Remplace exactement un morceau ; échoue s'il manque (version du paquet différente). */
function remplacer(/** @type {RegExp|string} */ motif, /** @type {string} */ par, /** @type {string} */ nom) {
  const avant = worker;
  worker = typeof motif === 'string' ? worker.replace(motif, () => par) : worker.replace(motif, () => par);
  if (worker === avant) throw new Error(`Motif introuvable : ${nom}`);
}

// 1. WASM : fichier à part, servi par FORGE (application/wasm), au lieu d'un data: de 4 Mo.
const wasm64 = /wasmBinaryFile="data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)"/.exec(worker)?.[1];
if (!wasm64) throw new Error('WASM embarqué introuvable');
const wasm = Buffer.from(wasm64, 'base64');
remplacer(/wasmBinaryFile="data:application\/octet-stream;base64,[A-Za-z0-9+/=]+"/, 'wasmBinaryFile="vosk.wasm"', 'wasm');

// 2. createNamedFunction : fermeture nommée au lieu de new Function.
remplacer(/function createNamedFunction\(name,body\)\{[\s\S]*?\)\(body\)\}/,
  'function createNamedFunction(name,body){name=makeLegalFunctionName(name);var f=function(){return body.apply(this,arguments)};'
  + 'try{Object.defineProperty(f,"name",{value:name})}catch(e){}return f}', 'createNamedFunction');

// 3. craftInvokerFunction : appelant construit par fermeture.
remplacer(/function craftInvokerFunction\([\s\S]*?return invokerFunction\}/,
  'function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){var argCount=argTypes.length;'
  + 'if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and \'this\' types!");}'
  + 'var isClassMethodFunc=argTypes[1]!==null&&classType!==null;var needsDestructorStack=false;'
  + 'for(var i=1;i<argTypes.length;++i){if(argTypes[i]!==null&&argTypes[i].destructorFunction===undefined){needsDestructorStack=true;break}}'
  + 'var returns=argTypes[0].name!=="void";var expected=argCount-2;'
  + 'return function(){if(arguments.length!==expected){throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+expected+" args!");}'
  + 'var destructors=needsDestructorStack?[]:null;var wired=[cppTargetFunc];var thisWired;'
  + 'if(isClassMethodFunc){thisWired=argTypes[1].toWireType(destructors,this);wired.push(thisWired);}'
  + 'var argsWired=new Array(expected);for(var j=0;j<expected;++j){argsWired[j]=argTypes[j+2].toWireType(destructors,arguments[j]);wired.push(argsWired[j]);}'
  + 'var rv=cppInvokerFunc.apply(null,wired);'
  + 'if(needsDestructorStack){runDestructors(destructors);}else{for(var k=isClassMethodFunc?1:2;k<argTypes.length;++k){var p=k===1?thisWired:argsWired[k-2];'
  + 'if(argTypes[k].destructorFunction!==null){argTypes[k].destructorFunction(p);}}}'
  + 'if(returns){return argTypes[0].fromWireType(rv);}}}', 'craftInvokerFunction');

// 4. Appel de méthodes JS depuis C++ (emval) : même chose.
remplacer(/function __emval_get_method_caller\([\s\S]*?return __emval_addMethodCaller\(invokerFunction\)\}/,
  'function __emval_get_method_caller(argCount,argTypes){var types=__emval_lookupTypes(argCount,argTypes);var retType=types[0];var n=argCount-1;'
  + 'var invoker=function(handle,name,destructors,args){var a=new Array(n);var offset=0;'
  + 'for(var i=0;i<n;++i){a[i]=types[i+1].readValueFromPointer(args+offset);offset+=types[i+1]["argPackAdvance"];}'
  + 'var rv=handle[name].apply(handle,a);for(var j=0;j<n;++j){if(types[j+1]["deleteObject"]){types[j+1].deleteObject(a[j]);}}'
  + 'if(!retType.isVoid){return retType.toWireType(destructors,rv);}};return __emval_addMethodCaller(invoker)}', '__emval_get_method_caller');

// 5. Journal : chaque message (morceaux de son compris) était sérialisé en JSON avant d'être jeté par le niveau de
// journal (~1,5 ms et ~400 Ko/s de déchets) ; la sérialisation n'a plus lieu qu'au niveau « debug ».
remplacer("this.logger.debug(JSON.stringify(message));", "if (this.logger.logLevel >= 3) this.logger.debug(JSON.stringify(message));", 'journal des messages');

if (/base64,[A-Za-z0-9+/]{1000}/.test(worker)) throw new Error('Reste un gros data: en base64');
for (const interdit of ['new Function', 'new_(Function', 'eval(']) {
  if (worker.includes(interdit)) throw new Error(`Reste du code dynamique : ${interdit}`);
}

const entete = '/* vosk-browser 0.0.8 (Apache-2.0, https://github.com/ccoreilly/vosk-browser) : worker de reconnaissance\n'
  + ' * (Vosk + Kaldi compilés en WASM). Extrait et adapté pour FORGE par scripts/vendre-vosk.mjs : WASM à part\n'
  + ' * (vosk.wasm), plus aucun code généré à l’exécution (CSP sans \'unsafe-eval\'). Licences : LICENSE, NOTICE. */\n';
mkdirSync(sortie, { recursive: true });
writeFileSync(new URL('vosk-worker.js', `file:///${sortie.replace(/\\/g, '/')}`), entete + worker, 'latin1');
writeFileSync(new URL('vosk.wasm', `file:///${sortie.replace(/\\/g, '/')}`), wasm);
console.log(`source vosk.js  sha256 ${sha(paquet)}`);
console.log(`vosk-worker.js  ${((entete.length + worker.length) / 1024).toFixed(0)} Ko`);
console.log(`vosk.wasm       ${(wasm.length / 1024).toFixed(0)} Ko  sha256 ${sha(wasm)}`);
