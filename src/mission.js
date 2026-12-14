(() => {
  function getMissionNotes(notes, random = Math.random) {
    const pool = [...notes];
    const round = [];
    while (pool.length && round.length < 3) {
      round.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    }
    return round;
  }

  globalThis.AirRecorderMission = Object.freeze({ getMissionNotes });
})();
