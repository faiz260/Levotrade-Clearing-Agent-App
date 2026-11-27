import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { L, toast } from '../../ds';
import { getDb, mutate, useDb } from '../../store/db';
import type { DB, Order, OrderDoc } from '../../store/types';
import { CA_COMPANY, DOCUMENT_TYPES, TERMINALS, portLabel } from '../../store/orderRef';
import { CURRENT_USER } from '../../store/constants';
import { addActivity } from '../../engine/records';
import { ConfirmDialog } from '../../engine/Confirm';
import { fmtDate, fmtDateTime, uid } from '../../lib/format';
import { kg, orderShipper, terminalFor } from './logic';

type Mode = 'documents' | 'gatepass' | 'vgm';
export function useDocuments() {
  const [st, setSt] = useState<{ orderId: string; mode: Mode } | null>(null);
  return { st, open: (o: Order, mode: string) => setSt({ orderId: o.id, mode: mode as Mode }), close: () => setSt(null) };
}
export type DocumentsState = ReturnType<typeof useDocuments>;

export function DocumentsHost({ state }: { state: DocumentsState }) {
  const db = useDb();
  const o = state.st ? db.orders.find((x) => x.id === state.st!.orderId) : undefined;
  if (!state.st || !o) return null;
  if (state.st.mode === 'documents') return <ShipmentDocuments order={o} onClose={state.close} />;
  return <GeneratedDoc order={o} kind={state.st.mode} onClose={state.close} />;
}

/* ================= Shipment Documents (one window) ================= */
export function allDocuments(o: Order): (OrderDoc & { own: boolean })[] {
  const extra: (OrderDoc & { own: boolean })[] = [];
  if (o.booking?.cro) extra.push({ id: 'cro', type: 'Booking Confirmation (CRO)', name: o.booking.cro.name, size: o.booking.cro.size, at: o.booking.savedAt, by: '', own: false });
  if (o.gd?.blDoc) extra.push({ id: 'bl', type: 'Bill of Lading (GD Info)', name: o.gd.blDoc.name, size: o.gd.blDoc.size, at: o.updatedAt, by: '', own: false });
  return [...o.documents.map((d) => ({ ...d, own: !d.fromExporter })), ...extra];
}

function ShipmentDocuments({ order, onClose }: { order: Order; onClose: () => void }) {
  const [view, setView] = useState<OrderDoc | null>(null);
  const [del, setDel] = useState<OrderDoc | null>(null);
  const docs = allDocuments(order).map((d) => ({
    id: d.id, title: d.type, name: d.name, size: d.size, type: 'pdf' as const,
    meta: d.fromExporter ? `Shared ${fmtDate(d.at)}` : d.by ? `${fmtDate(d.at)} · ${d.by}` : 'Attached in the order form',
    fromExporter: d.fromExporter, own: d.own,
    onView: () => setView(d), onDownload: () => toast.info('Demo file', `${d.name} is a placeholder in this prototype.`),
  }));
  const lc = order.shipperKind === 'LC';
  return (
    <>
      <L.ShipmentDocumentsDialog
        title="Shipment Documents"
        description={`${order.orderId}${lc ? ' · documents marked From exporter come from the exporter’s workspace' : ''}`}
        documents={docs}
        documentTypes={DOCUMENT_TYPES}
        onClose={onClose}
        onDelete={(d: { id: string }) => setDel(order.documents.find((x) => x.id === d.id) || null)}
        onUpload={({ type, file }: { type: string; file: { name: string; size: number } }) => {
          const d: OrderDoc = { id: uid('d'), type, name: file.name, size: file.size, at: new Date().toISOString(), by: CURRENT_USER.name };
          mutate((db) => { db.orders = db.orders.map((x) => (x.id === order.id ? { ...x, documents: [...x.documents, d] } : x)); });
          addActivity({ module: 'orders', recordId: order.id, action: 'updated', text: `uploaded ${type} ${file.name}` });
          toast.success('Document uploaded', `${type} · ${file.name}`);
        }}
      />
      {view ? <L.PdfPreviewDialog fileName={view.name} title={view.type} pages={2} onClose={() => setView(null)} onDownload={() => toast.info('Demo file', `${view.name} is a placeholder in this prototype.`)} /> : null}
      <ConfirmDialog
        open={!!del}
        title={`Delete ${del?.name}?`}
        description="The file is removed from this order. This can’t be undone."
        confirmLabel="Delete"
        confirmIcon="delete"
        onCancel={() => setDel(null)}
        onConfirm={() => {
          const d = del!;
          mutate((db) => { db.orders = db.orders.map((x) => (x.id === order.id ? { ...x, documents: x.documents.filter((y) => y.id !== d.id) } : x)); });
          addActivity({ module: 'orders', recordId: order.id, action: 'deleted', text: `deleted ${d.type} ${d.name}` });
          toast.success('Document deleted', d.name);
          setDel(null);
        }}
      />
    </>
  );
}

