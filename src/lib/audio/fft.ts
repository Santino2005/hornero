/** Magnitudes del espectro (n/2 valores) con ventana de Hann. El largo debe ser potencia de 2. */
export function spectrum(samples: Float32Array): Float32Array {
  const n = samples.length;
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const a = (-2 * Math.PI * k) / size;
      const wr = Math.cos(a);
      const wi = Math.sin(a);
      for (let i = k; i < n; i += size) {
        const r = re[i + half] * wr - im[i + half] * wi;
        const m = re[i + half] * wi + im[i + half] * wr;
        re[i + half] = re[i] - r;
        im[i + half] = im[i] - m;
        re[i] += r;
        im[i] += m;
      }
    }
  }
  const out = new Float32Array(n / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i], im[i]);
  return out;
}

export function rms(samples: Float32Array): number {
  let s = 0;
  for (const x of samples) s += x * x;
  return Math.sqrt(s / samples.length);
}
