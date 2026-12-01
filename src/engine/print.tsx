import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { L } from '../ds';

/* Generated documents (Gate Pass, VGM, Sales / Tax / Master Invoice): HTML pages shown in the DS PDF
   viewer, and printed to A4 through the browser's print dialog (Save as PDF). */

export function printPages() {
  document.body.classList.add('ca-print');
  const done = () => { document.body.classList.remove('ca-print'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}

export function PrintablePdf({ fileName, title, generating, pages, onClose, delay = 900, pageClass }: {
  fileName: string;
  title: string;
  /** GeneratingCard copy shown while the document is "built". */
  generating: { title: string; text?: string };
  pages: ReactNode[];
  onClose: () => void;
  delay?: number;
  /** Extra class on every page, e.g. 'ca-doc--real' for templates drawn at a fixed A4 size. */
  pageClass?: string;
}) {
  const [ready, setReady] = useState(delay === 0);
  useEffect(() => { if (ready) return; const t = setTimeout(() => setReady(true), delay); return () => clearTimeout(t); }, [ready, delay]);
  if (!ready) return <L.GeneratingCard title={generating.title} text={generating.text} />;
  const pageEls = pages.map((p, i) => <div key={i} className={'ca-doc-page' + (pageClass ? ' ' + pageClass : '')}>{p}<span className="ca-doc-page__no">Page {i + 1} of {pages.length}</span></div>);
  return (
    <>
      <L.PdfPreviewDialog fileName={fileName} title={title} pages={pages.length} onClose={onClose} onDownload={printPages}>
        {pageEls}
      </L.PdfPreviewDialog>
      {createPortal(<div className="ca-print-area">{pageEls}</div>, document.body)}
    </>
  );
}

/** Two-column key/value row used by every document. */
export const DocRow = ({ label, value }: { label: string; value?: ReactNode }) => (
  <tr><th>{label}</th><td>{value === undefined || value === null || value === '' ? '' : value}</td></tr>
);
