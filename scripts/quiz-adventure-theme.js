// Original 32-bar casual handheld town theme, 104 BPM in G major.
// Each melody entry is [pitch, start beat, length in beats].
module.exports = function buildQuizAdventure(note) {
  const beat = 60 / 104;
  const events = [];
  const chords = [
    ['G2', 'B3', 'D4'], ['D3', 'F#4', 'A4'], ['E3', 'G4', 'B4'], ['C3', 'E4', 'G4'],
    ['A2', 'C4', 'E4'], ['D3', 'F#4', 'A4'], ['G2', 'B3', 'D4'], ['D3', 'F#4', 'A4'],
    ['E3', 'G4', 'B4'], ['B2', 'D4', 'F#4'], ['C3', 'E4', 'G4'], ['G2', 'B3', 'D4'],
    ['A2', 'C4', 'E4'], ['C3', 'E4', 'G4'], ['D3', 'F#4', 'A4'], ['D3', 'F#4', 'A4'],
  ];
  const phrases = [
    [['B4', 0, 1.25], ['D5', 1.5, 0.5], ['G4', 2.5, 1]],
    [['A4', 0.5, 0.75], ['F#4', 1.5, 0.5], ['D5', 2.5, 0.75]],
    [['B4', 0, 0.75], ['G4', 1, 0.5], ['E5', 2, 1.25]],
    [['D5', 0, 0.5], ['C5', 0.75, 1.25], ['G4', 2.5, 0.75]],
    [['A4', 0.5, 0.75], ['C5', 1.5, 0.5], ['E5', 2.5, 1]],
    [['D5', 0, 1.25], ['A4', 1.75, 0.5], ['F#4', 2.75, 0.75]],
    [['B4', 0, 0.75], ['A4', 1, 0.5], ['G4', 2, 1.25]],
    [['F#4', 1, 0.5], ['A4', 2, 0.75], ['B4', 3.25, 0.4]],
    [['E5', 0, 1.5], ['B4', 2, 0.75], ['G4', 3, 0.5]],
    [['F#4', 0.5, 0.75], ['B4', 1.5, 0.5], ['D5', 2.5, 1]],
    [['E5', 0, 0.75], ['D5', 1, 0.5], ['C5', 2, 1.25]],
    [['B4', 0.5, 0.75], ['D5', 1.5, 0.5], ['G4', 2.5, 0.75]],
    [['A4', 0, 1.25], ['C5', 1.75, 0.5], ['B4', 2.75, 0.75]],
    [['G4', 0.5, 0.5], ['C5', 1.25, 0.75], ['E5', 2.5, 0.75]],
    [['D5', 0, 1], ['A4', 1.5, 0.5], ['F#4', 2.5, 1]],
    [['A4', 0.5, 0.75], ['F#4', 1.5, 0.75], ['D4', 2.75, 0.75]],
  ];
  function add(bar, offset, length, frequency, volume, voice, release = 0.035) {
    events.push({ start: (bar * 4 + offset) * beat, duration: length * beat,
      frequency, volume, voice, attack: 0.012, release });
  }
  for (let bar = 0; bar < 32; bar += 1) {
    const chord = chords[bar % 16];
    const root = note(chord[0]);
    const reprise = bar >= 16;
    phrases[bar % 16].forEach(([pitch, offset, length]) => {
      add(bar, offset, length * 0.92, note(pitch), 0.10, reprise ? 'woodwind' : 'ui', 0.08);
    });
    // An easy two-beat bass sway leaves room for the melody and quiz feedback.
    [1, 1.5].forEach((ratio, index) => {
      add(bar, index * 2, 1.1, root * ratio, 0.09, 'chipBass', 0.09);
    });
    // Quiet broken chords alternate their direction on the return section.
    const arp = [root * 4, note(chord[1]), note(chord[2]), note(chord[1])];
    for (let step = 0; step < 4; step += 1) {
      add(bar, step + 0.5, 0.45, arp[reprise ? 3 - step : step], 0.024, 'chipArp', 0.09);
    }
    [0, 2].forEach((offset) => add(bar, offset, 0.24, 65, 0.045, 'chipKick', 0.065));
    add(bar, 3, 0.16, 180, 0.018, 'chipSnare', 0.06);
  }
  return { duration: 32 * 4 * beat, events };
};
