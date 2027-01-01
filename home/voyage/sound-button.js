// The button for the music. It says what a press will do, and its speaker shows how things are now: crossed out, or sending waves.
const SPEAKER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="body" d="M3.5 9.4h3.6L12 5.2v13.6l-4.9-4.2H3.5z"/><path class="wave" d="M15.2 9.1a4.2 4.2 0 0 1 0 5.8"/><path class="wave" d="M17.9 6.5a7.9 7.9 0 0 1 0 11"/><path class="cross" d="m15.6 9.6 4.8 4.8m0-4.8-4.8 4.8"/></svg>`;

// gives back what to call when the music starts or stops
export function createSoundButton(button, pressed) {
  button.innerHTML = `${SPEAKER}<span class="words"><span class="play">Play music</span><span class="mute">Mute</span></span>`;
  button.addEventListener('click', pressed);
  return (on) => button.classList.toggle('on', on);
}
