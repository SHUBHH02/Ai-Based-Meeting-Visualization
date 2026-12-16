const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { StreamingCaptions } = vm.runInNewContext(fs.readFileSync('transcription/static/transcription/streaming-captions.js','utf8')+'\n;({StreamingCaptions})',{setTimeout,clearTimeout});
let instance;
class MockRecognition {
  constructor(){instance=this;}
  start(track){this.track=track;this.onstart();}
  stop(){this.onresult({results:[result('How are you?',true),result('I am fine.',true)]});this.onend();}
  abort(){}
}
const result=(text,isFinal)=>Object.assign([{transcript:text}],{isFinal});
(async()=>{
  const finals=[],interims=[],errors=[],track={kind:'audio'};
  const session=new StreamingCaptions({Recognition:MockRecognition,track,lang:'en-IN',onFinal:x=>finals.push(x),onInterim:x=>interims.push(x),onError:x=>errors.push(x),onReady:()=>{}});
  session.start();assert.equal(instance.track,track);assert.equal(instance.interimResults,true);
  instance.onresult({results:[result('How are',false)]});assert.deepEqual(finals,[]);assert.equal(interims.at(-1),'How are');
  instance.onresult({results:[result('How are you?',true)]});
  instance.onresult({results:[result('How are you?',true),result('I am',false)]});
  assert.deepEqual(finals,['How are you?']);assert.equal(interims.at(-1),'I am');
  assert.equal(await session.stop(),true);assert.deepEqual(finals,['How are you?','I am fine.']);assert.equal(interims.at(-1),'');assert.deepEqual(errors,[]);
  session.start();instance.onend();await new Promise(r=>setTimeout(r,250));assert.equal(instance.track,track);await session.stop();
  console.log('Streaming captions: interim results, final deduplication, stop flush and restart passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
