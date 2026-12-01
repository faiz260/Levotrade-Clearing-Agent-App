import type { ReactNode } from 'react';
import type { Billing, DB, Invoice, Order, ServiceKey } from '../../store/types';
import { CA_COMPANY } from '../../store/orderRef';
import { INVOICE_LABEL } from '../../store/billingRef';
import { DocRow as Row, PrintablePdf } from '../../engine/print';
import { fmtDate } from '../../lib/format';
import { dmy } from '../settlement/calc';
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

/* ================= Master Invoice (FR-11-UC-05) ================= */
const ROWS_PER_PAGE = 16;
/** Unpaid invoices, available advance and net dues for one shipper. Read-only: it changes no record. */
export function masterInvoiceData(db: DB, kind: 'LC' | 'NLC', id: string, at = new Date()) {
  const bal = shipperBalance(db, kind, id);
  const s = kind === 'NLC' ? db.shippers.find((x) => x.id === id) : null;
  const lc = kind === 'LC' ? db.lcShippers.find((x) => x.id === id) : null;
  const rows = bal.orders.filter((o) => o.outstanding > 0).map((o) => {
    const order = db.orders.find((x) => x.id === o.orderId)!;
    const inv = db.billings.find((b) => b.orderId === o.orderId)?.invoices.filter((i) => i.status === 'current') || [];
    return { ...o, code: order.orderId, orderDate: order.orderDate, invoices: inv.map((i) => i.number).join(', '), containers: order.containers.map((c) => c.containerNo).join(', '), destination: `${order.destinationPort}, ${order.destinationCountry}`, first: inv.map((i) => i.issuedAt).sort()[0] || '' };
  }).sort((a, b) => (a.first || '').localeCompare(b.first || ''));
  const invoiceTotal = round2(rows.reduce((t, r) => t + r.outstanding, 0));
  const adj = round2(bal.expenses - bal.discounts);
  const totalUnpaid = bal.outstanding;
  const net = Math.max(round2(totalUnpaid - bal.advance), 0);
  const code = (s?.code || lc?.code || '').toUpperCase();
  const ref = `MI-${code}-${String(at.getDate()).padStart(2, '0')}${String(at.getMonth() + 1).padStart(2, '0')}${at.getFullYear()}`;
  return { name: s?.name || lc?.name || '', code, email: s?.email || lc?.email || '', rows, invoiceTotal, adj, totalUnpaid, advance: bal.advance, net, ref, at };
}

function MasterHead({ d }: { d: ReturnType<typeof masterInvoiceData> }) {
  return (
    <>
      <header className="ca-mi-head">
        {CA_COMPANY.logo ? <img src={CA_COMPANY.logo} alt="" className="ca-mi-head__logo" /> : null}
        <div className="ca-mi-head__co">
          <div className="ca-doc-head__name">{CA_COMPANY.name}</div>
          <div>{CA_COMPANY.address}</div>
          <div>Phone {CA_COMPANY.phone} · {CA_COMPANY.email} · N.T.N. {CA_COMPANY.ntn}</div>
        </div>
      </header>
      <h2 className="ca-doc-title">MASTER INVOICE</h2>
      <div className="ca-doc-cols">
        <table className="ca-doc-kv"><tbody>
          <tr><th colSpan={2} className="ca-doc-kv__cap">Shipper Details</th></tr>
          <Row label="Shipper Name" value={<b>{d.name}</b>} />
        </tbody></table>
        <table className="ca-doc-kv"><tbody>
          <tr><th colSpan={2} className="ca-doc-kv__cap">Statement Details</th></tr>
          <Row label="Reference" value={d.ref} />
          <Row label="Statement Date" value={dmy(d.at.toISOString())} />
          <Row label="Generation Date" value={`${dmy(d.at.toISOString())} ${String(d.at.getHours()).padStart(2, '0')}:${String(d.at.getMinutes()).padStart(2, '0')}`} />
        </tbody></table>
      </div>
    </>
  );
}
function MasterFoot() {
  return (
    <footer className="ca-mi-foot">
      <span>{CA_COMPANY.name} · {CA_COMPANY.address} · {CA_COMPANY.phone}</span>
      <span className="ca-mi-foot__brand">Powered by <b>LEVOTRADE</b></span>
    </footer>
  );
}

