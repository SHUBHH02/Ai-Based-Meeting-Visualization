'use strict';
// Browser streaming recognition. Final results are committed once; only the
// current unfinished phrase can be revised. No Whisper batch is needed here.
class StreamingCaptions {
    constructor({Recognition, track, lang, onFinal, onInterim, onError, onReady}) {
        Object.assign(this, {Recognition, track, lang, onFinal, onInterim, onError, onReady});
        this.wanted = false;
        this.recognition = null;
        this.restart = null;
        this.finish = null;
    }
    start() {
        this.wanted = true;
        this.open();
    }
    open() {
        if (!this.wanted) return;
        const recognition = new this.Recognition();
        this.recognition = recognition;
        let committed = 0;
        recognition.lang = this.lang;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.onstart = () => { if (this.wanted) this.onReady(); };
        recognition.onresult = event => {
            if (this.recognition !== recognition) return;
            let interim = '';
            for (let i = committed; i < event.results.length; i++) {
                const result = event.results[i];
                const text = result[0].transcript.trim();
                if (result.isFinal) {
                    committed = i + 1;
                    if (text) this.onFinal(text);
                } else if (text) interim += (interim ? ' ' : '') + text;
            }
            this.onInterim(interim);

        };
        recognition.onerror = event => {
            if (this.recognition !== recognition || !this.wanted) return;
            if (event.error === 'no-speech') return; // onend restarts
            this.wanted = false;
            this.onError('Live recognition: ' + event.error + '. Check microphone permissions and internet access.');
        };
        recognition.onend = () => {
            if (this.recognition !== recognition) return;
            this.recognition = null;
            this.onInterim('');
            if (this.finish) this.finish(true);
            if (this.wanted) this.restart = setTimeout(() => this.open(), 200);
        };
        try { recognition.start(this.track); }
        catch (error) {
            this.recognition = null;
            this.wanted = false;
            this.onError('Streaming microphone recognition could not start: ' + error.message);
        }
    }
    stop() {
        this.wanted = false;
        clearTimeout(this.restart);
        const recognition = this.recognition;
        if (!recognition) return Promise.resolve(true);
        return new Promise(resolve => {
            const timer = setTimeout(() => {
                this.recognition = null;
                try { recognition.abort(); } catch {}
                this.finish(false);
            }, 3000);
            this.finish = ok => {
                clearTimeout(timer);
                this.finish = null;
                resolve(ok);
            };
            try { recognition.stop(); } catch {
                this.recognition = null;
                this.finish(false);
            }
        });
    }
}
