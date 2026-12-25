// Junta el audio del micrófono en bloques y los pasa a la página. No guarda ni envía nada.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (x) {
      this.buf.set(x, this.n);
      this.n += x.length;
      if (this.n === this.buf.length) {
        // currentFrame es el comienzo de este tramo.
        this.port.postMessage({ block: this.buf.slice(), end: currentFrame + x.length });
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("tap", Tap);
