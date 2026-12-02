export default function AgentsList({ agents, meId }) {
  return (
    <div className="card">
      <div className="card-head">
        <h2>Team</h2>
        <span className="pill">{agents.filter((a) => a.online && a.status === 'Available' && !a.currentCallId).length} available</span>
      </div>
      <ul className="agents">
        {agents.map((a) => {
          const state = !a.online ? 'offline' : a.currentCallId ? 'oncall' : a.status.toLowerCase();
          const label = !a.online ? 'Offline' : a.currentCallId ? 'On a call' : a.status;
          return (
            <li key={a.id}>
              <span className={`dot ${state}`} />
              <span>{a.name}{a.id === meId ? ' (you)' : ''}</span>
              <span className="muted small">{label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
