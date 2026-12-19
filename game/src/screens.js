// Title, pause, crash and results screens (DOM overlays).

const $ = (id) => document.getElementById(id);
const SCREENS = ['title', 'pause', 'crash', 'results'];

export function showScreen(name) {
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== name);
}

export function buildTitleScreen(missions, best, onPick) {
  const wrap = $('missionCards');
  wrap.innerHTML = '';
  missions.forEach((m, i) => {
    const card = document.createElement('div');
    card.className = 'card';
    const b = best[m.id];
    card.innerHTML = `<div class="num">MISSION ${i + 1}</div><h3>${m.name}</h3><p>${m.tagline}</p>` +
      `<div class="best">${b ? `BEST ${b.grade} · ${b.score}` : 'NOT FLOWN'}</div>`;
    card.addEventListener('click', () => onPick(i));
    wrap.appendChild(card);
  });
}

export function showCrash(message) {
  $('crashText').textContent = message;
  showScreen('crash');
}

const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export function showResults(r) {
  $('resMission').textContent = r.missionName;
  $('resGrade').textContent = r.grade;
  const rows = [
    ['Time', fmtTime(r.time)],
    [r.ringLabel, `${r.ringsPassed} / ${r.ringsTotal}`],
    ['Perfects', `${r.perfects}  (max combo x${r.maxCombo})`],
    ['Landing score', `${r.landingScore} / 100`],
    ['Touchdown', `${r.touchdownVs.toFixed(1)} m/s · ${Math.round(r.touchdownPoint)} m past threshold`],
    ['Hull', `${Math.round(r.hull * 100)}%`],
    ['Score', String(r.score)],
  ];
  $('resTable').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  showScreen('results');
}

export function hideScreens() {
  showScreen('none');
}