/** One PDF page per 16 invoices; the table header repeats on every page, totals on the last. */
export function masterInvoicePages(db: DB, kind: 'LC' | 'NLC', id: string, at = new Date()): ReactNode[] {
  const d = masterInvoiceData(db, kind, id, at);
  const chunks: (typeof d.rows)[] = [];
  for (let i = 0; i < d.rows.length; i += ROWS_PER_PAGE) chunks.push(d.rows.slice(i, i + ROWS_PER_PAGE));
  if (!chunks.length) chunks.push([]);
  const head = <thead><tr><th>S/N</th><th>Order Date</th><th>Order ID</th><th>Invoice Number</th><th>Container Number(s)</th><th>Destination</th><th className="is-num">Total Amount (PKR)</th></tr></thead>;
  return chunks.map((chunk, pi) => {
    const last = pi === chunks.length - 1;
    return (
      <div className="ca-mi" key={pi}>
        <MasterHead d={d} />
        {d.rows.length ? (
          <table className="ca-doc-grid ca-mi-grid">
            {head}
            <tbody>
              {chunk.map((r, i) => (
                <tr key={r.orderId}>
                  <td>{pi * ROWS_PER_PAGE + i + 1}</td><td>{dmy(r.orderDate)}</td><td>{r.code}</td><td>{r.invoices}</td><td>{r.containers}</td><td>{r.destination}</td><td className="is-num">{num(r.outstanding)}</td>
                </tr>
              ))}
            </tbody>
            {!last ? <tfoot><tr><td colSpan={6}>Continued on the next page</td><td className="is-num">{num(chunk.reduce((t, r) => t + r.outstanding, 0))}</td></tr></tfoot> : null}
          </table>
        ) : <p className="ca-mi-none">No unpaid invoices found for this shipper.</p>}
        {last ? (
          <>
            <table className="ca-doc-grid ca-mi-sum">
              <tbody>
                <tr><td>Unpaid Invoices</td><td className="is-num">{d.rows.length}</td></tr>
                {d.adj !== 0 ? <tr><td>Invoices Outstanding</td><td className="is-num">{num(d.invoiceTotal)}</td></tr> : null}
                {d.adj !== 0 ? <tr><td>{d.adj > 0 ? 'Add: Additional Expenses (net of discounts)' : 'Less: Discounts (net of additional expenses)'}</td><td className="is-num">{d.adj > 0 ? num(d.adj) : `(${num(-d.adj)})`}</td></tr> : null}
                <tr className="is-strong"><td>Total Unpaid Amount</td><td className="is-num">PKR {num(d.totalUnpaid)}</td></tr>
                <tr><td>Less: Available Advance</td><td className="is-num">({num(d.advance)})</td></tr>
              </tbody>
              <tfoot><tr className="is-total"><td>Net Outstanding Dues</td><td className="is-num">PKR {num(d.net)}</td></tr></tfoot>
            </table>
            <p className="ca-doc-words"><b>Amount in words:</b> {amountInWords(d.net)}</p>
            <div className="ca-doc-sign ca-doc-sign--right">
              <div>{CA_COMPANY.stamp ? <img src={CA_COMPANY.stamp} alt="" className="ca-mi-stamp" /> : <span className="ca-doc-stamp">Stamp</span>}<span className="ca-doc-sign__line" />Authorized Signature · For {CA_COMPANY.name}</div>
            </div>
            <p className="ca-doc-small">This is a system-generated statement of unpaid invoices from the shipper’s ledger. It doesn’t change any order, invoice, settlement or ledger balance.</p>
          </>
        ) : null}
        <MasterFoot />
      </div>
    );
  });
}
