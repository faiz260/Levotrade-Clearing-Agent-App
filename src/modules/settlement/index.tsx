import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SETTLE } from '../../app/nav';
import { L, toast } from '../../ds';
import { Shell } from '../../app/Shell';
import { getDb, useDb } from '../../store/db';
import { ActivityPage, ExportButton, HOME, ListPage, ModalForm } from '../../engine/pages';
import { NewTag } from '../../engine/newTag';
import { PrintablePdf } from '../../engine/print';
import { fmtDateTime, todayISO } from '../../lib/format';
import { NotFound } from '../common';
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
import { parseRef, shipperRef, shipperView } from '../orders/logic';
import { kindTag } from '../orders/lists';
import { BILLINGS, LEDGER } from '../billing/actions';
import { money, payStatus, round2, shipperBalance } from '../billing/calc';
import { masterInvoicePages } from '../billing/invoices';
import { CARRIER_LEDGER, DEFAULT_INTERVAL, ADDITIONAL, SETTLEMENTS, dmy, duesFor, nextReminder, payType, reminderSetting, shipperEmail, shipperTxns } from './calc';
import { runDueReminders, saveReminderSetting, sendReminderNow } from './actions';
import { SettlementForm, SettlementsList } from './settlements';
import { AdditionalEntryList } from './additionalEntry';
import { CarrierLedgerList, CarrierLedgerPage } from './carrierLedger';
import { TxnTable } from './ui';

const TITLE = 'Shipper’s Ledger';
const whole = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;

/** Runs due automatic reminders once when a ledger page opens (the prototype has no server). */
function useAutoReminders() {
  useEffect(() => { runDueReminders(); }, []);
}

