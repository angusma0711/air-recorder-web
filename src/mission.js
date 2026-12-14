(() => {
  const firstNotes = ["B", "A", "G"];

  function getMissionNotes(notes) {
    const starterNotes = firstNotes
      .map((name) => notes.find((note) => note.noteName === name))
      .filter(Boolean);
    return [...starterNotes, ...notes.filter((note) => !starterNotes.includes(note))].slice(0, 3);
  }

  globalThis.AirRecorderMission = Object.freeze({ getMissionNotes });
})();
