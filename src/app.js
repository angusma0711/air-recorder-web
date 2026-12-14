(() => {
const { FINGER_STATES, HOLE_KEYS, HOLE_METADATA, RECORDER_SYSTEMS, createOpenFingering, getDefaultActivePitchIds } = globalThis.AirRecorderData;
const { accuracy, buildChoices, compareFingerings } = globalThis.AirRecorderLogic;
const { renderAllNotation } = globalThis.AirRecorderNotation;
const { translate } = globalThis.AirRecorderI18n;
const { buildWrittenFingeringGuide } = globalThis.AirRecorderFingeringGuide;
const { BrowserPitchDetector } = globalThis.AirRecorderPitch;
const { getMissionNotes } = globalThis.AirRecorderMission;

const root = document.querySelector("#app");
const demoSound = new globalThis.AirRecorderSound.RecorderSound(() => render());
let demoError = false;
const planets = { repair: "✦", learn: "♪", fingering: "●", identify: "?", staff: "譜" };
const progress = new Map();

const stored = loadPreferences();
const activeBySystem = Object.fromEntries(Object.keys(RECORDER_SYSTEMS).map((id) => {
  const valid = new Set(RECORDER_SYSTEMS[id].notes.map((note) => note.pitchId));
  const saved = Array.isArray(stored.activeBySystem?.[id]) ? stored.activeBySystem[id].filter((pitch) => valid.has(pitch)) : [];
  return [id, new Set(saved.length ? saved : getDefaultActivePitchIds(id))];
}));

const state = {
  screen: "setup", language: loadLanguage(), systemId: RECORDER_SYSTEMS[stored.systemId] ? stored.systemId : "baroque",
  activeBySystem, settingsOpen: false, mode: "repair",
  input: createOpenFingering(), feedback: null, differences: [],
  detector: { status: "idle", reading: null, errorKey: null },
  mission: null,
  hintOpen: false,
  stats: { attempts: 0, correct: 0, practiced: new Set() }
};

const pitchDetector = new BrowserPitchDetector({
  onState(status) { state.detector.status = status; if (status === "idle") state.detector.reading = null; render(); },
  onWaiting() {
    if (state.detector.status !== "waiting" || state.detector.reading) {
      state.detector.status = "waiting"; state.detector.reading = null; render();
    }
  },
  onPitch(reading) {
    const previous = state.detector.reading;
    state.detector.status = "detected";
    state.detector.reading = reading;
    state.detector.errorKey = null;
    if (state.screen === "mission") {
      const note = missionNotes()[state.mission.index];
      if (!note || state.mission.cleared || state.mission.manual) return;
      if (reading.pitchId === note.pitchId) return clearStation();
      if (previous?.pitchId === reading.pitchId) return;
    }
    render();
  },
  onError(error) { state.detector.status = "error"; state.detector.reading = null; state.detector.errorKey = error?.message === "disconnected" ? "microphoneDisconnected" : "microphoneUnavailable"; render(); }
});

root.addEventListener("click", handleClick);
root.addEventListener("change", handleChange);
root.addEventListener("keydown", handleKeydown);
root.addEventListener("cancel", () => { state.settingsOpen = false; }, true);
window.addEventListener("beforeunload", () => pitchDetector.stop());
window.addEventListener("pagehide", () => demoSound.stop());
render();

function t(key, values) { return translate(state.language, key, values); }
function gameText(key, values = {}) {
  return globalThis.AirRecorderMissionCopy[state.language][key]
    .replace(/\{(\w+)\}/g, (_, name) => values[name]);
}
function loadLanguage() { try { return sessionStorage.getItem("air-recorder-language") === "en" ? "en" : "zh"; } catch { return "zh"; } }
function loadPreferences() { try { return JSON.parse(localStorage.getItem("air-recorder-v1") || "{}"); } catch { return {}; } }
function savePreferences() {
  try { localStorage.setItem("air-recorder-v1", JSON.stringify({ systemId: state.systemId,
    activeBySystem: Object.fromEntries(Object.entries(state.activeBySystem).map(([id, pitches]) => [id, [...pitches]])) })); } catch { /* Optional storage. */ }
}
function currentSystem() { return RECORDER_SYSTEMS[state.systemId]; }
function activeNotes() { const active = state.activeBySystem[state.systemId]; return currentSystem().notes.filter((note) => active.has(note.pitchId)); }
function displayedNote() { return state.mission?.notes[state.mission.index]; }
function systemLabel(id, short = false) { const suffix = short ? "Short" : ""; return t(`system${id[0].toUpperCase()}${id.slice(1)}${suffix}`); }
function setLanguage(language) {
  if (!["zh", "en"].includes(language) || state.language === language) return;
  state.language = language; try { sessionStorage.setItem("air-recorder-language", language); } catch { /* Optional. */ } render();
}
function resetSession() { state.stats = { attempts: 0, correct: 0, practiced: new Set() }; }
function setSystem(systemId) {
  if (!RECORDER_SYSTEMS[systemId]) return;
  state.systemId = systemId; savePreferences(); progress.clear(); resetMission(); render();
}
function recordAttempt(correct) { state.stats.attempts += 1; if (correct) state.stats.correct += 1; state.stats.practiced.add(displayedNote().pitchId); }

function render() {
  const focused = root.contains(document.activeElement) ? document.activeElement : null;
  document.documentElement.lang = state.language === "en" ? "en" : "zh-Hant";
  document.title = `Air Recorder · ${gameText("game")}`;
  const skip = document.querySelector(".skip-link"); if (skip) skip.textContent = t("skip");
  if (state.screen === "setup") renderSetup();
  else renderMission();
  if (focused && !state.settingsOpen) {
    const action = focused.dataset.action;
    const replacement = [...root.querySelectorAll("[data-action]")].find((element) =>
      element.dataset.action === action && element.dataset.hole === focused.dataset.hole &&
      element.dataset.language === focused.dataset.language && element.dataset.mode === focused.dataset.mode &&
      element.dataset.index === focused.dataset.index && element.dataset.pitch === focused.dataset.pitch && !element.disabled);
    const next = state.mission?.cleared && action === "stop-pitch" ? root.querySelector('[data-action="next-station"]') : null;
    (replacement || next)?.focus({ preventScroll: true });
  }
  requestAnimationFrame(() => { renderAllNotation(root); const dialog = root.querySelector("#lesson-settings-dialog"); if (state.settingsOpen && dialog && !dialog.open) dialog.showModal(); });
}
function missionNotes() { return state.mission.notes; }
function resetMission() {
  const notes = getMissionNotes(activeNotes(), state.mode);
  state.mission = { notes, index: 0, cleared: false, manual: ["fingering", "staff"].includes(state.mode) };
  progress.set(state.mode, state.mission);
  resetMissionInput();
}
function resetMissionInput() {
  state.hintOpen = false;
  const note = displayedNote();
  if (note && state.mode === "identify" && state.mission.choiceIndex !== state.mission.index) {
    state.mission.choices = buildChoices(activeNotes(), note);
    state.mission.choiceIndex = state.mission.index;
  }

  state.input = createOpenFingering();
  state.feedback = null;
  state.differences = [];
  demoError = false;
}
function announceMission(message) {
  document.querySelector("#mission-announcement").textContent = message;
}
function clearStation() {
  recordAttempt(true);
  state.mission.cleared = true;
  demoError = false;
  demoSound.stop();
  state.hintOpen = false;
  announceMission(gameText(state.mission.manual ? "fingerSuccess" : "success"));
  if (pitchDetector.running) void pitchDetector.stop();
  render();
}
function missionHeader() {
  const canShowTip = state.screen === "mission" && !state.mission.cleared && displayedNote() && state.mode !== "identify";
  return `<header class="mission-header"><span class="mission-brand">Air Recorder</span><div>${languageControl()}
    ${canShowTip ? hintButton() : ""}
    <button class="mission-quiet" type="button" data-action="open-settings">${t("lessonSettings")}</button>
  </div></header>`;
}
function planetMap() {
  const current = state.mode;
  return `<nav class="planet-map" aria-label="${gameText("map")}">
    ${Object.keys(planets).map((id) => `<button class="planet-stop planet-${id}" type="button"
      data-action="visit-planet" data-mode="${id}" ${id === current ? 'aria-current="page"' : ""}>
      <span class="planet-orb" aria-hidden="true">${planets[id]}</span>
      <span><strong>${gameText(id)}</strong><small>${gameText(id + "Action")}</small></span>
    </button>`).join("")}
  </nav>`;
}
function hintButton() {
  return `<button class="mission-quiet" type="button" data-action="toggle-tip" aria-expanded="${state.hintOpen}" aria-controls="planet-tip">${gameText("hint")}</button>`;
}
function hintPanel(note) {
  if (!state.hintOpen || !note) return "";
  const guide = buildWrittenFingeringGuide(note, state.systemId, state.language);
  const keyLines = guide.lines.filter((line) => line.state !== "open");
  const shortLines = keyLines.map((line) => {
    const hole = line.hole ? t("numberedHole", { number: line.hole }) : t("backHole");
    return `<li><strong>${hole}</strong> · ${t("guideState_" + line.state).replace(/[:：]$/, "")}</li>`;
  }).join("");
  return `<aside class="planet-tip" id="planet-tip" aria-labelledby="planet-tip-title">
    <div class="planet-tip-header"><h2 id="planet-tip-title">${gameText("hintTitle", { note: note.displayLabel })}</h2>
    <button class="mission-quiet" type="button" data-action="close-tip">${gameText("closeHint")}</button></div>
    ${notationHtml(note)}
    <div class="planet-tip-fingers">${recorderSvg(note.fingering, false, [], "tip")}</div>
    ${shortLines ? `<ul>${shortLines}</ul>` : ""}<p>${gameText(keyLines.length ? "otherHoles" : "allOpen")}</p>
  </aside>`;
}
function renderMission() {
  const mission = state.mission;
  const notes = missionNotes();
  const note = notes[mission.index];
  const count = mission.index + Number(mission.cleared);
  const stations = notes.map((item, index) => {
    const status = index < count ? "lit" : index === mission.index ? "current" : "upcoming";
    return `<li class="station ${status}" ${status === "current" ? 'aria-current="step"' : ""}>
      <span class="station-lamp" aria-hidden="true">${status === "lit" ? "✦" : "○"}</span>
      <strong>${status !== "lit" && ["staff","identify"].includes(state.mode) ? "★ " + (index + 1) : item.displayLabel}</strong><small>${gameText(status)}</small>
    </li>`;
  }).join("");
  root.innerHTML = `<div class="mission-shell">${missionHeader()}${planetMap()}
    <main id="main-content" class="mission-main game-board">
      <section class="moon-stage" aria-labelledby="mission-title">
        <div class="moon-heading"><h1 id="mission-title">${gameText(state.mode)}</h1>
          <p>${gameText("progress", { count, total: notes.length })}</p>
        </div>
        <ol class="station-map" style="--stations:${notes.length}">${stations}</ol>
        ${note && !mission.cleared ? challenge(note) : ""}
      </section>
      ${note ? missionConsole(note, notes.length) : `<section class="mission-console">
        <div><h2>${gameText("complete")}</h2><p>${gameText("completeMessage")}</p></div>
        <button class="mission-primary" type="button" data-action="replay-mission">${gameText("replay")}</button>
      </section>`}
    </main>${!mission.cleared ? hintPanel(note) : ""}${lessonSettingsDialog(currentSystem())}</div>`;
}
function challenge(note) {
  const { manual } = state.mission;
  const showPattern = state.mode === "identify" || state.mode === "learn";
  const staff = state.mode === "staff" ? notationHtml(note) : "";
  if (!manual && !showPattern && !staff) return "";
  const pattern = manual ? state.input : note.fingering;
  const pads = ["thumb", ...HOLE_KEYS].map(key => {
    const value = key === "thumb" ? pattern.thumb : pattern.holes[key];
    const meta = HOLE_METADATA[key];
    const name = meta.shortLabel + (meta.side ? (meta.side === "left" ? "‹" : "›") : "");
    const label = holeLabel(key) + " · " + stateText(value);
    const tag = manual ? "button" : "span";
    const cue = state.mode === "learn" && manual && (key === "thumb" ? note.fingering.thumb : note.fingering.holes[key]) !== value;
    return `<${tag} ${manual ? 'type="button" data-action="toggle-hole" data-hole="' + key + '"' : 'role="img"'}
      class="pad ${meta.hand} ${value} ${state.differences.some(item => item.key === key) ? "miss" : cue ? "cue" : ""}" aria-label="${label}">
      <b>${stateSymbol(value)}</b>${name}</${tag}>`;
  });
  return `<div class="challenge">${staff}${manual || showPattern ? `<div class="pads">
    <div>${pads.slice(0,4).join("")}</div><div>${pads.slice(4).join("")}</div></div>` : ""}</div>`;
}

function missionConsole(note, total) {
  const { mission, mode, detector } = state;
  const running = pitchDetector.running;
  const requesting = detector.status === "requesting";
  const guess = mode === "identify";
  const label = { note: note.displayLabel };
  let title = gameText(mission.manual ? "fingerTarget" : "target", label);
  let message = gameText("idle");
  if (mode === "staff") title = gameText("staffAction");
  if (guess) {
    title = t("whatNote");
    message = state.feedback ? t("tryAgain") : gameText("smallGuide");
  } else if (mission.manual) {
    message = state.differences.length ? localizedFeedback(state.differences) : gameText(mode === "learn" ? "follow" : "smallGuide");
  } else if (requesting) message = gameText("requesting");
  else if (detector.status === "error") message = t(detector.errorKey);
  else if (detector.reading) message = gameText("different", { note: detector.reading.pitchId });
  else if (running) message = gameText("listening");

  let actions;
  if (mission.cleared) {
    title = note.displayLabel + " ✦ " + gameText("success");
    message = "";
    actions = `<button class="mission-primary" type="button" data-action="next-station">${gameText(mission.index + 1 === total ? "finish" : "next")}</button>`;
  } else if (guess) {
    actions = mission.choices.map(item => `<button class="mission-primary ${state.feedback === item.pitchId ? "miss" : ""}" type="button" data-action="answer-note" data-pitch="${item.pitchId}">${item.displayLabel}</button>`).join("");
  } else {
    const main = mission.manual ? "check-mission-fingering" : running ? "stop-pitch" : "start-pitch";
    actions = `<button class="mission-secondary" type="button" data-action="play-demo" ${requesting ? "disabled" : ""}>${gameText(demoSound.playing ? "stopDemo" : "listen")}</button>
      <button class="mission-primary" type="button" data-action="${main}" ${requesting ? "disabled" : ""}>${mission.manual ? t("checkAnswer") : gameText(running ? "stop" : "play")}</button>
      <button class="mission-quiet" type="button" data-action="mission-manual">${gameText(mission.manual ? "fingerCancel" : "muteMode")}</button>`;
  }
  return `<section class="mission-console"><div><h2>${title}</h2><p>${demoError ? t("demoUnavailable") : message}</p></div>
    <div class="mission-actions">${actions}</div></section>`;
}
function languageControl() {
  return `<div class="language-control" role="group" aria-label="${t("language")}"><button type="button" data-action="set-language" data-language="zh" aria-pressed="${state.language === "zh"}">中文</button><span aria-hidden="true">|</span><button type="button" data-action="set-language" data-language="en" aria-pressed="${state.language === "en"}">EN</button></div>`;
}
function recorderOptions() {
  return Object.values(RECORDER_SYSTEMS).map((item) =>
    `<option value="${item.id}" ${item.id === state.systemId ? "selected" : ""}>${systemLabel(item.id)}</option>`).join("");
}
function renderSetup() {
  root.innerHTML = `<div class="mission-shell">${missionHeader()}
    <main id="main-content" class="mission-main">
      <section class="moon-stage mission-intro" aria-labelledby="mission-title">
        <div class="intro-paper">
          <h1 id="mission-title">${gameText("game")}</h1>
          <p>${gameText("welcome")}</p>
          <label for="mission-recorder">${t("chooseRecorder")}</label>
          <select id="mission-recorder" data-action="change-system">${recorderOptions()}</select>
          <button class="mission-primary" type="button" data-action="start">${gameText("enter")}</button>
        </div>
      </section>
    </main>${lessonSettingsDialog(currentSystem())}</div>`;
}
function lessonSettingsDialog(system) {
  const active = state.activeBySystem[state.systemId];
  return `<dialog class="teacher-settings" id="lesson-settings-dialog" aria-labelledby="settings-title"><div class="settings-header"><div><p class="eyebrow">${t("teacherTool")}</p><h2 id="settings-title">${t("settingsTitle")}</h2></div><button class="dialog-close" type="button" data-action="close-settings" aria-label="${t("closeSettings")}">×</button></div><div class="settings-body"><select class="planet-recorder" data-action="change-system" aria-label="${t("currentRecorder")}">${recorderOptions()}</select><div class="note-check-grid">${system.notes.map((note) => `<label class="note-check"><input type="checkbox" data-action="toggle-active-note" value="${note.pitchId}" ${active.has(note.pitchId) ? "checked" : ""}/>${note.displayLabel}</label>`).join("")}</div>
  <div class="stats">${t("practisedNotes")} ${state.stats.practiced.size} · ${t("correctAnswers")} ${state.stats.correct} · ${t("accuracy")} ${accuracy(state.stats.correct, state.stats.attempts)}%
  <button class="mission-quiet" type="button" data-action="reset-session">${t("resetSession")}</button></div></div><div class="dialog-actions"><span class="active-set-label">${t("selectedCount", { count: active.size })}</span><button class="primary-button" type="button" data-action="close-settings">${t("done")}</button></div></dialog>`;
}
function notationHtml(note) {
  if (!note) return "";
  const octaveUp = note.writtenPitchId !== note.pitchId;
  const label = t(octaveUp ? "staffAltOctaveUp" : "staffAlt", { note: note.displayLabel, sounding: note.pitchId.replace("#", "♯") });
  return `<div class="staff-wrap"><div class="notation-container" data-notation-pitch="${note.writtenPitchId}" ${octaveUp ? "data-notation-octave-up" : ""} role="img" aria-label="${label}"></div></div>`;
}
function holeLabel(key) { if (key === "thumb") return t("thumb"); const number = Number(key.match(/\d/)[0]); if (key.endsWith("l")) return t("splitLeft", { number }); if (key.endsWith("r")) return t("splitRight", { number }); return t("hole", { number }); }
function recorderSvg(fingering, interactive, wrongKeys = [], diagramId = "main") {
  const wrong = new Set(wrongKeys); const holes = [["h1",140,105],["h2",140,145],["h3",140,185],["h4",140,225],["h5",140,265],["h6l",124,310],["h6r",156,310],["h7l",124,355],["h7r",156,355]];
  const thumb = holeSvg("thumb", 55, 115, fingering.thumb, interactive, wrong.has("thumb"));
  const front = holes.map(([key, x, y]) => holeSvg(key, x, y, fingering.holes[key], interactive, wrong.has(key))).join("");
  const codes = `<text class="finger-code left" x="15" y="120">LT</text>${[["L1",170,110],["L2",170,150],["L3",170,190],["R1",85,230],["R2",85,270],["R3",82,315],["R4",82,360]].map(([code,x,y]) => `<text class="finger-code ${code[0] === "L" ? "left" : "right"}" x="${x}" y="${y}">${code}</text>`).join("")}`;
  const logicalKeys = ["thumb","h1","h2","h3","h4","h5","h6l","h7l"];
  const summary = logicalKeys.map((key) => { const meta = HOLE_METADATA[key]; const value = key === "thumb" ? fingering.thumb : key === "h6l" || key === "h7l" ? splitState(fingering, meta.hole) : fingering.holes[key]; return `<span class="${meta.hand}"><strong>${meta.shortLabel}</strong> ${stateSymbol(value)}</span>`; }).join("");
  return `<div class="recorder-shell"><svg class="recorder-svg" viewBox="0 0 280 420" role="${interactive ? "group" : "img"}" aria-label="${t(interactive ? "interactiveDiagram" : "recorderDiagram")}"><defs><linearGradient id="half-hole-fill-${diagramId}" x1="0" x2="1"><stop offset="50%" stop-color="#17324d"/><stop offset="50%" stop-color="#fff"/></linearGradient></defs><path class="recorder-body" d="M112 20 H168 L176 55 L164 78 L170 390 Q140 410 110 390 L116 78 L104 55 Z"/><path class="recorder-detail" d="M109 55 H171 M113 74 H167 M111 378 H169 M116 88 H164"/><line class="thumb-guide" x1="74" y1="115" x2="111" y2="115"/>${thumb}${front}${codes}<text class="hand-zone left" x="16" y="88">L ${t("leftHand")}</text><text class="hand-zone right" x="188" y="235">R ${t("rightHand")}</text></svg><div class="fingering-summary" aria-label="${t("holeStates")}">${summary}</div><div class="legend" aria-label="${t("legend")}"><span>● ${t("closed")}</span><span>○ ${t("open")}</span><span>◐ ${t("half")}</span></div><div class="finger-legend" aria-label="${t("handLegend")}">${fingerLegend()}</div></div>`;
}
function fingerLegend() { const keys = ["thumb","h1","h2","h3","h4","h5","h6l","h7l"]; return keys.map((key) => { const meta = HOLE_METADATA[key]; return `<span class="${meta.hand}"><b>${meta.shortLabel}</b> ${t(`finger_${meta.hand}_${meta.finger}`)}</span>`; }).join(""); }
function holeSvg(key, x, y, value, interactive, isWrong) { const hand = HOLE_METADATA[key].hand; const circle = `<circle class="ownership-ring ${hand}" cx="${x}" cy="${y}" r="17"/><circle class="hole ${value} ${isWrong ? "wrong" : ""}" cx="${x}" cy="${y}" r="11"/>`; if (!interactive) return `<g class="hole-group ${hand}">${circle}</g>`; return `<g class="hole-button ${hand}" role="button" tabindex="0" data-action="toggle-hole" data-hole="${key}" aria-label="${holeLabel(key)}：${stateText(value)}，${t(hand === "left" ? "leftHand" : "rightHand")}，${HOLE_METADATA[key].shortLabel}"><circle cx="${x}" cy="${y}" r="24" fill="transparent"/>${circle}</g>`; }
function splitState(fingering, number) { const left = fingering.holes[`h${number}l`]; const right = fingering.holes[`h${number}r`]; return left === right ? left : FINGER_STATES.HALF; }
function stateSymbol(value) { return value === FINGER_STATES.CLOSED ? "●" : value === FINGER_STATES.HALF ? "◐" : "○"; }
function stateText(value) { return t(value === FINGER_STATES.CLOSED ? "closed" : value === FINGER_STATES.HALF ? "half" : "open"); }
function localizedFeedback(differences) { const first = differences[0]; const action = first.expected === "open" ? t("openAction") : first.expected === "half" ? t("halfAction") : t("closeAction"); return t("almost", { hole: holeLabel(first.key), action, more: differences.length > 1 ? t("moreHoles", { count: differences.length - 1 }) : "" }); }

async function startPitchDetection() {
  demoSound.stop();
  if (window.location.protocol === "file:") {
    state.detector = { status: "error", reading: null, errorKey: "openFromLocalhost" }; render(); return;
  }
  state.detector = { status: "requesting", reading: null, errorKey: null }; render();
  try { await pitchDetector.start(); }
  catch (error) { state.detector.status = "error"; state.detector.errorKey = error?.message === "unsupported" ? "detectorUnsupported" : "microphoneUnavailable"; render(); }
}
async function stopPitchDetection() { await pitchDetector.stop(); }
function changeScreen(screen) {
  state.hintOpen = false;
  demoSound.stop();
  void pitchDetector.stop();
  state.screen = screen;
  render();
  const heading = root.querySelector("main h1");
  heading?.setAttribute("tabindex", "-1");
  heading?.focus({ preventScroll: true });
}
function handleClick(event) {
  const control = event.target.closest("[data-action]"); if (!control) return; const action = control.dataset.action;
  if (action === "set-language") return setLanguage(control.dataset.language);
  if (action === "play-demo") {
    if (demoSound.playing) return demoSound.stop();
    const note = displayedNote();
    if (!note || state.mode === "identify") return;
    const pitch = note.pitchId;
    demoError = false;
    // Resume audio directly in the click handler for Safari's gesture policy.
    const playback = demoSound.play(pitch);
    pitchDetector.stop();
    playback.catch(() => { demoError = true; render(); });
    return;
  }
  if (action === "select-system") return setSystem(control.dataset.system);
  if (action === "start") { resetMission(); return changeScreen("mission"); }
  if (action === "visit-planet") {
    const planet = control.dataset.mode;
    if (control.hasAttribute("aria-current")) return;
    if (!Object.hasOwn(planets, planet)) return;
    state.mode = planet;
    state.mission = progress.get(planet);
    if (!state.mission) resetMission();
    else resetMissionInput();
    return changeScreen("mission");
  }
  if (action === "replay-mission") { resetMission(); return render(); }
  if (action === "next-station" && state.mission.cleared) {
    demoSound.stop();
    state.mission.index += 1;
    state.mission.cleared = false;
    resetMissionInput();
    render();
    root.querySelector(".mission-console .mission-primary")?.focus({ preventScroll: true });
    return;
  }
  if (action === "toggle-tip" || action === "close-tip") {
    state.hintOpen = action === "toggle-tip" && !state.hintOpen;
    render();
    root.querySelector(`[data-action="${state.hintOpen ? "close-tip" : "toggle-tip"}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (action === "mission-manual") {
    demoSound.stop();
    void pitchDetector.stop();
    state.mission.manual = !state.mission.manual;
    resetMissionInput();
    return render();
  }
  if (action === "check-mission-fingering") {
    const note = displayedNote();
    if (!note || !state.mission.manual || state.mission.cleared) return;
    const differences = compareFingerings(state.input, note.fingering);
    if (!differences.length || note.alternateFingerings.some((fingering) => !compareFingerings(state.input, fingering).length)) {
      clearStation();
      root.querySelector('[data-action="next-station"]')?.focus({ preventScroll: true });
      return;
    }
    recordAttempt(false);
    state.differences = differences;
    announceMission(localizedFeedback(differences));
    return render();
  }
  if (action === "open-settings") { demoSound.stop(); void pitchDetector.stop(); state.settingsOpen = true; render(); return; }
  if (action === "close-settings") { state.settingsOpen = false; const dialog = root.querySelector("#lesson-settings-dialog"); if (dialog?.open) dialog.close(); return; }
  if (action === "reset-session") { resetSession(); return render(); }
  if (action === "toggle-hole") { toggleHole(control.dataset.hole); return render(); }
  if (action === "answer-note") {
    if (control.dataset.pitch === displayedNote().pitchId) return clearStation();
    recordAttempt(false);
    state.feedback = control.dataset.pitch;
    announceMission(t("tryAgain"));
    return render();
  }
  if (action === "start-pitch") return startPitchDetection();
  if (action === "stop-pitch") return stopPitchDetection();
}
function handleChange(event) {
  const control = event.target.closest("[data-action]"); if (!control) return;
  if (control.dataset.action === "change-system") return setSystem(control.value);
  if (control.dataset.action === "toggle-active-note") { state.settingsOpen = true; const active = state.activeBySystem[state.systemId]; if (control.checked) active.add(control.value); else if (active.size > 1) active.delete(control.value); else { control.checked = true; control.setCustomValidity(t("minimumOne")); control.reportValidity(); control.setCustomValidity(""); return; } savePreferences(); progress.clear(); resetMission(); render(); }
}
function handleKeydown(event) {
  if (state.hintOpen && !state.settingsOpen && event.key === "Escape") {
    event.preventDefault();
    root.querySelector('[data-action="close-tip"]')?.click();
    return;
  }
}
function toggleHole(key) { state.feedback = null; state.differences = []; if (key === "thumb") state.input.thumb = state.input.thumb === "open" ? "closed" : state.input.thumb === "closed" ? "half" : "open"; else if (HOLE_KEYS.includes(key)) state.input.holes[key] = state.input.holes[key] === "open" ? "closed" : "open"; }
})();
