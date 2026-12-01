import { useState, type ReactNode } from 'react';
import { DocRow, PrintablePdf } from '../../engine/print';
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
    fromExporter: d.fromExporter, own: d.own, className: d.fromExporter ? 'ca-doc--exporter' : undefined,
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
function GeneratedDoc({ order, kind, onClose }: { order: Order; kind: 'gatepass' | 'vgm'; onClose: () => void }) {
  const db = getDb();
  const pages = kind === 'gatepass' ? gatePassPages(db, order) : vgmPages(db, order);
  return (
    <PrintablePdf
      fileName={`${kind === 'gatepass' ? 'GATE_PASS' : 'SHIPPER_VGM_UNDERTAKING'}-${order.orderId}.pdf`}
      title={kind === 'gatepass' ? 'Gate Pass' : 'VGM Undertaking'}
      generating={{ title: kind === 'gatepass' ? 'Generating gate passes…' : 'Generating VGM undertakings…', text: `${order.orderId} · one ${kind === 'gatepass' ? 'page per container' : 'undertaking per terminal'}` }}
      pages={pages}
      onClose={onClose}
      pageClass="ca-doc--real"
    />
  );
}

const Row = DocRow;

/* Gate Pass / Consignment Note: matches the agent's real template (one page per container). */
const isoDate = (d?: string) => (d ? d.slice(0, 10) : '');
const Cell = ({ label, value }: { label: string; value?: ReactNode }) => (
  <td><span className="gp-l">{label}</span><span className="gp-v">{value || ''}</span></td>
);
export function gatePassPages(db: DB, o: Order): ReactNode[] {
  const shipper = orderShipper(db, o);
  const line = db.lines.find((l) => l.id === o.booking?.lineId);
  const vessel = db.vessels.find((v) => v.id === o.vessel?.vesselId);
  const commodity = o.shipperKind === 'NLC' && o.commodityIds.length ? o.commodityIds.map((id) => db.commodities.find((c) => c.id === id)?.name).filter(Boolean).join(', ') : o.commodityCategory;
  return o.containers.map((c) => {
    const ex = o.exporter?.containers[c.containerNo];
    const carrier = db.carriers.find((x) => x.id === c.carrierId);
    return (
      <div className="gp">
        <header className="gp-head">
          <div className="gp-brand">
            <img src={CA_COMPANY.logo} alt="" className="gp-logo" />
            <b>{CA_COMPANY.short}</b>
            <span>{CA_COMPANY.address}</span>
          </div>
          <table className="gp-reg"><tbody>
            <tr><th>C.H.A.L No.</th><td>{CA_COMPANY.chal}</td></tr>
            <tr><th>S.T.R.No.</th><td>{CA_COMPANY.str}</td></tr>
            <tr><th>N.T.No.</th><td>{CA_COMPANY.ntn}</td></tr>
            <tr><th>Phone No.</th><td>{CA_COMPANY.phone}</td></tr>
            <tr><th>Email Address</th><td>{CA_COMPANY.email}</td></tr>
          </tbody></table>
        </header>
        <div className="gp-band">GATEPASS / CONSIGNMENT NOTE</div>
        <p className="gp-sub">Reimbursement / Gate Pass for each Container</p>
        <table className="gp-ref"><tbody><tr><td>Reference No. {o.orderId}</td><td>Order Date: {isoDate(o.orderDate)}</td></tr></tbody></table>
        <table className="gp-grid"><tbody>
          <tr><Cell label="GD Number" value={o.gd?.gdNumber} /><Cell label="Container Number" value={c.containerNo} /><Cell label="Seal Number" value={ex?.seal} /></tr>
          <tr><Cell label="Vessel Name" value={vessel?.name} /><Cell label="Voyage Number" value={o.vessel?.voyageNo} /><Cell label="Status: FCL / LCL" value="FCL" /></tr>
          <tr><Cell label="Destination Port & Country" value={`${o.destinationPort}, ${o.destinationCountry}`} /><Cell label="Gross Cargo Wt. (KGs)" value={ex ? String(ex.gross) : ''} /><Cell label="Commodity Name" value={commodity?.toUpperCase()} /></tr>
          <tr><Cell label="Shipper Name" value={shipper?.name.toUpperCase()} /><Cell label="Container Cargo Wt. (KGs)" value={ex ? String(ex.net) : ''} /><Cell label="Origin: LDP / FPD / SDP / MDP / KHI" value={o.vessel ? portLabel(o.vessel.port) : ''} /></tr>
          <tr><Cell label="Shipping Line Name" value={line?.name} /><Cell label="Vehicle Number" value={carrier?.registration} /><Cell label="Temperature (Degree)" value={ex?.temperature?.replace(/\s*°\s*C$/i, '')} /></tr>
        </tbody></table>
        <div className="gp-cert">
          <div className="gp-cert__h">Certificate:</div>
          <p>I / We hereby certify that goods mentioned in the accompanied packing list has been placed inside the container and the container has been sealed by me / us and the particulars are true.</p>
        </div>
        <div className="gp-sign">
          <div><b>KICT / QICT / PICT / SAPT Representative Gate Clerk / Dmg Inspector</b><span className="gp-line" />Authorized Stamp &amp; Signature</div>
          <div className="gp-sign--right"><b>For {CA_COMPANY.short}</b><img src={CA_COMPANY.stamp} alt="" className="gp-stamp" /><span className="gp-line" />Authorized Stamp &amp; Signature</div>
        </div>
      </div>
    );
  });
}

