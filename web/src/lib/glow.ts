/** The page takes on the colour of the effect that is playing. */
export const light = (glow?: number[] | null) =>
  document.documentElement.style.setProperty('--glow', glow ? `rgb(${glow.map(v => Math.round(v * 255)).join(' ')})` : 'transparent');
