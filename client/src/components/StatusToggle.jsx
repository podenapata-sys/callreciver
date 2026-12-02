const OPTIONS = [
  { value: 'Available', cls: 'available' },
  { value: 'Busy', cls: 'busy' },
  { value: 'Offline', cls: 'offline' },
];

export default function StatusToggle({ value, onChange, disabled }) {
  return (
    <div className="status-toggle" role="radiogroup" aria-label="Your status">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          className={`seg ${o.cls} ${value === o.value ? 'on' : ''}`}
          disabled={disabled}
          onClick={() => value !== o.value && onChange(o.value)}
        >
          <span className="dot" />
          {o.value}
        </button>
      ))}
    </div>
  );
}
