export function appearanceOf(source = {}) {
  const a = source || {}
  return {
    mode: a.mode === '平面' ? '平面' : '3D',
    color: ['light', 'dark', 'auto'].includes(a.color) ? a.color : 'auto',
    tint: typeof a.tint === 'string' && /^#[0-9a-f]{6}$/i.test(a.tint) ? a.tint : '#f6c785',
    glass: a.glass === true,
    airflow: a.airflow === true,
    spread: a.spread === true,
  }
}
