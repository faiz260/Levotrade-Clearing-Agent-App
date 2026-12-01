import { OrderSummary, ShipperOrders } from './lists';
import { OrderForm } from './orderForm';
import { OrderActivity, OrderPage } from './orderPage';
import { StepRedirect } from './steps';
import { ORDERS } from './logic';

export const orderRoutes = [
  { path: ORDERS, element: <OrderSummary /> },
  { path: `${ORDERS}/new`, element: <OrderForm /> },
  { path: `${ORDERS}/activity`, element: <OrderActivity module /> },
  { path: `${ORDERS}/shipper/:ref`, element: <ShipperOrders /> },
  { path: `${ORDERS}/:id`, element: <OrderPage /> },
  { path: `${ORDERS}/:id/edit`, element: <OrderForm /> },
  { path: `${ORDERS}/:id/booking`, element: <StepRedirect tab="booking" /> },
  { path: `${ORDERS}/:id/tracking`, element: <StepRedirect tab="tracking" /> },
  { path: `${ORDERS}/:id/vessel`, element: <StepRedirect tab="vessel" /> },
  { path: `${ORDERS}/:id/gd-info`, element: <StepRedirect tab="gd" /> },
  { path: `${ORDERS}/:id/activity`, element: <OrderActivity /> },
];
