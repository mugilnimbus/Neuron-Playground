import { useId } from 'react'

const palettes = [
  ['violet', 'Violet', '#a78bfa'],
  ['graphite', 'Graphite', '#60a5fa'],
  ['slate', 'Slate', '#22d3ee'],
  ['stone', 'Stone', '#34d399'],
  ['amber', 'Amber', '#fbbf24'],
  ['lime', 'Lime', '#a3e635'],
  ['yellow', 'Yellow', '#ffff00'],
]

export function readAppearance(): { theme: string; palette: string } | undefined {
  try {
    const value = JSON.parse(localStorage.getItem('neuron-playground-appearance') ?? 'null')
    if (value && ['dark', 'light'].includes(value.theme) && palettes.some(([key]) => key === value.palette))
      return { theme: value.theme, palette: value.palette }
  } catch { /* Browser storage can be unavailable. */ }
}

export function ThemeSettings({
  theme,
  palette,
  change,
}: {
  theme: string
  palette: string
  change: (key: 'theme' | 'palette', value: string) => void
}) {
  const id = useId()
  return (
    <>
      <button
        className="theme-settings-trigger"
        popoverTarget={id}
        aria-haspopup="dialog"
      >
        Theme settings
      </button>
      <div
        id={id}
        popover="auto"
        className="theme-settings-popup"
        role="dialog"
        aria-labelledby={id + '-heading'}
      >
        <div className="theme-settings-heading">
          <h2 id={id + '-heading'}>Theme settings</h2>
          <button
            popoverTarget={id}
            popoverTargetAction="hide"
            aria-label="Close theme settings"
          >
            ×
          </button>
        </div>
        <fieldset>
          <legend>Appearance</legend>
          <div className="theme-choices">
            {[['dark', 'Dark'], ['light', 'White']].map(([value, label]) => (
              <label className="theme-choice" key={value}>
                <input
                  type="radio"
                  name={id + '-appearance'}
                  value={value}
                  checked={theme === value}
                  onChange={() => change('theme', value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Palette</legend>
          <div className="theme-choices">
            {palettes.map(([value, label, color]) => (
              <label className="theme-choice" key={value}>
                <input
                  type="radio"
                  name={id + '-palette'}
                  value={value}
                  checked={palette === value}
                  onChange={() => change('palette', value)}
                />
                <span className="palette-swatch" style={{ background: color }} aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </>
  )
}
