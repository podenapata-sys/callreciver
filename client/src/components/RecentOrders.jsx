import { formatTime, money } from '../api.js';

export default function RecentOrders({ orders }) {
  return (
    <div className="card">
      <div className="card-head">
        <h2>Recent orders</h2>
        <span className="pill">{orders.length}</span>
      </div>
      {orders.length === 0 ? (
        <div className="muted small">No orders yet.</div>
      ) : (
        <table className="orders">
          <thead>
            <tr>
              <th>#</th>
              <th>Time</th>
              <th>Customer</th>
              <th>Items</th>
              <th className="num">COD</th>
              <th>Agent</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{o.orderNo}</td>
                <td>{formatTime(o.createdAt)}</td>
                <td>
                  <div>{o.customerName || '—'}</div>
                  <div className="muted small">{o.callerPhone}</div>
                </td>
                <td className="small">{o.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}</td>
                <td className="num">{money(o.total)}</td>
                <td className="small">
                  {o.agentName || '—'}
                  {o.sheetsSync && o.sheetsSync !== 'skipped' && (
                    <div className={`muted small sync ${o.sheetsSync.startsWith('failed') ? 'bad' : ''}`} title={o.sheetsSync}>
                      Sheets: {o.sheetsSync.startsWith('failed') ? 'failed' : o.sheetsSync}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
