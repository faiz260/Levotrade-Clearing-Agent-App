import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { diff, mutate, useDb } from '../../store/db';
import type { Order, ShipperKind } from '../../store/types';
import { COMMODITY_CATEGORIES } from '../../store/constants';
import { DESTINATIONS, PACKAGING, SERVICE_TYPES, SHIPPER_TYPES } from '../../store/orderRef';
import { FormPage, HOME, useSaving } from '../../engine/pages';
import { F, Grid, ReadOnlyF, Spacer, StatusF, req, useForm } from '../../engine/form';
import { addActivity, meta, saveRecord, statusLabel } from '../../engine/records';
import { fmtDate, todayISO } from '../../lib/format';
import { NotFound } from '../common';
import { ORDERS, nextOrderId, parseRef, shipperRef, shipperView } from './logic';

type OForm = {
  serviceTypes: string[]; shipperKind: string; shipperId: string; commodityCategory: string; commodityIds: string[];
  packaging: string; packagingType: string; containerCount: number | null; destinationCountry: string; destinationPort: string;
  orderDate: string; notes: string; status: string;
};
const LABELS = {
  serviceTypes: 'Service Type', commodityCategory: 'Commodity Type', commodityIds: 'Commodities', packaging: 'Packaging', packagingType: 'Packaging Type',
  containerCount: 'No. of Containers', destinationCountry: 'Destination Country', destinationPort: 'Destination Port', orderDate: 'Order Date', notes: 'Notes', status: 'Status',
};

