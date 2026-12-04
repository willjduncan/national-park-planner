import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="page page--narrow">
      <h1>Off trail</h1>
      <p>There's nothing at this address.</p>
      <p>
        <Link to="/">Back to all parks</Link>
      </p>
    </div>
  );
}
