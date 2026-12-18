const assert = require('assert');
const {compileProject} = require('../src-renderer-webpack/editor/gui/pybricks-compiler');
const files = [{id:'main',name:'main.py',code:'print(1)'},{id:'drive',name:'drive.py',code:'def run(): pass'}];
const compiler = async (name, code, options, wasm) => ({status:0,mpy:Uint8Array.from([0x4d,6,0,0,31]),err:[]});
(async () => {
 const result = await compileProject(files,'main',compiler,'/wasm');
 assert.deepStrictEqual(result.map(x=>x.name),['main.mpy','drive.mpy']);
 const active = await compileProject([files[1]],'drive',compiler,'/wasm');
 assert.strictEqual(active[0].name,'main.mpy');
 await assert.rejects(() => compileProject([{id:'x',name:'bad name.py',code:''}],'x',compiler,'/wasm'),/Nieobsługiwana/);
 await assert.rejects(() => compileProject(files,'main',async()=>({status:1,err:['SyntaxError']}),'/wasm'),/SyntaxError/);
 process.stdout.write('Pybricks source compiler tests passed.\n');
})().catch(error => { process.stderr.write(error.stack+'\n'); process.exitCode=1; });