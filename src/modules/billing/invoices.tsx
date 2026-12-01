import type { ReactNode } from 'react';
import type { Billing, DB, Invoice, Order, ServiceKey } from '../../store/types';
import { CA_COMPANY } from '../../store/orderRef';
import { INVOICE_LABEL } from '../../store/billingRef';
import { DocRow as Row, PrintablePdf } from '../../engine/print';
import { fmtDate } from '../../lib/format';
import { orderShipper } from '../orders/logic';
import { amountInWords, billTo, isMoney, money, round2, sectionTotals, shipperBalance } from './calc';

const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function shipperTax(db: DB, o: Order) {
  if (o.shipperKind === 'NLC') { const s = db.shippers.find((x) => x.id === o.shipperId); return { ntn: s?.ntn || '', strn: s?.strn || '' }; }
  return { ntn: db.lcShippers.find((x) => x.id === o.shipperId)?.ntn || '', strn: '' };
}

function Letterhead() {
  return (
    <header className="ca-doc-head">
      <div className="ca-doc-head__name">{CA_COMPANY.name}</div>
      <div>{CA_COMPANY.address}</div>
      <div>C.H.A.L No. {CA_COMPANY.chal} · S.T.R. No. {CA_COMPANY.str} · N.T.N. No. {CA_COMPANY.ntn}</div>
      <div>Phone {CA_COMPANY.phone} · {CA_COMPANY.email}</div>
    </header>
  );
}
const Replaced = ({ inv }: { inv: Invoice }) => (inv.status === 'replaced'
  ? <p className="ca-doc-void">REPLACED{inv.replacedBy ? ` BY ${inv.replacedBy}` : ''} · for reference only, not payable</p> : null);

function partyTable(db: DB, o: Order, doc: { number: ReactNode; date: string; label?: string }, extra?: ReactNode) {
  const s = orderShipper(db, o);
  const vessel = db.vessels.find((v) => v.id === o.vessel?.vesselId);
  const tax = shipperTax(db, o);
  return (
    <div className="ca-doc-cols">
      <table className="ca-doc-kv"><tbody>
        <tr><th colSpan={2} className="ca-doc-kv__cap">Bill to</th></tr>
        <Row label="Shipper" value={s?.name} />
        <Row label="Address" value={s?.address} />
        <Row label="N.T.N." value={tax.ntn} />
        {tax.strn ? <Row label="S.T.R.N." value={tax.strn} /> : null}
      </tbody></table>
      <table className="ca-doc-kv"><tbody>
        <tr><th colSpan={2} className="ca-doc-kv__cap">{doc.label || 'Invoice'}</th></tr>
        <Row label={`${doc.label || 'Invoice'} No.`} value={<b>{doc.number}</b>} />
        <Row label={`${doc.label || 'Invoice'} Date`} value={fmtDate(doc.date)} />
        <Row label="Order ID" value={o.orderId} />
        <Row label="GD / BL No." value={[o.gd?.gdNumber, o.gd?.blNumber].filter(Boolean).join(' · ')} />
        <Row label="Vessel / Voyage" value={vessel ? `${vessel.name} · ${o.vessel?.voyageNo}` : ''} />
        <Row label="Containers" value={o.containers.map((c) => c.containerNo).join(', ')} />
        {extra}
      </tbody></table>
    </div>
  );
}

const SERVICE_TITLE = { ca: 'Clearance Agent Services', ff: 'Freight Forwarding Services' } as const;

/** Charge lines of one service, with its service charges and subtotal. */
function serviceRows(snap: Invoice['snapshot'], k: ServiceKey) {
  const { lines, tax, exchangeRate } = snap;
  const rows = lines.filter((l) => l.service === k && isMoney(l) && billTo(l) > 0).map((l) => ({
    id: l.id, head: `${l.head}${l.additional ? ' (additional)' : ''}`, cur: l.currency, amount: billTo(l),
    pkr: l.currency === 'USD' ? billTo(l) * (exchangeRate || 0) : billTo(l),
  }));
  const service = tax[k].serviceAmount || 0;
  if (service > 0) rows.push({ id: `svc-${k}`, head: 'Service Charges', cur: 'PKR', amount: service, pkr: service });
  const plugin = k === 'ff' ? lines.find((l) => l.currency === 'DAYS' && billTo(l) > 0) : undefined;
  return { rows, plugin, totals: sectionTotals(lines, tax[k], k, exchangeRate) };
}

