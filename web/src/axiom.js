// Host interface shared by AXIOM tools. The backend exports memory and run.
// All byte offsets into linear memory are documented in docs/axg1.md.
export const SYS=0x4000, ARENA=0x10000, DATA=0x120000, IN=0x530000, OUT=0xd40000;
export const FILE_LIMIT=0x800000;
export function newTool(module,length){
  if(!Number.isInteger(length)||length<0||length>FILE_LIMIT)throw RangeError('Invalid AXIOM input length.');
  const {memory,run}=new WebAssembly.Instance(module).exports;
  const sys=new Uint32Array(memory.buffer,SYS,7);
  sys[0]=length;
  return {memory,run,sys};
}
export function execute(module,input,name='tool'){
  const {memory,run,sys}=newTool(module,input.byteLength);
  new Uint8Array(memory.buffer,IN,input.byteLength).set(new Uint8Array(input.buffer,input.byteOffset,input.byteLength));
  const n=run();
  if(n<0||n>FILE_LIMIT)throw Error('AXIOM '+name+' error '+sys[5]+' at '+sys[6]);
  return new Uint8Array(memory.buffer,OUT,n).slice();
}
export function compile(listing,packer,compiler){
  const graph=execute(packer,new TextEncoder().encode(listing),'packer');
  const code=execute(compiler,graph,'compiler');
  return {graph,code,mod:new WebAssembly.Module(code)};
}
