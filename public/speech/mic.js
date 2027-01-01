// Gibt den Mikrofon-Ton blockweise an die Spracherkennung weiter (AudioWorklet).
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(Math.round(sampleRate / 8)); this.n = 0 }
  process(inputs) {
    const ch = inputs[0]?.[0]
    if (!ch) return true
    let i = 0
    while (i < ch.length) {
      const k = Math.min(ch.length - i, this.buf.length - this.n)
      this.buf.set(ch.subarray(i, i + k), this.n)
      i += k; this.n += k
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0 }
    }
    return true
  }
}
registerProcessor('oikos-mic', Mic)
