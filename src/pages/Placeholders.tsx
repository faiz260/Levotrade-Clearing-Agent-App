import { L } from '../ds';
import { Shell } from '../app/Shell';
import { ActivityPage, HOME } from '../engine/pages';
import { useDb } from '../store/db';

export function PlaceholderPage({ title, parent, icon, text }: { title: string; parent?: string; icon: string; text: string }) {
  return (
    <Shell>
      <L.PageHeader variant="list" breadcrumb={[HOME, ...(parent ? [{ label: parent }] : []), { label: title }]} title={title} />
      <section className="lt-card ca-placeholder">
        <L.EmptyState icon={icon} title="Not in this prototype build yet" description={text} />
      </section>
    </Shell>
  );
}

/** System Utility › Activity Log: every change in the workspace. */
export function ActivityLogPage() {
  const db = useDb();
  return <ActivityPage title="Activity Log" crumbs={[HOME, { label: 'System Utility' }, { label: 'Activity Log' }]} entries={db.activity} />;
}