/* ================= Gate Pass & VGM (HTML print views) ================= */
function printPages() {
  document.body.classList.add('ca-print');
  const done = () => { document.body.classList.remove('ca-print'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}

function GeneratedDoc({ order, kind, onClose }: { order: Order; kind: 'gatepass' | 'vgm'; onClose: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), 900); return () => clearTimeout(t); }, []);
  const db = getDb();
  const pages = kind === 'gatepass' ? gatePassPages(db, order) : vgmPages(db, order);
  const fileName = `${kind === 'gatepass' ? 'GATE_PASS' : 'SHIPPER_VGM_UNDERTAKING'}-${order.orderId}.pdf`;
  if (!ready) return <L.GeneratingCard title={kind === 'gatepass' ? 'Generating gate passes…' : 'Generating VGM undertakings…'} text={`${order.orderId} · one ${kind === 'gatepass' ? 'page per container' : 'undertaking per terminal'}`} />;
  const pageEls = pages.map((p, i) => <div key={i} className="ca-doc-page">{p}<span className="ca-doc-page__no">Page {i + 1} of {pages.length}</span></div>);
  return (
    <>
      <L.PdfPreviewDialog fileName={fileName} title={kind === 'gatepass' ? 'Gate Pass' : 'VGM Undertaking'} pages={pages.length} onClose={onClose} onDownload={printPages}>
        {pageEls}
      </L.PdfPreviewDialog>
      {createPortal(<div className="ca-print-area">{pageEls}</div>, document.body)}
    </>
  );
}

const Row = ({ label, value }: { label: string; value?: ReactNode }) => (
  <tr><th>{label}</th><td>{value === undefined || value === null || value === '' ? '' : value}</td></tr>
);

export function gatePassPages(db: DB, o: Order): ReactNode[] {
  const shipper = orderShipper(db, o);
  const line = db.lines.find((l) => l.id === o.booking?.lineId);
  const vessel = db.vessels.find((v) => v.id === o.vessel?.vesselId);
  const commodity = o.shipperKind === 'NLC' ? o.commodityIds.map((id) => db.commodities.find((c) => c.id === id)?.name).filter(Boolean).join(', ') : o.commodityCategory;
  return o.containers.map((c) => {
    const ex = o.exporter?.containers[c.containerNo];
    const carrier = db.carriers.find((x) => x.id === c.carrierId);
    const term = TERMINALS[terminalFor(db, o, c)];
    return (
      <>
        <header className="ca-doc-head">
          <div className="ca-doc-head__name">{CA_COMPANY.name}</div>
          <div>{CA_COMPANY.address}</div>
          <div>C.H.A.L No. {CA_COMPANY.chal} · S.T.R. No. {CA_COMPANY.str} · N.T.N. No. {CA_COMPANY.ntn}</div>
          <div>Phone {CA_COMPANY.phone} · {CA_COMPANY.email}</div>
        </header>
        <h2 className="ca-doc-title">GATE PASS</h2>
        <p className="ca-doc-subtitle">Reimbursement / Gate Pass for each Container</p>
        <table className="ca-doc-kv ca-doc-kv--ref"><tbody>
          <Row label="Reference No." value={o.orderId} />
          <Row label="Order date" value={fmtDate(o.orderDate)} />
        </tbody></table>
        <table className="ca-doc-kv"><tbody>
          <Row label="GD Number" value={o.gd?.gdNumber} />
          <Row label="Container Number" value={c.containerNo} />
          <Row label="Seal Number" value={ex?.seal} />
          <Row label="Vessel Name" value={vessel?.name} />
          <Row label="Voyage Number" value={o.vessel?.voyageNo} />
          <Row label="FCL / LCL" value="FCL" />
          <Row label="Destination Port & Country" value={`${o.destinationPort}, ${o.destinationCountry}`} />
          <Row label="Gross Cargo Weight" value={ex ? kg(ex.gross) : ''} />
          <Row label="Commodity Name" value={commodity} />
          <Row label="Shipper Name" value={shipper?.name} />
          <Row label="Container Cargo Weight" value={ex ? kg(ex.net) : ''} />
          <Row label="Origin / Port of Loading" value={o.vessel ? `Karachi, Pakistan · ${portLabel(o.vessel.port)}` : 'Karachi, Pakistan'} />
          <Row label="Shipping Line Name" value={line?.name} />
          <Row label="Vehicle Number" value={carrier?.registration} />
          <Row label="Temperature" value={ex?.temperature} />
        </tbody></table>
        <p className="ca-doc-cert">I / We hereby certify that goods mentioned in the accompanied packing list has been placed inside the container and the container has been sealed by me / us and the particulars are true.</p>
        <div className="ca-doc-sign">
          <div><span className="ca-doc-sign__line" />KICT / QICT / PICT / SAPT Representative</div>
          <div><span className="ca-doc-sign__line" />Gate Clerk / Dmg Inspector</div>
        </div>
        <p className="ca-doc-small">Port of Departure: {o.vessel ? portLabel(o.vessel.port) : ''} · Terminal: {term.name}</p>
        <div className="ca-doc-sign ca-doc-sign--right">
          <div><span className="ca-doc-stamp">Stamp</span><span className="ca-doc-sign__line" />For {CA_COMPANY.name}</div>
        </div>
      </>
    );
  });
}

