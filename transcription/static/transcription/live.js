'use strict';
(() => {
 const $=id=>document.getElementById(id), panel=$('live-panel'), form=$('capture-form'), device=$('device'), title=$('title'), language=$('language'), share=$('share-audio'), connect=$('connect'), start=$('start'), stop=$('stop'), state=$('capture-state'), message=$('capture-message'), canvas=$('wave'), pen=canvas.getContext('2d');
 const liveText=$('live-text'), livePanel=$('live-text-panel'), streamingMode=$('streaming-mode');
 let captions=null, instant=false, captionOffset=0, interimNode=null;
 const useInstant=()=>streamingMode.checked&&!share.checked&&!!language.value;
 function markStopping(id,value){try{const key='meetai-stopping-'+id;if(value)localStorage.setItem(key,'1');else localStorage.removeItem(key);}catch{}}
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('meetai-live'):null;
 let preparing=null, starting=false;
 const csrf=form.querySelector('[name=csrfmiddlewaretoken]').value;
 let ctx=null, streams=[], recorder=null, analyser=null, animation=0, meeting=null, queue=Promise.resolve(), pending=0, failure='', active=false, stopping=false, flushResolve=null, chosenLanguage='en';
 const say=(text,err=false)=>{message.textContent=text;message.classList.toggle('error',err);};
 function flat(){pen.clearRect(0,0,canvas.width,canvas.height);pen.strokeStyle='#93c5fd';pen.lineWidth=2;pen.beginPath();pen.moveTo(0,46);pen.lineTo(canvas.width,46);pen.stroke();}
 flat();
 function draw(){if(!analyser)return;const data=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(data);pen.clearRect(0,0,canvas.width,canvas.height);pen.strokeStyle='#2563eb';pen.lineWidth=2;pen.beginPath();for(let i=0;i<data.length;i++){const x=i*canvas.width/(data.length-1),y=data[i]*canvas.height/256;i?pen.lineTo(x,y):pen.moveTo(x,y);}pen.stroke();animation=requestAnimationFrame(draw);}
 async function post(url,body){const res=await fetch(url,{method:'POST',body,headers:{'X-CSRFToken':csrf},credentials:'same-origin'});let payload;try{payload=await res.json();}catch{throw Error('Server returned HTTP '+res.status);}if(!res.ok)throw Error(payload.error||'Server returned HTTP '+res.status);return payload;}
 function clearLive(){liveText.replaceChildren();interimNode=null;livePanel.hidden=true;}
 function appendLive(text){if(!active||stopping||!text)return;if(interimNode){interimNode.remove();interimNode=null;}const part=document.createElement('span');part.textContent=(liveText.childNodes.length?' ':'')+text;liveText.append(part);liveText.scrollTop=liveText.scrollHeight;}
 function showInterim(text){
   if(!active||stopping)return;
   if(interimNode)interimNode.remove();interimNode=null;
   if(text){interimNode=document.createElement('span');interimNode.className='interim';interimNode.textContent=(liveText.childNodes.length?' ':'')+text;liveText.append(interimNode);}
   liveText.scrollTop=liveText.scrollHeight;
 }
 function saveCaption(text){
   if(!meeting)return;
   appendLive(text);
   const offset=captionOffset, target=meeting;
   captionOffset+=Array.from(text).length+(offset?1:0);
   queue=queue.then(async()=>{
     if(failure&&failure.startsWith('Saving captions:'))return;
     // Retry is safe: the server checks the character offset and existing text.
     const send=()=>post(target.caption_url,formData({text,offset}));
     try{await send();}catch{await send();}
   }).catch(e=>{failure='Saving captions: '+e.message;if(!stopping)void finish();});
 }
 function prepare(){if(!preparing){preparing=post(panel.dataset.prepareUrl,formData({})).catch(()=>{preparing=null;});}return preparing;}
 async function refreshHistory(){try{const r=await fetch(location.href,{cache:'no-store'});if(!r.ok)return;const doc=new DOMParser().parseFromString(await r.text(),'text/html');for(const id of ['meeting-stats','meeting-history']){const fresh=doc.getElementById(id);if(fresh)$(id).replaceChildren(...fresh.childNodes);}}catch{/* Saved text is accessible even if history refresh fails. */}}
 function formData(values){const data=new FormData();for(const [k,v] of Object.entries(values))data.append(k,v);return data;}
 function release(){captions=null;cancelAnimationFrame(animation);animation=0;analyser=null;for(const s of streams)for(const t of s.getTracks())t.stop();streams=[];if(recorder){recorder.disconnect();recorder=null;}if(ctx){ctx.close().catch(()=>{});ctx=null;}flat();}
 function lockInputs(value){connect.disabled=value;device.disabled=value;title.disabled=value;language.disabled=value;share.disabled=value;streamingMode.disabled=value;start.disabled=value;$('upload-fields').disabled=value;$('upload-lock-note').hidden=!value;}
 connect.onclick=async()=>{let probe;connect.disabled=true;start.disabled=true;try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Use Chrome or Edge on localhost or HTTPS.');probe=await navigator.mediaDevices.getUserMedia({audio:true});const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');device.replaceChildren();for(const [i,d] of devices.entries())device.add(new Option(d.label||`Microphone ${i+1}`,d.deviceId));if(!devices.length)throw Error('No microphone found.');device.disabled=false;start.disabled=false;state.textContent='Device ready';say('Select your wired or Bluetooth microphone, then click Start Listening.');if(!useInstant())void prepare();}catch(e){state.textContent='Disconnected';say(e.message,true);}finally{probe?.getTracks().forEach(t=>t.stop());connect.disabled=false;}};
 // Convert each independent audio window to mono 16 kHz PCM WAV for Faster-Whisper.
 function wavBlob(samples,rate){const count=Math.max(1,Math.round(samples.length*16000/rate)), bytes=new ArrayBuffer(44+count*2), v=new DataView(bytes);const str=(offset,s)=>{for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i));};str(0,'RIFF');v.setUint32(4,36+count*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,count*2,true);for(let i=0;i<count;i++){const a=i*rate/16000,b=Math.min(samples.length,(i+1)*rate/16000);let sum=0,n=0;for(let j=Math.floor(a);j<Math.ceil(b)&&j<samples.length;j++){const weight=Math.max(0,Math.min(j+1,b)-Math.max(j,a));sum+=samples[j]*weight;n+=weight;}const s=Math.max(-1,Math.min(1,n?sum/n:0));v.setInt16(44+i*2,s<0?s*32768:s*32767,true);}return new Blob([bytes],{type:'audio/wav'});}
 // Queue in capture order. Never rewrite previously displayed words.
 function enqueue(samples,rate,trimStart=0,trimEnd=0){
   if(!meeting||failure)return;
   pending++;
   const thisMeeting=meeting;
   const lang=chosenLanguage;
   queue=queue.then(async()=>{
     if(failure)return;
     const data=formData({language:lang,trim_start:trimStart,trim_end:trimEnd});
     data.append('audio',wavBlob(samples,rate),'chunk.wav');
     const result=await post(thisMeeting.chunk_url,data);
     if(!stopping){appendLive(result.text);say(pending>2?'Listening — processing '+pending+' queued audio windows.':'Listening — confirmed words appear automatically.');}
   }).catch(e=>{
     failure=e.message+' Some unprocessed audio may not have been transcribed.';
     if(!stopping)void finish();
   }).finally(()=>{pending--;});
   // A bounded backlog protects memory; drain every accepted window before saving.
   if(pending>=120&&!stopping){say('Processing cannot keep up. Saving all queued audio before stopping.',true);void finish('Processing could not keep up; capture stopped to protect memory.');}
 }
 form.onsubmit=async event=>{event.preventDefault();if(active||stopping||starting)return;starting=true;clearLive();lockInputs(true);meeting=null;failure='';queue=Promise.resolve();pending=0;chosenLanguage=language.value;instant=useInstant();captionOffset=0;state.textContent='Connecting…';try{
   const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
   if(instant){const version=Number((navigator.userAgent.match(/Chrome\/(\d+)/)||[])[1]);if(!Recognition||!version||version<135)throw Error('Instant captions require recent Chrome or Edge (Chromium 135+). Update the browser, or uncheck instant captions to use Whisper.');}
   // Ask for share permission directly from the user's click. Browser capture cannot silently pair hardware.
   if(share.checked){if(!navigator.mediaDevices.getDisplayMedia)throw Error('Meeting audio sharing is unsupported in this browser.');const shared=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});streams.push(shared);if(!shared.getAudioTracks().length)throw Error('No shared audio. Select a meeting tab and enable Share audio.');}
   const mic=await navigator.mediaDevices.getUserMedia({audio:{...(device.value?{deviceId:{exact:device.value}}:{}),echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});streams.push(mic);ctx=new AudioContext();await ctx.resume();if(!instant)await ctx.audioWorklet.addModule(panel.dataset.workletUrl);
   analyser=ctx.createAnalyser();analyser.fftSize=2048;const mix=ctx.createGain();mix.gain.value=streams.length>1?.5:1;for(const stream of streams){const source=ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));source.connect(mix);}
   if(!instant)recorder=new AudioWorkletNode(ctx,'meeting-capture');
   meeting=await post(panel.dataset.startUrl,formData({title:title.value.trim()}));
   mix.connect(analyser);
   if(recorder){recorder.port.onmessage=({data})=>{if(data.done){flushResolve?.();return;}if(data.samples)enqueue(data.samples,data.rate,data.trimStart||0,data.trimEnd||0);};analyser.connect(recorder);recorder.connect(ctx.destination);}
   else {const silent=ctx.createGain();silent.gain.value=0;analyser.connect(silent);silent.connect(ctx.destination);}
   for(const stream of streams)for(const track of stream.getTracks())track.addEventListener('ended',()=>{if(active&&!stopping){say('Audio device or sharing stopped. Saving captured speech.');void finish();}});
   active=true;starting=false;livePanel.hidden=false;stop.disabled=false;state.textContent='Listening';draw();
   if(instant){
     captions=new StreamingCaptions({Recognition,track:mic.getAudioTracks()[0],lang:({en:'en-IN',hi:'hi-IN',mr:'mr-IN'})[chosenLanguage],onFinal:saveCaption,onInterim:showInterim,onReady:()=>say('Listening — speak now. Live captions appear below the waveform.'),onError:error=>{failure=error;if(!stopping)void finish();}});
     say('Starting microphone recognition…');captions.start();
   }else {say('Listening — local Whisper text appears below the waveform as audio windows finish.');}
 }catch(e){starting=false;clearLive();release();if(meeting){try{await post(meeting.finish_url,formData({failed:'1'}));}catch{}}lockInputs(false);stop.disabled=true;state.textContent='Disconnected';say(e.message,true);}};
 async function finish(reason=''){if(stopping||!meeting)return;let flushError='';stopping=true;clearLive();markStopping(meeting.id,true);channel?.postMessage({id:meeting.id,type:'stopping'});stop.disabled=true;state.textContent='Saving…';say('Saving meeting…');try{
   if(captions){const finalized=await captions.stop();if(!finalized)flushError='Recognition did not finalize before timeout; confirmed text is retained.';}
   if(recorder){await new Promise(resolve=>{const timer=setTimeout(()=>{flushResolve=null;flushError='Could not flush the final audio window.';resolve();},3000);flushResolve=()=>{clearTimeout(timer);flushResolve=null;resolve();};recorder.port.postMessage('flush');});}
   active=false;release();await queue;failure=failure||flushError;const result=await post(meeting.finish_url,formData({failed:failure?'1':'0'}));state.textContent=result.status;markStopping(meeting.id,false);channel?.postMessage({id:meeting.id,type:'finished',status:result.status});say(failure?failure+' Read previously saved text in Meeting History.':(reason?reason+' ':'')+'Capture stopped. Read your saved transcript in Meeting History.',!!failure||!!reason);void refreshHistory();
 }catch(e){state.textContent='Save failed';channel?.postMessage({id:meeting.id,type:'save-error'});say(e.message+' Previously processed text remains saved. If status is still Listening, check the server.',true);}finally{active=false;stopping=false;release();lockInputs(false);stop.disabled=true;}}
 stop.onclick=()=>void finish();window.addEventListener('beforeunload',e=>{if(active||stopping||starting){e.preventDefault();e.returnValue='';}});
})();