export function OrderForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.orders.find((o) => o.id === id) : undefined;
  const pre = parseRef(sp.get('shipper') || '');
  const { saving, run } = useSaving();
  const form = useForm<OForm>(
    ex ? {
      serviceTypes: ex.serviceTypes, shipperKind: ex.shipperKind, shipperId: ex.shipperId, commodityCategory: ex.commodityCategory, commodityIds: ex.commodityIds,
      packaging: ex.packaging, packagingType: ex.packagingType, containerCount: ex.containerCount, destinationCountry: ex.destinationCountry, destinationPort: ex.destinationPort,
      orderDate: ex.orderDate, notes: ex.notes, status: ex.status,
    } : {
      serviceTypes: [], shipperKind: pre?.kind || '', shipperId: pre?.id || '', commodityCategory: '', commodityIds: [], packaging: '', packagingType: '',
      containerCount: 1, destinationCountry: '', destinationPort: '', orderDate: todayISO(), notes: '', status: 'active',
    },
    (v) => ({
      serviceTypes: req(v.serviceTypes, 'Select at least one service type'),
      shipperKind: req(v.shipperKind, 'Select the shipper type'),
      shipperId: req(v.shipperId, 'Select the shipper'),
      commodityCategory: req(v.commodityCategory, 'Select the commodity type'),
      commodityIds: v.shipperKind === 'NLC' ? req(v.commodityIds, 'Select at least one commodity') : undefined,
      packaging: req(v.packaging, 'Select the packaging'),
      packagingType: req(v.packagingType, 'Select the packaging type'),
      containerCount: !v.containerCount || v.containerCount < 1 ? 'Enter at least 1 container' : v.containerCount > 50 ? 'Enter 50 containers or fewer' : undefined,
      destinationCountry: req(v.destinationCountry, 'Select the destination country'),
      destinationPort: req(v.destinationPort, 'Select the destination port'),
      orderDate: req(v.orderDate, 'Select the order date'),
    }),
  );
  if (id && !ex) return <NotFound module="Orders" href={ORDERS} />;
  const v = form.values;
  const kind = v.shipperKind as ShipperKind;
  const shipperOpts = kind === 'NLC'
    ? db.shippers.filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))
    : kind === 'LC' ? db.lcShippers.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` })) : [];
  const categories = kind === 'LC' ? db.lcProfiles?.[v.shipperId]?.categories || [] : COMMODITY_CATEGORIES;
  const commodityOpts = db.commodities.filter((c) => c.category === v.commodityCategory && (c.status === 'active' || v.commodityIds.includes(c.id)))
    .map((c) => ({ value: c.id, label: c.hsCode ? `${c.name} · ${c.hsCode}` : c.name }));
  const ports = DESTINATIONS.find((d) => d.country === v.destinationCountry)?.ports || [];
  const shipper = v.shipperId && kind ? shipperView(db, kind, v.shipperId) : null;
  const bookingLocked = !!ex?.booking;

  const save = () => {
    if (!form.validate()) return;
    run(() => {
      const data = {
        serviceTypes: SERVICE_TYPES.filter((s) => v.serviceTypes.includes(s)), commodityCategory: v.commodityCategory, commodityIds: kind === 'NLC' ? v.commodityIds : [],
        packaging: v.packaging, packagingType: v.packagingType, containerCount: Number(v.containerCount), destinationCountry: v.destinationCountry,
        destinationPort: v.destinationPort, orderDate: v.orderDate, notes: v.notes.trim(), status: v.status as 'active' | 'inactive',
      };
      if (ex) {
        const rec: Order = { ...ex, ...data, ...meta.touch() };
        saveRecord('orders', rec, false);
        const cname = (x: unknown) => (x as string[]).map((cid) => db.commodities.find((c) => c.id === cid)?.name || '').join(', ');
        const changes = diff(ex as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, LABELS,
          (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'commodityIds' ? cname(x) : k === 'orderDate' ? fmtDate(String(x)) : Array.isArray(x) ? x.join(', ') : String(x ?? '')));
        if (changes.length) addActivity({ module: 'orders', recordId: rec.id, action: 'updated', text: `updated order ${rec.orderId}`, changes });
        toast.success('Changes saved', rec.orderId);
        nav(`${ORDERS}/${rec.id}`);
      } else {
        const sv = shipperView(db, kind, v.shipperId)!;
        const now = new Date();
        const { orderId, seq } = nextOrderId(db, sv.code, now);
        const rec: Order = {
          ...meta.create(), ...data, orderId, shipperKind: kind, shipperId: v.shipperId, booking: null, containers: [], vessel: null, gd: null,
          exporter: kind === 'LC' ? { shared: false, containers: {} } : null, documents: [],
        };
        saveRecord('orders', rec, true);
        mutate((d) => { d.counters = { ...d.counters, orderSeq: { ...(d.counters.orderSeq || {}), [sv.code]: seq } }; });
        addActivity({ module: 'orders', recordId: rec.id, action: 'created', text: `created order ${orderId} for ${sv.name}` });
        toast.success('Order created', `${orderId} is Pending. Add its booking info next.`);
        nav(`${ORDERS}/shipper/${shipperRef(kind, v.shipperId)}`);
      }
    });
  };

  const crumbs = ex
    ? [HOME, { label: 'Orders', href: ORDERS }, { label: shipperView(db, ex.shipperKind, ex.shipperId)?.name || '', href: `${ORDERS}/shipper/${shipperRef(ex.shipperKind, ex.shipperId)}` }, { label: ex.orderId, href: `${ORDERS}/${ex.id}` }, { label: 'Edit' }]
    : [HOME, { label: 'Orders', href: ORDERS }, ...(pre && shipper ? [{ label: shipper.name, href: `${ORDERS}/shipper/${sp.get('shipper')}` }] : []), { label: 'Add Order' }];
  const backTo = ex ? `${ORDERS}/${ex.id}` : pre ? `${ORDERS}/shipper/${sp.get('shipper')}` : ORDERS;

  return (
    <FormPage title={ex ? 'Edit Order' : 'Add Order'} crumbs={crumbs} backTo={backTo} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="assignment" title="Shipper and Service">
        <Grid>
          {ex ? <ReadOnlyF label="Order ID" value={ex.orderId} hint="Generated by the system" /> : null}
          <F form={form} name="serviceTypes" label="Service Type" required hint={ex ? undefined : 'Pick one or both'}><L.MultiSelect options={SERVICE_TYPES} placeholder="Select service type" /></F>
          {ex ? <ReadOnlyF label="Shipper Type" value={SHIPPER_TYPES.find((s) => s.value === ex.shipperKind)!.label} hint="Can’t be changed" />
            : <div className="ca-field"><L.Field label="Shipper Type" required error={form.errors.shipperKind}>
                <L.SelectInput id="f-shipperKind" options={SHIPPER_TYPES} placeholder="Select shipper type" value={v.shipperKind}
                  onChange={(x: string) => form.setMany({ shipperKind: x, shipperId: '', commodityCategory: '', commodityIds: [] })} />
              </L.Field></div>}
          {ex ? null : <div className="ca-field"><L.Field label="Shipper" required error={form.errors.shipperId} hint={kind === 'LC' ? 'Exporters that associated this Clearance Agent' : kind === 'NLC' ? 'Active shippers from Shippers' : undefined}>
            <L.SelectInput id="f-shipperId" options={shipperOpts} disabled={!kind} placeholder={kind ? 'Select shipper' : 'Select the shipper type first'} value={v.shipperId}
              onChange={(x: string) => form.setMany({ shipperId: x, commodityCategory: kind === 'LC' ? '' : v.commodityCategory })} />
          </L.Field></div>}
        </Grid>
        {ex ? <Grid><ReadOnlyF label="Shipper" value={shipper?.name || ''} hint="Orders stay linked to their shipper" /><Spacer /><Spacer /></Grid> : null}
      </L.FormSection>

      <L.FormSection icon="inventory" title="Goods and Containers">
        <Grid>
          <div className="ca-field"><L.Field label="Commodity Type" required error={form.errors.commodityCategory} hint={kind === 'LC' ? 'Main categories from the exporter’s workspace' : undefined}>
            <L.SelectInput id="f-commodityCategory" options={categories} disabled={!v.shipperId} placeholder={v.shipperId ? 'Select commodity type' : 'Select the shipper first'} value={v.commodityCategory}
              onChange={(x: string) => form.setMany({ commodityCategory: x, commodityIds: [] })} />
          </L.Field></div>
          {kind === 'LC' ? null : (
            <F form={form} name="commodityIds" label="Commodities" required hint={v.commodityCategory && !commodityOpts.length ? 'No active commodities in this category' : undefined}>
              <L.MultiSelect options={commodityOpts} disabled={!v.commodityCategory} placeholder={v.commodityCategory ? 'Select commodities' : 'Select the commodity type first'} />
            </F>
          )}
          <div className="ca-field"><L.Field label="Packaging" required error={form.errors.packaging}>
            <L.SelectInput id="f-packaging" options={Object.keys(PACKAGING)} placeholder="Select packaging" value={v.packaging} onChange={(x: string) => form.setMany({ packaging: x, packagingType: '' })} />
          </L.Field></div>
          {kind === 'LC' ? <F form={form} name="packagingType" label="Packaging Type" required><L.SelectInput options={PACKAGING[v.packaging] || []} disabled={!v.packaging} placeholder={v.packaging ? 'Select packaging type' : 'Select packaging first'} /></F> : null}
        </Grid>
        <Grid>
          {kind === 'LC' ? null : <F form={form} name="packagingType" label="Packaging Type" required><L.SelectInput options={PACKAGING[v.packaging] || []} disabled={!v.packaging} placeholder={v.packaging ? 'Select packaging type' : 'Select packaging first'} /></F>}
          {bookingLocked ? <ReadOnlyF label="No. of Containers" value={String(ex!.containerCount)} hint="Change it in Booking Info" />
            : <F form={form} name="containerCount" label="No. of Equipment / Containers" required><L.NumberInput min={1} max={50} stepper placeholder="1" /></F>}
          <Spacer />
          {kind === 'LC' ? <Spacer /> : null}
        </Grid>
      </L.FormSection>

      <L.FormSection icon="shipping" title="Destination and Date">
        <Grid>
          <div className="ca-field"><L.Field label="Destination Country" required error={form.errors.destinationCountry}>
            <L.SelectInput id="f-destinationCountry" options={DESTINATIONS.map((d) => d.country)} placeholder="Select country" value={v.destinationCountry} onChange={(x: string) => form.setMany({ destinationCountry: x, destinationPort: '' })} />
          </L.Field></div>
          <F form={form} name="destinationPort" label="Destination Port" required><L.SelectInput options={ports} disabled={!v.destinationCountry} placeholder={v.destinationCountry ? 'Select port' : 'Select the country first'} /></F>
          <F form={form} name="orderDate" label="Order Date" required><L.DatePicker placeholder="DD Mmm YYYY" /></F>
        </Grid>
        <Grid>
          <F form={form} name="notes" label="Notes"><L.TextInput placeholder="Additional instructions" /></F>
          <StatusF form={form} />
          <Spacer />
        </Grid>
      </L.FormSection>
    </FormPage>
  );
}