/* ================= Shipper's Ledger listing ================= */
export function LedgerList() {
  useAutoReminders();
  const db = useDb();
  const nav = useNavigate();
  const [master, setMaster] = useState<string | null>(null);
  const [remind, setRemind] = useState<string | null>(null);
  const [sendTo, setSendTo] = useState<string | null>(null);
  const shippers = [
    ...db.shippers.map((s) => ({ kind: 'NLC' as const, id: s.id })),
    ...db.lcShippers.map((s) => ({ kind: 'LC' as const, id: s.id })),
  ];
  const rows = shippers.map(({ kind, id }) => {
    const v = shipperView(db, kind, id)!;
    const b = shipperBalance(db, kind, id);
    const ref = shipperRef(kind, id);
    const rs = reminderSetting(db, ref);
    return { id: ref, name: v.name, code: v.code, kind, outstanding: b.outstanding, advance: b.advance, net: b.net, unpaid: b.unpaid, billed: b.billed, due: b.outstanding > 0 ? 'yes' : 'no', lastSettled: b.lastSettled || '', lastPayment: b.lastPayment || '', active: b.billed > 0 || b.received > 0, reminders: rs.enabled ? `Every ${rs.interval} day${rs.interval === 1 ? '' : 's'}` : '' };
  }).sort((a, b) => b.outstanding - a.outstanding || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  type Row = (typeof rows)[number];
  const month = todayISO().slice(0, 7);
  const billedMonth = db.ledger.filter((e) => (e.kind === 'invoice' || e.kind === 'adjustment') && e.date.slice(0, 7) === month).reduce((s, e) => s + e.debit - e.credit, 0);
  const receivedMonth = db.payments.filter((p) => p.date.slice(0, 7) === month).reduce((s, p) => s + p.amount, 0);
  const mref = master ? parseRef(master) : null;
  return (
    <>
      <ListPage
        title={TITLE}
        status={<NewTag features={['masterInvoice', 'reminder']} />}
        loadingKey="shipper-ledger"
        activityHref={`${LEDGER}/activity`}
        stats={[
          { id: 'rec', icon: 'stat-money', label: 'Total receivables', value: whole(rows.reduce((s, r) => s + r.outstanding, 0)) },
          { id: 'adv', icon: 'account_balance', label: 'Total advances', value: whole(rows.reduce((s, r) => s + r.advance, 0)) },
          { id: 'bm', icon: 'receipt_long', label: 'Billed this month', value: whole(round2(billedMonth)) },
          { id: 'rm', icon: 'check_circle', label: 'Received this month', value: whole(receivedMonth) },
        ]}
        actions={[
          <L.Button key="ae" icon="add_circle" label="Additional Entry" onClick={() => nav(ADDITIONAL)} />,
          <ExportButton key="ex" fileName="shipper-ledger" headers={['Shipper name', 'Shipper type', 'Outstanding (PKR)', 'Advance (PKR)', 'Unpaid orders', 'Last settled', 'Last payment on']}
            rows={() => rows.map((r) => [r.name, r.kind, r.outstanding, r.advance, r.unpaid, dmy(r.lastSettled), dmy(r.lastPayment)])} />,
        ]}
        table={{
          rows,
          searchPlaceholder: 'Search shipper',
          filters: [
            { id: 'kind', label: 'Shipper Type', options: [{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }] },
            { id: 'due', label: 'Balance', options: [{ value: 'yes', label: 'With outstanding' }, { value: 'no', label: 'Nothing outstanding' }] },
          ],
          columns: [
            { id: 'name', label: 'Shipper Name', type: 'link', priority: 'high', sticky: 'start', minWidth: 240, locked: true, href: (r: Row) => `${LEDGER}/${r.id}` },
            { id: 'kind', label: 'Shipper Type', priority: 'high', render: (r: Row) => kindTag(r.kind) },
            { id: 'outstanding', label: 'Outstanding', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell">{whole(r.outstanding)}</span> },
            { id: 'advance', label: 'Advance', align: 'right', priority: 'medium', render: (r: Row) => (r.advance ? <span className="type-table-cell">{whole(r.advance)}</span> : <span className="ca-muted">—</span>) },
            { id: 'unpaid', label: 'Unpaid Orders', type: 'number', align: 'right', priority: 'medium' },
            { id: 'lastPayment', label: 'Last Payment On', priority: 'medium', render: (r: Row) => (r.lastPayment ? <span className="type-table-cell">{dmy(r.lastPayment)}</span> : <span className="ca-muted">—</span>) },
            { id: 'reminders', label: 'Reminders', priority: 'low', render: (r: Row) => (r.reminders ? <span className="type-table-cell">{r.reminders}</span> : <span className="ca-muted">Off</span>) },
            {
              id: 'act', label: '', sticky: 'end', width: 64, locked: true,
              render: (r: Row) => (
                <L.RowActionsButton
                  actions={[
                    { id: 'view', label: 'View Ledger', icon: 'visibility' },
                    { id: 'pay', label: 'Add Settlement', icon: 'payments' },
                    { id: 'master', label: 'Master Invoice Format', icon: 'picture_as_pdf' },
                    { id: 'send', label: 'Send Payment Reminder', icon: 'send' },
                    { id: 'remind', label: 'Reminder Settings', icon: 'notifications' },
                  ]}
                  onAction={(a: string) => (a === 'view' ? nav(`${LEDGER}/${r.id}`) : a === 'pay' ? nav(`${SETTLEMENTS}/new?category=shipper&shipper=${r.id}`) : a === 'master' ? setMaster(r.id) : a === 'send' ? askReminder(r.id, setSendTo) : setRemind(r.id))}
                />
              ),
            },
          ],
        }}
        empty={{ icon: 'account_balance', title: 'No shippers yet', description: 'Add a shipper to start billing and recording settlements.' }}
      />
      {mref ? <MasterInvoice kind={mref.kind} id={mref.id} onClose={() => setMaster(null)} /> : null}
      <ReminderSettings shipper={remind} onClose={() => setRemind(null)} />
      <SendReminderDialog shipper={sendTo} onClose={() => setSendTo(null)} />
    </>
  );
}

/** Master Invoice Format: generates the PDF directly from the latest ledger figures. */
export function MasterInvoice({ kind, id, onClose }: { kind: 'LC' | 'NLC'; id: string; onClose: () => void }) {
  const db = getDb();
  const v = shipperView(db, kind, id)!;
  const [pages] = useState(() => masterInvoicePages(db, kind, id));
  const d = duesFor(db, shipperRef(kind, id));
  return (
    <PrintablePdf
      fileName="Master_Invoice.pdf"
      title={`Master Invoice · ${v.name}`}
      generating={{ title: 'Generating master invoice…', text: `${v.name} · ${d.orders} unpaid order${d.orders === 1 ? '' : 's'}` }}
      pages={pages}
      onClose={onClose}
    />
  );
}

/* ================= Shipper's ledger page (FR-11-UC-04) ================= */
export function ShipperLedger() {
  useAutoReminders();
  const { ref } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [master, setMaster] = useState(sp.get('master') === '1');
  const [remind, setRemind] = useState(sp.get('remind') === '1');
  const parsed = parseRef(ref || '');
  const s = parsed ? shipperView(db, parsed.kind, parsed.id) : null;
  if (!parsed || !s) return <NotFound module={TITLE} href={LEDGER} />;
  const b = shipperBalance(db, parsed.kind, parsed.id);
  const tab = sp.get('tab') || 'ledger';
  const txns = shipperTxns(db, parsed.kind, parsed.id);
  const addHref = `${SETTLEMENTS}/new?category=shipper&shipper=${ref}`;

  const orderRows = b.orders.map((x) => {
    const o = db.orders.find((r) => r.id === x.orderId)!;
    const inv = db.billings.find((r) => r.orderId === x.orderId)?.invoices.filter((i) => i.status === 'current') || [];
    return { id: x.orderId, orderId: o.orderId, invoices: inv.map((i) => i.number), date: inv.map((i) => i.issuedAt).sort()[0] || '', billed: x.billed, received: x.received, outstanding: x.outstanding, pay: payStatus(x) };
  }).sort((a, c) => c.date.localeCompare(a.date));
  type OR = (typeof orderRows)[number];

  const payRows = b.payments.map((p) => ({
    id: p.id, receiptNo: p.receiptNo, date: p.date, amount: p.amount, method: payType(p.method), bank: p.bank, reference: p.reference, attachment: p.attachment,
    applied: p.allocations.map((a) => `${db.orders.find((o) => o.id === a.orderId)?.orderId} · ${money(a.amount)}`),
    advance: round2(p.amount - p.allocations.reduce((t, a) => t + a.amount, 0)),
  })).sort((a, c) => c.date.localeCompare(a.date));
  type PR = (typeof payRows)[number];

  const logs = (db.reminders || []).filter((r) => r.shipper === ref);
  type RL = (typeof logs)[number];
  const rs = reminderSetting(db, ref!);
  const next = nextReminder(db, ref!);
  const position = b.net > 0 ? 'Receivable' : b.net < 0 ? 'Advance' : 'Settled';

  const tabs = [
    {
      id: 'ledger', label: 'Ledger', count: txns.length,
      content: <TxnTable txns={txns} showKind balanceLabel={(n) => (n < 0 ? `${num(-n)} Adv.` : num(n))}
        empty={<L.EmptyState icon="account_balance" title="No transactions yet" description="Order charges, settlements, additional expenses and discounts are posted here." />} />,
    },
    {
      id: 'orders', label: 'Orders', count: orderRows.length,
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={orderRows} searchPlaceholder="Search order ID or invoice no."
          tabs={[
            { id: 'all', label: 'All', count: orderRows.length },
            { id: 'due', label: 'Outstanding', count: orderRows.filter((r) => r.outstanding > 0).length, filter: (r: OR) => r.outstanding > 0 },
            { id: 'paid', label: 'Paid', count: orderRows.filter((r) => r.outstanding <= 0).length, filter: (r: OR) => r.outstanding <= 0 },
          ]}
          columns={[
            { id: 'orderId', label: 'Order ID', type: 'link', priority: 'high', width: 200, href: (r: OR) => `${BILLINGS}/${r.id}?tab=invoices` },
            { id: 'invoices', label: 'Invoice No(s)', priority: 'high', width: 200, render: (r: OR) => <L.TagList items={r.invoices.map((x) => ({ label: x }))} max={2} /> },
            { id: 'date', label: 'Invoiced', priority: 'medium', render: (r: OR) => <span className="type-table-cell">{dmy(r.date)}</span> },
            { id: 'billed', label: 'Billed', align: 'right', priority: 'high', render: (r: OR) => <span className="type-table-cell">{money(r.billed)}</span> },
            { id: 'received', label: 'Received', align: 'right', priority: 'medium', render: (r: OR) => <span className="type-table-cell">{money(r.received)}</span> },
            { id: 'outstanding', label: 'Outstanding', align: 'right', priority: 'high', render: (r: OR) => <span className="type-table-cell">{money(r.outstanding)}</span> },
            { id: 'pay', label: 'Payment', priority: 'high', width: 130, render: (r: OR) => <L.StatusBadge {...r.pay} /> },
          ]}
          empty={<L.EmptyState icon="receipt_long" title="No billed orders yet" description="Orders appear here once their billing is submitted." />}
        />
      ),
    },
    {
      id: 'payments', label: 'Settlements', count: payRows.length,
      actions: [{ icon: 'add', label: 'Add Settlement', onClick: () => nav(addHref) }],
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={payRows} searchPlaceholder="Search settlement ID or reference"
          columns={[
            { id: 'receiptNo', label: 'Settlement ID', priority: 'high', width: 150, render: (r: PR) => <a className="ca-link" href={`${SETTLEMENTS}/${r.id}/edit`}>{r.receiptNo}</a> },
            { id: 'date', label: 'Received On', priority: 'high', render: (r: PR) => <span className="type-table-cell">{dmy(r.date)}</span> },
            { id: 'amount', label: 'Amount', align: 'right', priority: 'high', render: (r: PR) => <span className="type-table-cell">{money(r.amount)}</span> },
            { id: 'method', label: 'Payment Type', priority: 'medium', render: (r: PR) => <span className="ca-inline">{r.bank ? <L.BankName bank={r.bank} /> : null}<span className="type-table-cell">{r.method}</span></span> },
            { id: 'reference', label: 'Cheque / Reference', priority: 'low' },
            { id: 'applied', label: 'Applied to', priority: 'medium', minWidth: 240, render: (r: PR) => (r.applied.length || r.advance > 0 ? <L.TagList items={[...r.applied.map((x) => ({ label: x })), ...(r.advance > 0 ? [{ label: `Advance · ${money(r.advance)}`, color: 'orange' }] : [])]} max={2} /> : <span className="ca-muted">—</span>) },
            { id: 'attachment', label: 'Receipts', priority: 'low', width: 100, render: (r: PR) => (r.attachment ? <span className="ca-inline ca-attach" title={r.attachment.name}><L.Icon name="attach_file" /> 1 file</span> : <span className="ca-muted">—</span>) },
          ]}
          empty={<L.EmptyState icon="payments" title="No settlements yet" description="Record a settlement when the shipper pays." action={{ label: 'Add Settlement', icon: 'add', variant: 'primary', onClick: () => nav(addHref) }} />}
        />
      ),
    },
    {
      id: 'reminders', label: 'Reminders', count: logs.length,
      actions: [{ icon: 'notifications', label: 'Reminder Settings', onClick: () => setRemind(true) }],
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={logs} searchPlaceholder="Search recipient"
          columns={[
            { id: 'at', label: 'Date / Time', priority: 'high', width: 170, render: (r: RL) => <span className="type-table-cell">{dmy(r.at)} {fmtDateTime(r.at).slice(-5)}</span> },
            { id: 'type', label: 'Reminder Type', priority: 'high', render: (r: RL) => <span className="type-table-cell">{r.type === 'automatic' ? 'Automatic' : 'Manual'}</span> },
            { id: 'sender', label: 'Sent By', priority: 'medium' },
            { id: 'to', label: 'Recipient', priority: 'medium', minWidth: 200 },
            { id: 'amount', label: 'Outstanding Sent', align: 'right', priority: 'medium', render: (r: RL) => <span className="type-table-cell">{money(r.amount)} · {r.orders} order{r.orders === 1 ? '' : 's'}</span> },
            { id: 'result', label: 'Result', priority: 'high', width: 120, render: (r: RL) => <L.StatusBadge status={r.result === 'sent' ? 'active' : 'pending'} tone={r.result === 'sent' ? 'success' : 'danger'} label={r.result === 'sent' ? 'Sent' : 'Failed'} /> },
          ]}
          empty={<L.EmptyState icon="notifications" title="No reminders sent yet" description="Turn on automatic reminders or send one now from Reminder Settings." action={{ label: 'Reminder Settings', icon: 'notifications', variant: 'primary', onClick: () => setRemind(true) }} />}
        />
      ),
    },
  ];
  return (
    <Shell width="detail">
      <L.PageHeader
        variant="detail"
        breadcrumb={[HOME, { label: TITLE, href: LEDGER }, { label: s.name }]}
        title={s.name}
        status={<span className="ca-title-tags">{kindTag(s.kind)}<NewTag features={['masterInvoice', 'reminder']} /></span>}
        onBack={() => nav(LEDGER)}
        backLabel={`Back to ${TITLE}`}
        actions={[
          <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${LEDGER}/${ref}/activity`)} />,
          <L.Button key="ae" icon="add_circle" label="Additional Entry" onClick={() => nav(ADDITIONAL)} />,
          <L.Button key="rm" icon="notifications" label="Reminder Settings" onClick={() => setRemind(true)} />,
          <L.Button key="mi" icon="picture_as_pdf" label="Master Invoice" onClick={() => setMaster(true)} />,
          <L.Button key="pay" variant="primary" icon="add" label="Add Settlement" onClick={() => nav(addHref)} />,
        ]}
      />
      <L.DetailsCard title="Ledger Summary" icon="account_balance" columns={4} items={[
        { label: 'Total Order Amount (PKR)', value: money(b.billed) },
        { label: 'Total Settlement Amount (PKR)', value: money(b.received) },
        { label: 'Outstanding Amount (PKR)', value: <span className="ca-strong">{money(b.outstanding)}</span> },
        { label: 'Advance Amount (PKR)', value: money(b.advance) },
        { label: 'Additional Expenses', value: b.expenses ? money(b.expenses) : undefined },
        { label: 'Discounts', value: b.discounts ? money(b.discounts) : undefined },
        { label: 'Position', value: position === 'Receivable' ? `Receivable · ${money(b.net)}` : position === 'Advance' ? `Advance · ${money(-b.net)}` : 'Settled' },
        { label: 'Next Automatic Reminder', value: rs.enabled ? (next ? `${dmy(next)} ${fmtDateTime(next).slice(-5)}` : 'Nothing due') : 'Disabled' },
      ]} />
      <L.DetailTabs tabs={tabs} value={tab} onChange={(id: string) => setSp((x) => { x.set('tab', id); return x; }, { replace: true })} />
      {master ? <MasterInvoice kind={parsed.kind} id={parsed.id} onClose={() => setMaster(false)} /> : null}
      <ReminderSettings shipper={remind ? ref! : null} onClose={() => setRemind(false)} />
    </Shell>
  );
}

/* ================= Send Payment Reminder (Levotrade Nu US02) ================= */
/** Why a reminder can't go out right now, or null. */
export function reminderBlock(ref: string): string | null {
  const db = getDb();
  const email = shipperEmail(db, ref);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'The shipper has no valid email address. Add one to the shipper profile first.';
  const d = duesFor(db, ref);
  if (!d.orders) return 'This shipper has no unpaid invoices, so there is nothing to remind.';
  if (d.net <= 0) return 'Net outstanding dues are zero or less after the available advance, so no reminder is needed.';
  return null;
}
export function askReminder(ref: string, open: (r: string) => void) {
  const why = reminderBlock(ref);
  if (why) { toast.danger('Payment reminder not sent', why); return; }
  open(ref);
}
/** Confirmation, then the reminder goes to the saved email with a freshly generated Master_Invoice.pdf. */
export function SendReminderDialog({ shipper, onClose }: { shipper: string | null; onClose: () => void }) {
  const db = useDb();
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  if (!shipper) return null;
  const p = parseRef(shipper)!;
  const name = shipperView(db, p.kind, p.id)?.name || '';
  const email = shipperEmail(db, shipper);
  const send = () => {
    if (busy.current) return; // one submission per confirmation, however often it's clicked
    const why = reminderBlock(shipper);
    if (why) { toast.danger('Payment reminder not sent', why); onClose(); return; }
    busy.current = true;
    setSending(true);
    setTimeout(() => {
      const r = sendReminderNow(shipper);
      busy.current = false;
      setSending(false); onClose();
      if (r.result === 'sent') toast.success('Payment reminder sent', `${r.to} · Net dues ${money(r.amount)} · ${r.orders} unpaid invoice${r.orders === 1 ? '' : 's'} · Master_Invoice.pdf attached`);
      else toast.danger('Payment reminder not sent', 'The email couldn’t be sent. Nothing was changed; try again.');
    }, 800);
  };
  return (
    <L.Modal open size="sm" icon="send" title="Send Payment Reminder" onClose={() => !sending && onClose()}
      footer={[<L.Button key="c" variant="ghost" label="Cancel" disabled={sending} onClick={onClose} />, <L.Button key="s" variant="primary" icon="send" label="Send Reminder" loading={sending} onClick={send} />]}>
      <p className="ca-confirm-text">Are you sure you want to send a payment reminder to <b>{name}</b> at <b>{email}</b>? The latest Master Invoice will be attached.</p>
    </L.Modal>
  );
}

/* ================= Reminder Settings (FR-11-UC-07) ================= */
function ReminderSettings({ shipper, onClose }: { shipper: string | null; onClose: () => void }) {
  const db = useDb();
  const open = !!shipper;
  const cur = shipper ? reminderSetting(db, shipper) : { enabled: false, interval: DEFAULT_INTERVAL };
  const [v, setV] = useState({ enabled: cur.enabled, interval: cur.interval as number | null });
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (shipper) { const c = reminderSetting(getDb(), shipper); setV({ enabled: c.enabled, interval: c.interval }); setTried(false); } }, [shipper]);
  if (!shipper) return null;
  const p = parseRef(shipper)!;
  const name = shipperView(db, p.kind, p.id)?.name || '';
  const email = shipperEmail(db, shipper);
  const d = duesFor(db, shipper);
  const intErr = !(v.interval && v.interval >= 1 && Number.isInteger(v.interval)) ? 'Enter a whole number of days, 1 or more' : '';
  const next = !intErr ? nextReminder(db, shipper, { ...cur, enabled: v.enabled, interval: v.interval! }) : null;
  const nextText = !v.enabled ? 'Disabled' : d.net <= 0 ? 'Nothing outstanding · no reminder due' : next ? `${dmy(next)} ${fmtDateTime(next).slice(-5)}` : '—';
  const save = () => {
    setTried(true);
    if (intErr) { document.getElementById('f-interval')?.querySelector<HTMLElement>('input')?.focus(); return; }
    setSaving(true);
    setTimeout(() => { saveReminderSetting(shipper, v.enabled, v.interval!); setSaving(false); onClose(); toast.success('Reminder settings saved', v.enabled ? `${name} · every ${v.interval} day${v.interval === 1 ? '' : 's'}` : `${name} · automatic reminders off`); }, 400);
  };
  return (
    <>
      <ModalForm open={open} size="md" title="Reminder Settings" description={`${name} · ${email || 'no email on file'}`}
        dirty={v.enabled !== cur.enabled || v.interval !== cur.interval} saving={saving} onClose={onClose} onSave={save}>
        <div className="ca-modal-grid">
          <div className="ca-field--span2 ca-switch-row">
            <L.Toggle checked={v.enabled} label="Enable Automatic Reminders" onChange={(x: boolean) => setV({ ...v, enabled: x })} />
            <span><b>Enable Automatic Reminders</b><br /><span className="ca-muted">Sends the latest Master Invoice by email while dues are outstanding.</span></span>
          </div>
          <div className="ca-field" id="f-interval"><L.Field label="Reminder Interval (Days)" required error={tried ? intErr : ''} hint="Default: 3 days"><L.NumberInput value={v.interval} onChange={(x: number | null) => setV({ ...v, interval: x })} /></L.Field></div>
          <div className="ca-field"><L.Field label="Next Automatic Reminder" prefilled><L.TextInput className="ca-locked" icon="lock" value={nextText} readOnly disabled /></L.Field></div>
          <div className="ca-field--span2 ca-remind-now">
            <div><b>Send Reminder Now</b><br /><span className="ca-muted">{d.net > 0 ? `${money(d.net)} outstanding across ${d.orders} order${d.orders === 1 ? '' : 's'}. Doesn’t change the automatic schedule.` : 'Nothing is outstanding, so there’s nothing to remind.'}</span></div>
            <L.Button icon="send" label="Send Reminder Now" onClick={() => askReminder(shipper, () => setConfirm(true))} />
          </div>
        </div>
      </ModalForm>
      <SendReminderDialog shipper={confirm ? shipper : null} onClose={() => setConfirm(false)} />
    </>
  );
}

/* ================= Activity ================= */
export function LedgerActivity() {
  const { ref } = useParams();
  const db = useDb();
  const parsed = parseRef(ref || '');
  const s = parsed ? shipperView(db, parsed.kind, parsed.id) : null;
  if (!parsed || !s) return <NotFound module={TITLE} href={LEDGER} />;
  return <ActivityPage title="Activity" crumbs={[HOME, { label: TITLE, href: LEDGER }, { label: s.name, href: `${LEDGER}/${ref}` }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'settlement' && a.recordId === ref)} />;
}
export function LedgersActivity() {
  const db = useDb();
  const name = (r: string) => { const p = parseRef(r); return p ? shipperView(db, p.kind, p.id)?.name : ''; };
  return <ActivityPage title="Activity" crumbs={[HOME, { label: TITLE, href: LEDGER }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'settlement' && parseRef(a.recordId)).map((a) => ({ ...a, text: `${a.text} · ${name(a.recordId)}` }))} />;
}
function SettlementsActivity() {
  const db = useDb();
  return <ActivityPage title="Activity" crumbs={[HOME, { label: 'Settlements', href: SETTLEMENTS }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'settlement' && /^(recorded|paid|edited)/.test(a.text))} />;
}
function AdditionalActivity() {
  const db = useDb();
  return <ActivityPage title="Activity" crumbs={[HOME, { label: TITLE, href: LEDGER }, { label: 'Additional Entry', href: ADDITIONAL }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'settlement' && /^added (additional expense|discount)/.test(a.text))} />;
}

export const settlementRoutes = [
  { path: SETTLEMENTS, element: <SettlementsList /> },
  { path: `${SETTLEMENTS}/activity`, element: <SettlementsActivity /> },
  { path: `${SETTLEMENTS}/new`, element: <SettlementForm /> },
  { path: `${SETTLEMENTS}/:id/edit`, element: <SettlementForm /> },
  { path: ADDITIONAL, element: <AdditionalEntryList /> },
  { path: `${ADDITIONAL}/activity`, element: <AdditionalActivity /> },
  { path: `${SETTLE}/dray-off`, element: <Navigate to={ADDITIONAL} replace /> },
  { path: CARRIER_LEDGER, element: <CarrierLedgerList /> },
  { path: `${CARRIER_LEDGER}/:id`, element: <CarrierLedgerPage /> },
  { path: LEDGER, element: <LedgerList /> },
  { path: `${LEDGER}/activity`, element: <LedgersActivity /> },
  { path: `${LEDGER}/:ref`, element: <ShipperLedger /> },
  { path: `${LEDGER}/:ref/activity`, element: <LedgerActivity /> },
];
