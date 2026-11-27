import { OrderSummary, ShipperOrders } from './lists';
import { OrderForm } from './orderForm';
import { OrderActivity, OrderPage } from './orderPage';
import { BookingForm, GdForm, TrackingForm, VesselForm } from './steps';
import { ORDERS } from './logic';

export const orderRoutes = [
  { path: ORDERS, element: <OrderSummary /> },
  { path: `${ORDERS}/new`, element: <OrderForm /> },
  { path: `${ORDERS}/activity`, element: <OrderActivity module /> },
  { path: `${ORDERS}/shipper/:ref`, element: <ShipperOrders /> },
  { path: `${ORDERS}/:id`, element: <OrderPage /> },
  { path: `${ORDERS}/:id/edit`, element: <OrderForm /> },
  { path: `${ORDERS}/:id/booking`, element: <BookingForm /> },
  { path: `${ORDERS}/:id/tracking`, element: <TrackingForm /> },
  { path: `${ORDERS}/:id/vessel`, element: <VesselForm /> },
  { path: `${ORDERS}/:id/gd-info`, element: <GdForm /> },
  { path: `${ORDERS}/:id/activity`, element: <OrderActivity /> },
];
