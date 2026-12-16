'use strict';
(() => {
 const page=document.getElementById('transcript-page'), output=document.getElementById('transcription-output'), status=document.getElementById('meeting-status'), msg=document.getElementById('stream-message'), form=document.getElementById('transcription-form');
 const savedLink=document.getElementById('saved-transcript-link');
 let stopped=false, timer=0, terminal=false;
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('meetai-live'):null;
 function clearLive(){stopped=true;output.textContent='';}
 function complete(value){clearLive();terminal=true;clearTimeout(timer);status.textContent=value;msg.textContent='Live display cleared. Open Saved Transcript to read your meeting.';if(savedLink)savedLink.hidden=false;}
 if(page.dataset.live==='yes'){
   try{if(localStorage.getItem('meetai-stopping-'+page.dataset.meetingId)){clearLive();status.textContent='Saving…';msg.textContent='Saving remaining speech…';}}catch{}
   if(channel)channel.onmessage=({data})=>{
     if(String(data.id)!==page.dataset.meetingId)return;
     if(data.type==='stopping'){clearLive();status.textContent='Saving…';msg.textContent='Saving remaining speech…';}
     else if(data.type==='finished')complete(data.status);
     else if(data.type==='save-error'){clearLive();status.textContent='Save failed';msg.textContent='Check the dashboard. Previously processed text remains saved.';if(savedLink)savedLink.hidden=false;}
   };
   async function poll(){
     if(terminal)return;
     try{
       const res=await fetch(page.dataset.statusUrl,{cache:'no-store'});
       if(!res.ok)throw Error('HTTP '+res.status);
       const data=await res.json();if(terminal)return;
       if(data.status!=='Listening'){complete(data.status);return;}
       if(!stopped){status.textContent=data.status;const text=data.transcription||'';if(output.textContent!==text){if(output.textContent&&text.startsWith(output.textContent))output.append(document.createTextNode(text.slice(output.textContent.length)));else output.textContent=text;}msg.textContent='Live updates — keep the capture dashboard open.';}
       timer=setTimeout(poll,600);
     }catch(e){if(terminal)return;if(!stopped)msg.textContent='Could not refresh transcript. Retrying…';timer=setTimeout(poll,2000);}
   }
   if(stopped||status.textContent.trim()==='Listening')poll();else complete(status.textContent.trim());
 }
 if(form)form.addEventListener('submit',async e=>{e.preventDefault();const button=document.getElementById('submit-button'), old=output.textContent;button.disabled=true;status.textContent='Processing';msg.textContent='Generating transcript…';output.textContent='';try{const data=new FormData(form),res=await fetch(location.href,{method:'POST',body:data,headers:{'X-CSRFToken':data.get('csrfmiddlewaretoken')}});if(!res.ok||!res.body)throw Error('Server error '+res.status);const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='',finished=false;const handle=line=>{if(!line.trim())return;const event=JSON.parse(line);if(event.type==='word')output.textContent+=event.text;else if(event.type==='done'){finished=true;status.textContent='Completed';msg.textContent=event.message;}else if(event.type==='error')throw Error(event.message);};while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop();lines.forEach(handle);}buffer+=decoder.decode();if(buffer.trim())handle(buffer);if(!finished)throw Error('Stream ended before transcription was saved.');if(!output.textContent.trim())output.textContent='No speech detected.';button.textContent='Regenerate Transcript';}catch(e){output.textContent=old;status.textContent='Failed';msg.textContent=e.message;}finally{button.disabled=false;}});
})();