const RESPONSIBILITY = [
  'Any mis-declaration of the verified gross mass is the shipper’s responsibility, and the shipper bears all costs and consequences that follow from it.',
  'The cargo has been loaded within the maximum payload of the container and its weight is evenly distributed.',
  'The gross weight does not exceed the maximum gross weight shown on the container’s CSC safety approval plate.',
  'An overweight container may be held, re-weighed or refused for loading at the shipper’s cost.',
  'The terminal operator and the shipping company keep the right to verify the declared weight and to act on any difference.',
  'Penalties for an incorrect VGM submission under the applicable rules are payable by the shipper.',
];

export function vgmPages(db: DB, o: Order): ReactNode[] {
  const shipper = orderShipper(db, o);
  const groups = new Map<string, typeof o.containers>();
  o.containers.forEach((c) => { const t = terminalFor(db, o, c); groups.set(t, [...(groups.get(t) || []), c]); });
  return Array.from(groups.entries()).map(([code, list]) => {
    const term = TERMINALS[code];
    return (
      <>
        <header className="ca-doc-head">
          <div className="ca-doc-head__name">{shipper?.name}</div>
          <div>{shipper?.address}</div>
          <div>{shipper?.email}</div>
        </header>
        <h2 className="ca-doc-title">UNDERTAKING</h2>
        <div className="ca-doc-to">
          <div>To,</div>
          <div>The Terminal Manager</div>
          <div><b>{term.name}</b></div>
          <div>{term.location}</div>
        </div>
        <h3 className="ca-doc-h3">Verified Gross Mass (VGM) Provided by Shipper’s Representative</h3>
        <div className="ca-doc-checks">
          <span>☑ VGM Certificate submitted to Shipping Line</span>
          <span>☑ VGM Certificate submitted to Terminal Operator</span>
        </div>
        {list.map((c, i) => {
          const ex = o.exporter?.containers[c.containerNo];
          return (
            <table key={c.id} className="ca-doc-kv ca-doc-kv--vgm"><tbody>
              <tr><th colSpan={2} className="ca-doc-kv__cap">Container {i + 1}</th></tr>
              <Row label="Container Number" value={c.containerNo} />
              <Row label="Cargo Weight" value={ex ? kg(ex.gross) : ''} />
              <Row label="EG Number" value={o.gd?.gdNumber} />
              <Row label="Container Tare" value={ex ? kg(ex.tare) : ''} />
              <Row label="Verified Gross Mass (VGM)" value={ex ? <b>{kg(ex.gross + ex.tare)}</b> : ''} />
            </tbody></table>
          );
        })}
        <p className="ca-doc-small">We declare under Final Notice No. 001/2016 dated 20 June 2016 of the Directorate-General of Ports &amp; Shipping, Ministry of Ports &amp; Shipping, Government of Pakistan, that the verified gross mass above is correct. We also confirm that:</p>
        <ol className="ca-doc-list">{RESPONSIBILITY.map((r) => <li key={r}>{r}</li>)}</ol>
        <div className="ca-doc-sign ca-doc-sign--right">
          <div><span className="ca-doc-sign__line" />Signed by Shipper or His Authorized Representative</div>
        </div>
        <p className="ca-doc-small">Generated {fmtDateTime(new Date().toISOString())} · {o.orderId}</p>
      </>
    );
  });
}
