import type { ReactNode } from 'react';
import type { DB, Invoice, Order } from '../../store/types';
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

function partyTable(db: DB, o: Order, inv: Invoice, extra?: ReactNode) {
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
        <tr><th colSpan={2} className="ca-doc-kv__cap">Invoice</th></tr>
        <Row label="Invoice No." value={<b>{inv.number}</b>} />
        <Row label="Invoice Date" value={fmtDate(inv.issuedAt)} />
        <Row label="Order ID" value={o.orderId} />
        <Row label="GD / BL No." value={[o.gd?.gdNumber, o.gd?.blNumber].filter(Boolean).join(' · ')} />
        <Row label="Vessel / Voyage" value={vessel ? `${vessel.name} · ${o.vessel?.voyageNo}` : ''} />
        <Row label="Containers" value={o.containers.map((c) => c.containerNo).join(', ')} />
        {extra}
      </tbody></table>
    </div>
  );
}

/** Sales invoice: one page, charge lines of the invoice's service(s), tax, total and total in words. */
export function salesInvoicePage(db: DB, o: Order, inv: Invoice): ReactNode {
  const { lines, tax, exchangeRate, rateDate } = inv.snapshot;
  const services = inv.kind === 'consolidated' ? (['ca', 'ff'] as const) : ([inv.kind] as const);
  const rows = lines.filter((l) => services.includes(l.service as 'ca') && isMoney(l) && billTo(l) > 0);
  const plugin = lines.find((l) => l.currency === 'DAYS' && services.includes('ff' as never) && billTo(l) > 0);
  const totals = services.map((k) => sectionTotals(lines, tax[k], k, exchangeRate));
  const subtotal = round2(totals.reduce((s, t) => s + t.subtotalPkr, 0));
  const salesTax = round2(totals.reduce((s, t) => s + t.salesTax, 0));
  const usdUsed = rows.some((l) => l.currency === 'USD');
  return (
    <>
      <Letterhead />
      <h2 className="ca-doc-title">SALES INVOICE</h2>
      <p className="ca-doc-subtitle">{INVOICE_LABEL[inv.kind]}</p>
      <Replaced inv={inv} />
      {partyTable(db, o, inv, usdUsed ? <Row label="Exchange Rate" value={`USD 1 = PKR ${num(exchangeRate || 0)} (${fmtDate(rateDate)})`} /> : null)}
      <table className="ca-doc-grid">
        <thead><tr><th>#</th><th>Description</th><th className="is-num">Amount</th><th className="is-num">Amount (PKR)</th></tr></thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={l.id}>
              <td>{i + 1}</td>
              <td>{l.head}{l.additional ? ' (additional)' : ''}</td>
              <td className="is-num">{l.currency} {num(billTo(l))}</td>
              <td className="is-num">{num(l.currency === 'USD' ? billTo(l) * (exchangeRate || 0) : billTo(l))}</td>
            </tr>
          ))}
          {plugin ? <tr><td /><td>Plugin days: {billTo(plugin)}</td><td /><td /></tr> : null}
        </tbody>
        <tfoot>
          <tr><td colSpan={3}>Subtotal</td><td className="is-num">{num(subtotal)}</td></tr>
          <tr><td colSpan={3}>Sales tax{salesTax > 0 ? ' (see Sales Tax Invoice of the same number)' : ' — not applicable'}</td><td className="is-num">{num(salesTax)}</td></tr>
          <tr className="is-total"><td colSpan={3}>Total payable</td><td className="is-num">PKR {num(inv.amount)}</td></tr>
        </tfoot>
      </table>
      <p className="ca-doc-words"><b>Amount in words:</b> {amountInWords(inv.amount)}</p>
      <p className="ca-doc-small">Please quote the invoice number with your payment. Cheques payable to {CA_COMPANY.name}.</p>
      <div className="ca-doc-sign ca-doc-sign--right">
        <div><span className="ca-doc-stamp">Stamp</span><span className="ca-doc-sign__line" />For {CA_COMPANY.name}</div>
      </div>
    </>
  );
}

/** Sales tax invoice: same number as the sales invoice; rate = tax ÷ service amount. */
export function taxInvoicePage(db: DB, o: Order, inv: Invoice): ReactNode {
  const { tax } = inv.snapshot;
  const services = inv.kind === 'consolidated' ? (['ca', 'ff'] as const) : ([inv.kind] as const);
  const rows = services.filter((k) => (tax[k].salesTax || 0) > 0).map((k) => ({ k, service: tax[k].serviceAmount || 0, tax: tax[k].salesTax || 0 }));
  const sTotal = rows.reduce((s, r) => s + r.service, 0);
  const tTotal = rows.reduce((s, r) => s + r.tax, 0);
  return (
    <>
      <Letterhead />
      <h2 className="ca-doc-title">SALES TAX INVOICE</h2>
      <p className="ca-doc-subtitle">Under the Sindh Sales Tax on Services Act, 2011</p>
      <Replaced inv={inv} />
      {partyTable(db, o, inv)}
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

export function InvoicePdf({ db, order, invoice, tax, onClose }: { db: DB; order: Order; invoice: Invoice; tax?: boolean; onClose: () => void }) {
  return (
    <PrintablePdf
      fileName={`${tax ? 'SALES_TAX_INVOICE' : 'SALES_INVOICE'}-${invoice.number}.pdf`}
      title={`${tax ? 'Tax Invoice' : 'Sales Invoice'} · ${invoice.number}${invoice.status === 'replaced' ? ' (replaced)' : ''}`}
      generating={{ title: tax ? 'Generating tax invoice…' : 'Generating sales invoice…', text: `${invoice.number} · ${order.orderId}` }}
      pages={[tax ? taxInvoicePage(db, order, invoice) : salesInvoicePage(db, order, invoice)]}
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