/* Shipper's VGM Undertaking: matches the real template (one undertaking per container). */
const RESPONSIBILITY = [
  'We are aware of the consequences of mis-declaration and overweighting of container beyond its allowable capacity.',
  'Container will not be loaded on vessel if VGM exceeds the payload mentioned on the CSC plate of the container.',
  'Removal of excess cargo from the container exceeding maximum gross mass indicated on the “Safety Approval Plate” under the International Convention for Safe Containers (CSC) will be the responsibility of shipper or his nominated C&F agent.',
  'Shipping company and/or terminal reserves the right to shut out containers if the VGM variation is higher than the tolerance level declared by DGPS.',
  'Terminal reserves the right to charge mis-declaration weight penalty and/or any other consequential cost including, but not limited to, damages of any other container handling equipment or vessel from shipper.',
  'Shipper is responsible for any consequence of incorrect VGM submission.',
];

export function vgmPages(db: DB, o: Order): ReactNode[] {
  const shipper = orderShipper(db, o);
  return o.containers.map((c) => {
    const ex = o.exporter?.containers[c.containerNo];
    return (
      <div className="vgm">
        <header className="vgm-head">
          <b>{shipper?.name.toUpperCase()}</b>
          <span>{shipper?.address}</span>
          {shipper?.email ? <span>Email: {shipper.email}</span> : null}
        </header>
        <h2 className="vgm-title">UNDERTAKING</h2>
        <div className="vgm-to">To,<br />The SAPT, KICT, KGTL TERMINALS,<br />Karachi.</div>
        <h3 className="vgm-h">Verified Gross Mass (VGM) Provided by Shipper’s Representative</h3>
        <table className="vgm-table"><tbody>
          <tr><td className="vgm-box" /><td colSpan={5} className="vgm-b">VGM Certificate Submitted to the Shipping Line</td></tr>
          <tr><td className="vgm-box" /><td colSpan={5} className="vgm-b">VGM Certificate Submitted to the Terminal Operator</td></tr>
          <tr><th colSpan={2}>Container Number</th><td>{c.containerNo}</td><th>Cargo Weight</th><td>{ex ? ex.net : ''}</td><th>KG</th></tr>
          <tr><th colSpan={2}>EG Number:</th><td>{o.gd?.gdNumber || ''}</td><th>Container Tare</th><td>{ex ? ex.tare : ''}</td><th>KG</th></tr>
          <tr><th colSpan={4}>Verified Gross Mass in KGs</th><td>{ex ? ex.net + ex.tare : ''}</td><th>KG</th></tr>
        </tbody></table>
        <p>This undertaking certifies that VGM Certificate is in accordance with the prescribed guideline under Final Notice No. 001/2016 dated 20 June 2016 received from Directorate-General of Ports &amp; Shipping, Ministry of Ports &amp; Shipping, Govt. of Pakistan.</p>
        <p>We are fully aware of SOLAS regulation and notification issued by Ministry of Ports &amp; Shipping, and we understand and undertake our responsibility on following:</p>
        <ol>{RESPONSIBILITY.map((r) => <li key={r}>{r}</li>)}</ol>
        <div className="vgm-sign"><span className="gp-line" /><b>Signed by Shipper or His</b><b>Authorized Representative</b></div>
      </div>
    );
  });
}
