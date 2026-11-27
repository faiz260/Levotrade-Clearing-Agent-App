import { useNavigate } from 'react-router-dom';
import { L } from '../ds';
import { Shell } from '../app/Shell';
import { HOME } from '../engine/pages';

export function NotFound({ module, href }: { module: string; href: string }) {
  const nav = useNavigate();
  return (
    <Shell width="detail">
      <L.PageHeader variant="detail" breadcrumb={[HOME, { label: module, href }, { label: 'Not found' }]} title="Record not found" />
      <section className="lt-card ca-placeholder">
        <L.EmptyState icon="search_off" title="This record doesn’t exist" description="It may have been reset with the demo data." action={{ label: 'Back to ' + module, icon: 'arrow_back', onClick: () => nav(href) }} />
      </section>
    </Shell>
  );
}
