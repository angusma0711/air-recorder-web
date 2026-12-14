(() => {
  const firstNotes = ["B", "A", "G"];

  function getMissionNotes(notes, mode = "repair", random = Math.random) {
    if (mode !== "repair") {
      const pool = [...notes];
      const round = [];
      while (pool.length && round.length < 3) {
        round.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
      }
      return round;
    }
    const starterNotes = firstNotes
      .map((name) => notes.find((note) => note.noteName === name))
      .filter(Boolean);
    return [...starterNotes, ...notes.filter((note) => !starterNotes.includes(note))].slice(0, 3);
  }

  globalThis.AirRecorderMission = Object.freeze({ getMissionNotes });
})();
