// A small, damped room for the quiz theme. Process one warm-up loop so the
// reverb from the end continues naturally into the beginning of the loop.
module.exports = function addMusicRoom(samples, sampleRate) {
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((delay) => ({
    buffer: new Float64Array(Math.round(delay * sampleRate)),
    cursor: 0,
    damped: 0,
    feedback: 10 ** (-3 * delay / 0.55),
  }));
  const diffuser = new Float64Array(Math.round(0.0053 * sampleRate));
  let diffuserCursor = 0;
  let softened = 0;
  const toneAlpha = 1 - Math.exp(-2 * Math.PI * 2400 / sampleRate);
  const output = new Float64Array(samples.length);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < samples.length; index += 1) {
      softened += toneAlpha * (samples[index] - softened);
      let reflections = 0;
      for (const comb of combs) {
        const delayed = comb.buffer[comb.cursor];
        comb.damped += 0.3 * (delayed - comb.damped);
        comb.buffer[comb.cursor] = softened + comb.damped * comb.feedback;
        comb.cursor = (comb.cursor + 1) % comb.buffer.length;
        reflections += delayed / combs.length;
      }
      const diffuse = diffuser[diffuserCursor] - reflections * 0.5;
      diffuser[diffuserCursor] = reflections + diffuse * 0.5;
      diffuserCursor = (diffuserCursor + 1) % diffuser.length;
      if (pass === 1) output[index] = softened * 0.78 + diffuse * 0.28;
    }
  }
  let peak = 0;
  for (const value of output) peak = Math.max(peak, Math.abs(value));
  // Preserve the softer mix; only attenuate if the room exceeds the headroom.
  const scale = peak > 0.62 * 32767 ? 0.62 * 32767 / peak : 1;
  return Int16Array.from(output, (value) => Math.round(value * scale));
};
