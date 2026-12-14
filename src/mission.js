(() => {
  const firstNotes = ["B", "A", "G"];

  function orderMissionNotes(notes) {
    const starterNotes = firstNotes
      .map((name) => notes.find((note) => note.noteName === name))
      .filter(Boolean);
    return [...starterNotes, ...notes.filter((note) => !starterNotes.includes(note))];
  }

  function getMissionRound(notes, index) {
    const start = Math.floor(index / 3) * 3;
    return notes.slice(start, start + 3);
  }

  globalThis.AirRecorderMission = Object.freeze({ orderMissionNotes, getMissionRound });
})();
