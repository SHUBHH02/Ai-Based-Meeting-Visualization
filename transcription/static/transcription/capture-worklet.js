// Speech-aware windows: flush after a pause, or use shared context at a forced cut.
// Only the newly committed portion of an overlapping window becomes saved text.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.max = Math.round(sampleRate * 4.8);
    this.min = Math.round(sampleRate * 1.6);
    this.overlap = Math.round(sampleRate * 0.8);
    this.frame = Math.max(1, Math.round(sampleRate * 0.02));
    this.pause = Math.round(sampleRate * 0.38);
    this.buffer = new Float32Array(this.max);
    this.used = 0;
    this.leading = 0;
    this.energy = 0;
    this.frameUsed = 0;
    this.quiet = 0;
    this.active = true;
    this.port.onmessage = ({data}) => {
      if (data === 'flush' && this.active) {
        this.active = false;
        this.send(false);
        this.port.postMessage({done:true});
      }
    };
  }
  send(forced) {
    if (!this.used) return;
    const samples = this.buffer.slice(0, this.used);
    const keep = forced ? Math.min(this.overlap, this.used) : 0;
    // Previous window withheld the latter half of its overlap; this one owns it.
    const trimStart = this.leading / 2 / sampleRate;
    const trimEnd = keep / 2 / sampleRate;
    if (keep) this.buffer.copyWithin(0, this.used - keep, this.used);
    this.used = keep;
    this.leading = keep;
    this.quiet = 0;
    this.energy = 0;
    this.frameUsed = 0;
    this.port.postMessage({samples, rate:sampleRate, trimStart, trimEnd}, [samples.buffer]);
  }
  process(inputs) {
    if (!this.active) return true;
    const channels = inputs[0];
    if (!channels || !channels.length) return true;
    for (let i=0; i<channels[0].length; i++) {
      let sample = 0;
      for (const ch of channels) sample += ch[i];
      sample /= channels.length;
      this.buffer[this.used++] = sample;
      this.energy += sample * sample;
      this.frameUsed++;
      if (this.frameUsed >= this.frame) {
        const rms = Math.sqrt(this.energy / this.frameUsed);
        // A pause only controls where to cut; it never discards quiet speech.
        this.quiet = rms < 0.008 ? this.quiet + this.frameUsed : 0;
        this.energy = 0;
        this.frameUsed = 0;
      }
      if (this.used - this.leading >= this.min && this.quiet >= this.pause) this.send(false);
      else if (this.used === this.max) this.send(true);
    }
    return true;
  }
}
registerProcessor('meeting-capture', CaptureProcessor);
