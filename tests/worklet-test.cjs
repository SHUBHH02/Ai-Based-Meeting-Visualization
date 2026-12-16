// Run: node tests/worklet-test.cjs (no audio device required).
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../transcription/static/transcription/capture-worklet.js'),'utf8');
function setup(rate){
  const messages=[];let Processor;
  class AudioWorkletProcessor{constructor(){this.port={postMessage:(m)=>messages.push(m)};}}
  vm.runInNewContext(source,{sampleRate:rate,AudioWorkletProcessor,registerProcessor:(n,c)=>{assert.equal(n,'meeting-capture');Processor=c;}});
  return {messages,processor:new Processor()};
}
function feed(p,n,level){for(let i=0;i<n;i+=128){p.process([[new Float32Array(Math.min(128,n-i)).fill(level)]]);}}
function flush(p){p.port.onmessage({data:'flush'});}
{
  const {messages,processor:p}=setup(48000);
  feed(p,48000*2,0.1);feed(p,48000/2,0);assert.equal(messages.length,1);assert.equal(messages[0].trimEnd,0);flush(p);assert.equal(messages.at(-1).done,true);
}
{
  const rate=1000,{messages,processor:p}=setup(rate);
  feed(p,4800,0.1);assert.equal(messages[0].trimStart,0);assert.equal(messages[0].trimEnd,0.4);
  feed(p,4000,0.1);assert.equal(messages[1].trimStart,0.4);assert.equal(messages[1].trimEnd,0.4);
  flush(p);assert.equal(messages[2].samples.length,800);assert.equal(messages[2].trimStart,0.4);assert.equal(messages[2].trimEnd,0);assert.equal(messages[3].done,true);
}
{
  // One hour equivalent of continuous speech, scaled sample rate for speed.
  const rate=1000,{messages,processor:p}=setup(rate), total=rate*3600;
  feed(p,total,0.1);flush(p);
  const committed=messages.filter(m=>m.samples).reduce((n,m)=>n+m.samples.length-Math.round((m.trimStart+m.trimEnd)*rate),0);
  assert.equal(committed,total);assert.equal(messages.at(-1).done,true);
}
console.log('PASS: pause-based capture, overlap, final flush, and one-hour sample coverage');
