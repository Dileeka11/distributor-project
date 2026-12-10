import { useEffect, useMemo, useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { http } from '@/lib/http';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { diamondInvoiceHtml } from '@/lib/diamondInvoice';
import type { Invoice } from '@/types';

// The slip is 80mm wide; at 96dpi that is a shade over 302px.
const ROLL_PX = 302;

/**
 * Shows the finished invoice exactly as it will come off the roll, and prints it.
 *
 * It renders into an iframe rather than a popup window: a popup opened after the
 * save request has already resolved is no longer tied to a user gesture, so the
 * browser blocks it and the operator sees nothing at all.
 */
export function DiamondInvoiceModal({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [data, setData] = useState<Invoice>(inv);
  const [height, setHeight] = useState(900);

  // Re-fetch so the slip always has its lines and item codes, whether it was
  // opened straight off a save response or from a list row.
  useEffect(() => {
    void http.get(`/api/invoices/${inv.id}`).then((r) => setData(r.data.data)).catch(() => {});
  }, [inv.id]);

  // The operator ticks which letterhead blocks go on the slip. By default the
  // distributor band is on only when a composite product was sold — a plain item
  // ("clothes", say) goes out on the manufacturer-only pad — until the operator
  // ticks it themselves.
  const soldAProduct = (data.lines ?? []).some((l) => !!l.item?.product);
  const [header, setHeader] = useState(true);
  const [manufacturer, setManufacturer] = useState(true);
  const [distributorPick, setDistributorPick] = useState<boolean | null>(null);
  const distributor = distributorPick ?? soldAProduct;
  // Cost is our own figure, so it stays off the customer's copy unless asked for.
  const [cost, setCost] = useState(false);

  const html = useMemo(
    () => diamondInvoiceHtml(data, { header, manufacturer, distributor, cost }),
    [data, header, manufacturer, distributor, cost],
  );

  const toggles: { label: string; checked: boolean; set: (v: boolean) => void }[] = [
    { label: 'Diamond header', checked: header, set: setHeader },
    { label: 'Manufacturer', checked: manufacturer, set: setManufacturer },
    { label: 'Distributor', checked: distributor, set: setDistributorPick },
    { label: 'Cost', checked: cost, set: setCost },
  ];

  // Size the frame to the slip itself. Measuring the body rather than the
  // document keeps the preview the height of the printed content — the paper
  // below it is the printer's business, not something to show as blank space.
  const fit = () => {
    const body = frame.current?.contentDocument?.body;
    if (body) setHeight(Math.ceil(body.getBoundingClientRect().height));
  };

  // The logos are data URIs, but re-measure once they have decoded so the frame
  // never settles on a height taken before the letterhead had laid out.
  const onFrameLoad = () => {
    fit();
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    Promise.all(
      Array.from(doc.images)
        .filter((img) => !img.complete)
        .map((img) => new Promise((res) => { img.onload = img.onerror = res; })),
    ).then(fit);
  };

  // Printing the frame itself keeps the slip's own @page size, so the job goes
  // out at 80mm instead of being scaled onto whatever the page default is.
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };

  return (
    <Modal
      title={`Invoice ${data.no}`}
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button variant="primary" icon={<Printer size={15} />} onClick={print}>Print</Button>
      </>}
    >
      <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 mb-3 text-sm">
        {toggles.map((t) => (
          <label key={t.label} className="flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={t.checked} onChange={(e) => t.set(e.target.checked)} />
            {t.label}
          </label>
        ))}
      </div>
      <div className="flex justify-center">
        <iframe
          ref={frame}
          title={`Invoice ${data.no}`}
          srcDoc={html}
          onLoad={onFrameLoad}
          scrolling="no"
          style={{
            width: ROLL_PX,
            height,
            border: '1px solid var(--border)',
            borderRadius: 8,
            background: '#fff',
            display: 'block',
          }}
        />
      </div>
    </Modal>
  );
}
