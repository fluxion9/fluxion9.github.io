import { Link } from 'react-router';
import { Empty } from '../components/ui';

export default function NotFound() {
  return <Empty icon="compass" title="This page doesn’t exist" action={<Link className="btn btn-primary" to="/">Back to the dashboard</Link>}>The link may be old, or mistyped.</Empty>;
}