/** Sales invoice. Separate: one service in one table. Consolidated: Clearance Agent and Freight
 *  Forwarding charges side by side, each with its own subtotal, then the combined totals. */
export function salesInvoicePage(db: DB, o: Order, inv: Invoice): ReactNode {
  const snap = inv.snapshot;
  const services = (inv.kind === 'consolidated' ? ['ca', 'ff'] : [inv.kind]) as ServiceKey[];
  const parts = services.map((k) => ({ k, ...serviceRows(snap, k) }));
  const subtotal = round2(parts.reduce((s, p) => s + p.totals.subtotalPkr, 0));
  const salesTax = round2(parts.reduce((s, p) => s + p.totals.salesTax, 0));
  const usdUsed = parts.some((p) => p.rows.some((r) => r.cur === 'USD'));
  const consolidated = inv.kind === 'consolidated';
  const totalsFoot = (
    <>
      <tr><td colSpan={consolidated ? 1 : 3}>Subtotal</td><td className="is-num">{num(subtotal)}</td></tr>
      <tr><td colSpan={consolidated ? 1 : 3}>Sales tax{salesTax > 0 ? ' (see the Sales Tax Invoice)' : ' — not applicable'}</td><td className="is-num">{num(salesTax)}</td></tr>
      <tr className="is-total"><td colSpan={consolidated ? 1 : 3}>Total payable</td><td className="is-num">PKR {num(inv.amount)}</td></tr>
    </>
  );
  return (
    <>
      <Letterhead />
      <h2 className="ca-doc-title">SALES INVOICE</h2>
      <p className="ca-doc-subtitle">{INVOICE_LABEL[inv.kind]}</p>
      <Replaced inv={inv} />
      {partyTable(db, o, { number: inv.number, date: inv.issuedAt }, usdUsed ? <Row label="Exchange Rate" value={`USD 1 = PKR ${num(snap.exchangeRate || 0)} (${fmtDate(snap.rateDate)})`} /> : null)}
      {consolidated ? (
        <>
          <div className="ca-doc-side">
            {parts.map((p) => (
              <table key={p.k} className="ca-doc-grid ca-doc-grid--side">
                <thead>
                  <tr><th colSpan={3} className="ca-doc-grid__cap">{SERVICE_TITLE[p.k]}</th></tr>
                  <tr><th>#</th><th>Description</th><th className="is-num">PKR</th></tr>
                </thead>
                <tbody>
                  {p.rows.map((r, i) => (
                    <tr key={r.id}><td>{i + 1}</td><td>{r.head}{r.cur === 'USD' ? <span className="ca-doc-fx"> (USD {num(r.amount)})</span> : null}</td><td className="is-num">{num(r.pkr)}</td></tr>
                  ))}
                  {p.plugin ? <tr><td /><td>Plugin days: {billTo(p.plugin)}</td><td /></tr> : null}
                  {!p.rows.length ? <tr><td /><td className="ca-doc-muted">No charges</td><td /></tr> : null}
                </tbody>
                <tfoot><tr><td colSpan={2}>Subtotal</td><td className="is-num">{num(p.totals.subtotalPkr)}</td></tr></tfoot>
              </table>
            ))}
          </div>
          <table className="ca-doc-grid ca-doc-grid--sum">
            <tbody>
              {parts.map((p) => <tr key={p.k}><td>{SERVICE_TITLE[p.k]}</td><td className="is-num">{num(p.totals.subtotalPkr)}</td></tr>)}
            </tbody>
            <tfoot>{totalsFoot}</tfoot>
          </table>
        </>
      ) : (
        <table className="ca-doc-grid">
          <thead><tr><th>#</th><th>Description</th><th className="is-num">Amount</th><th className="is-num">Amount (PKR)</th></tr></thead>
          <tbody>
            {parts[0].rows.map((r, i) => (
              <tr key={r.id}><td>{i + 1}</td><td>{r.head}</td><td className="is-num">{r.cur} {num(r.amount)}</td><td className="is-num">{num(r.pkr)}</td></tr>
            ))}
            {parts[0].plugin ? <tr><td /><td>Plugin days: {billTo(parts[0].plugin)}</td><td /><td /></tr> : null}
          </tbody>
          <tfoot>{totalsFoot}</tfoot>
        </table>
      )}
      <p className="ca-doc-words"><b>Amount in words:</b> {amountInWords(inv.amount)}</p>
      <p className="ca-doc-small">Please quote the invoice number with your payment. Cheques payable to {CA_COMPANY.name}.</p>
      <div className="ca-doc-sign ca-doc-sign--right">
        <div><span className="ca-doc-stamp">Stamp</span><span className="ca-doc-sign__line" />For {CA_COMPANY.name}</div>
      </div>
    </>
  );
}

