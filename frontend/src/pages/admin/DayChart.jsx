export function DayChart({ series }) {
  const width = 640
  const height = 180
  const max = Math.max(1, ...series.map((day) => day.count))
  const gap = width / Math.max(series.length, 1)
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full" role="img" aria-label="Générations par jour">
      {series.map((day, index) => {
        const bar = Math.max(2, (day.count / max) * (height - 36))
        const showLabel = index % 5 === 0 || index === series.length - 1
        return (
          <g key={day.date}>
            <rect
              x={index * gap + 2}
              y={height - 24 - bar}
              width={Math.max(2, gap - 4)}
              height={bar}
              rx="2"
              className="fill-accent"
            >
              <title>{`${day.date} : ${day.count}`}</title>
            </rect>
            {showLabel && (
              <text x={index * gap + 2} y={height - 6} fill="#6b7289" fontSize="10">
                {day.date.slice(8)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
