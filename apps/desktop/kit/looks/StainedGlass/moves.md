do: Panes light up one at a time from the centre, like the sun coming round.
do: Then a soft beam sweeps across, and the panes it touches glow brighter.
do: The window never moves. Only light moves, or a very slow camera push in.
do: Build panes from rings and segments in code. 8 to 12px lead joins them.
do: Each pane is bright in the centre, darker at the edge, a little uneven.
do: Coloured light may fall on the floor. Neighbours never share a colour.
never: Panes that fly in, scale or float, or any light except the window.
check: At 0.5s the middle is lit and the outer panes are still dark.
bg: #0d0b14
ink: #f6dfa6
accent: #f2a32c
font: Playfair Display

<style>
#part { background: #0d0b14; }
#part svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#part .floor { position: absolute; left: 850px; top: 965px; width: 900px; height: 90px; border-radius: 50%;
  background: linear-gradient(90deg, #6a35b8, #c4203a, #f2a32c, #c4203a, #6a35b8); filter: blur(34px); }
#part rect { mix-blend-mode: overlay; }
#part h1 { position: absolute; left: 130px; top: 330px; margin: 0; color: #f6dfa6;
  font: 700 190px/1 "Playfair Display"; letter-spacing: -.03em; }
</style>
<div class="floor"></div>
<svg viewBox="0 0 1920 1080"><defs>
  <clipPath id="part-arch"><path d="M910 940V480Q920 220 1300 60Q1680 220 1690 480V940Z" /></clipPath>
  <linearGradient id="part-beam"><stop stop-color="#fff" stop-opacity="0" />
    <stop offset=".5" stop-color="#fff" stop-opacity=".75" />
    <stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
  <filter id="part-glass">
    <feTurbulence type="fractalNoise" baseFrequency=".014 .034" numOctaves="3" seed="4" />
    <feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1.1 -.4" />
    <feComposite in2="SourceGraphic" operator="in" />
    <feBlend in2="SourceGraphic" mode="soft-light" /></filter></defs>
  <g clip-path="url(#part-arch)"><g id="part-panes" filter="url(#part-glass)"></g>
    <rect id="part-sweep" y="-100" width="420" height="1300" fill="url(#part-beam)" />
    <g id="part-lead" fill="none" stroke="#0d0b14" stroke-width="10"></g></g>
  <path d="M910 940V480Q920 220 1300 60Q1680 220 1690 480V940Z" fill="none"
    stroke="#2a2438" stroke-width="20" />
</svg>
<h1>Day<br />break</h1>
<script>
const [X, Y] = [1300, 690], glass = ["#f2a32c", "#c4203a", "#6a35b8", "#1f4fd0", "#15895f"]
const on = (r, turn) => `${X + r * Math.cos(turn * Math.PI)} ${Y - r * Math.sin(turn * Math.PI)}`
// A pane is a path, a colour and its place in the order of lighting.
const panes = [[`M${on(110, 0)}A110 110 0 0 0 ${on(110, 1)}Z`, 0, 0]]
const rings = [110, 235, 370, 520, 700, 900], count = 12
rings.slice(1).forEach((far, ring) => {
  const near = rings[ring]
  for (let i = 0; i < count; i++) { const [a, b] = [i / count, (i + 1) / count]
    panes.push([`M${on(near, a)}L${on(far, a)}A${far} ${far} 0 0 0 ${on(far, b)}L${on(near, b)}
      A${near} ${near} 0 0 1 ${on(near, a)}Z`, (ring + i + 1) % 3, 1 + ring + i / count]) }
})
for (let i = 0; i < 18; i++) panes.push([`M${910 + (i % 6) * 130} ${Y + Math.floor(i / 6) * 84}h130v84h-130Z`,
  3 + ((i + Math.floor(i / 6)) % 2), 2 + i / 6])
const draw = (id, html) => (document.querySelector("#part-" + id).innerHTML = html)
const glow = glass.map((c, i) => `<radialGradient id="part-g${i}"><stop stop-color="#fff3d0"/><stop
  offset=".35" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".7"/></radialGradient>`)
draw("panes", glow.join("") + panes.map(([d, c]) =>
  `<path class="pane" d="${d}" fill="url(#part-g${c})"/>`).join(""))
draw("lead", panes.map(([d]) => `<path d="${d}"/>`).join(""))
tl.add("#part .pane", { opacity: [(_, i) => (panes[i][2] < 1.5 ? 0.75 : 0.08), 1], duration: 420,
  ease: "outQuad", delay: (_, i) => Math.max(0, panes[i][2] - 1.5) * 400 }, at)
tl.add("#part .floor", { opacity: [0.1, 0.75], duration: 2300, ease: "inOutSine" }, at)
tl.add("#part h1", { opacity: [0.2, 1], duration: 1500, ease: "inOutSine" }, at)
tl.add("#part-sweep", { translateX: [480, 1700], duration: 1700, ease: "inOutSine" }, at + 2100)
</script>