/** The order's tax figures as last submitted: the same whether the sales invoices are separate or consolidated. */
export function orderTax(b: Billing) {
  const current = b.invoices.filter((i) => i.status === 'current');
  const tax = current[0]?.snapshot.tax || b.tax;
  const rows = (['ca', 'ff'] as ServiceKey[]).filter((k) => (tax[k].salesTax || 0) > 0).map((k) => ({ k, service: tax[k].serviceAmount || 0, tax: tax[k].salesTax || 0 }));
  const issued = b.submittedAt || current.map((i) => i.issuedAt).sort()[0] || b.updatedAt;
  return { rows, current, issued, total: round2(rows.reduce((s, r) => s + r.tax, 0)) };
}
export const taxInvoiceNumber = (o: Order) => `STI-${o.orderId.replace(/^OD-/, '')}`;

/** Sales tax invoice: one per order, covering every taxed service. It doesn't change with the
 *  invoice arrangement; it lists the current sales invoice number(s) for reference. */
export function taxInvoicePage(db: DB, o: Order, b: Billing): ReactNode {
  const { rows, current, issued } = orderTax(b);
  const sTotal = rows.reduce((s, r) => s + r.service, 0);
  const tTotal = rows.reduce((s, r) => s + r.tax, 0);
  return (
    <>
      <Letterhead />
      <h2 className="ca-doc-title">SALES TAX INVOICE</h2>
      <p className="ca-doc-subtitle">Under the Sindh Sales Tax on Services Act, 2011</p>
      {partyTable(db, o, { number: taxInvoiceNumber(o), date: issued, label: 'Tax Invoice' }, <Row label="Sales Invoice No(s)." value={current.map((i) => i.number).join(', ')} />)}
      <table className="ca-doc-grid">
        <thead><tr><th>#</th><th>Description of service</th><th className="is-num">Value excl. tax</th><th className="is-num">Rate</th><th className="is-num">Sales tax</th><th className="is-num">Value incl. tax</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.k}>
              <td>{i + 1}</td>
              <td>{r.k === 'ca' ? 'Clearing agent services' : 'Freight forwarding services'}</td>
              <td className="is-num">{num(r.service)}</td>
              <td className="is-num">{r.service ? `${round2((r.tax / r.service) * 100)}%` : '—'}</td>
              <td className="is-num">{num(r.tax)}</td>
              <td className="is-num">{num(r.service + r.tax)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="is-total"><td colSpan={2}>Total</td><td className="is-num">{num(sTotal)}</td><td /><td className="is-num">{num(tTotal)}</td><td className="is-num">PKR {num(sTotal + tTotal)}</td></tr>
        </tfoot>
      </table>
      <p className="ca-doc-words"><b>Sales tax in words:</b> {amountInWords(tTotal)}</p>
      <div className="ca-doc-sign ca-doc-sign--right">
        <div><span className="ca-doc-stamp">Stamp</span><span className="ca-doc-sign__line" />For {CA_COMPANY.name}</div>
      </div>
    </>
  );
}

export function InvoicePdf({ db, order, invoice, billing, tax, onClose }: { db: DB; order: Order; invoice: Invoice; billing: Billing; tax?: boolean; onClose: () => void }) {
  const no = tax ? taxInvoiceNumber(order) : invoice.number;
  return (
    <PrintablePdf
      fileName={`${tax ? 'SALES_TAX_INVOICE' : 'SALES_INVOICE'}-${no}.pdf`}
      title={tax ? `Tax Invoice · ${no}` : `Sales Invoice · ${no}${invoice.status === 'replaced' ? ' (replaced)' : ''}`}
      generating={{ title: tax ? 'Generating tax invoice…' : 'Generating sales invoice…', text: `${no} · ${order.orderId}` }}
      pages={[tax ? taxInvoicePage(db, order, billing) : salesInvoicePage(db, order, invoice)]}
      onClose={onClose}
      delay={600}
    />
  );
}

/* ================= Master Invoice (from the shipper's ledger) ================= */
export function masterInvoicePage(db: DB, kind: 'LC' | 'NLC', id: string, at = new Date()): ReactNode {
  const bal = shipperBalance(db, kind, id);
  const s = kind === 'NLC' ? db.shippers.find((x) => x.id === id) : null;
  const lc = kind === 'LC' ? db.lcShippers.find((x) => x.id === id) : null;
  const name = s?.name || lc?.name || '';
  const address = s?.address || db.lcProfiles?.[id]?.address || lc?.city || '';
  const rows = bal.orders.filter((o) => o.outstanding > 0).map((o) => {
    const order = db.orders.find((x) => x.id === o.orderId)!;
    const inv = db.billings.find((b) => b.orderId === o.orderId)?.invoices.filter((i) => i.status === 'current') || [];
    return { ...o, code: order.orderId, invoices: inv.map((i) => i.number).join(', '), date: inv.map((i) => i.issuedAt).sort()[0] };
  }).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const total = round2(rows.reduce((t, r) => t + r.outstanding, 0));
  const ref = `MI-${(s?.code || lc?.code || '').toUpperCase()}-${String(at.getDate()).padStart(2, '0')}${String(at.getMonth() + 1).padStart(2, '0')}${at.getFullYear()}`;
  return (
    <>
      <Letterhead />
      <h2 className="ca-doc-title">MASTER INVOICE</h2>
      <p className="ca-doc-subtitle">Statement of amounts outstanding · from the shipper’s general ledger</p>
      <div className="ca-doc-cols">
        <table className="ca-doc-kv"><tbody>
          <tr><th colSpan={2} className="ca-doc-kv__cap">Bill to</th></tr>
          <Row label="Shipper" value={name} />
          <Row label="Address" value={address} />
          <Row label="Shipper Type" value={kind === 'LC' ? 'Levotrade Shipper (LC)' : 'My Shipper (NLC)'} />
        </tbody></table>
        <table className="ca-doc-kv"><tbody>
          <tr><th colSpan={2} className="ca-doc-kv__cap">Statement</th></tr>
          <Row label="Reference" value={<b>{ref}</b>} />
          <Row label="Statement Date" value={fmtDate(at.toISOString())} />
          <Row label="Orders Outstanding" value={String(rows.length)} />
          {bal.advance > 0 ? <Row label="Advance Held" value={money(bal.advance)} /> : null}
        </tbody></table>
      </div>
      <table className="ca-doc-grid">
        <thead><tr><th>#</th><th>Order ID</th><th>Invoice no(s).</th><th>Invoice date</th><th className="is-num">Billed</th><th className="is-num">Received</th><th className="is-num">Outstanding</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.orderId}>
              <td>{i + 1}</td><td>{r.code}</td><td>{r.invoices}</td><td>{fmtDate(r.date)}</td>
              <td className="is-num">{num(r.billed)}</td><td className="is-num">{num(r.received)}</td><td className="is-num">{num(r.outstanding)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="is-total"><td colSpan={6}>Total outstanding</td><td className="is-num">PKR {num(total)}</td></tr></tfoot>
      </table>
      <p className="ca-doc-words"><b>Amount in words:</b> {amountInWords(total)}</p>
      <p className="ca-doc-small">Settled orders and replaced invoices are not listed. This statement does not change the ledger.{bal.advance > 0 ? ` An advance of ${money(bal.advance)} is held and can be applied on request.` : ''}</p>
      <div className="ca-doc-sign ca-doc-sign--right">
        <div><span className="ca-doc-stamp">Stamp</span><span className="ca-doc-sign__line" />For {CA_COMPANY.name}</div>
      </div>
    </>
  );
}
