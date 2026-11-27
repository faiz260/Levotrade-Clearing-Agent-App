import { BillingList } from './list';
import { BillingActivity, BillingPage, BillingsActivity } from './page';
import { BILLINGS } from './actions';

export const billingRoutes = [
  { path: BILLINGS, element: <BillingList /> },
  { path: `${BILLINGS}/activity`, element: <BillingsActivity /> },
  { path: `${BILLINGS}/:id`, element: <BillingPage /> },
  { path: `${BILLINGS}/:id/activity`, element: <BillingActivity /> },
];
