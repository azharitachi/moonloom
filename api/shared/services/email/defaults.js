// What emails exist and what they say by default. The admin can edit all of it (Admin → Email).
// Placeholders available in subject / heading / body:
export const PLACEHOLDERS = [
  'name',
  'store_name',
  'order_number',
  'status',
  'total',
  'subtotal',
  'shipping',
  'payment_method',
  'address',
  'city',
  'email',
  'phone',
  'carrier',
  'tracking_number',
  'tracking_url',
  'return_reason',
  'refund',
  'seller_note',
  'product_name',
  'product_price',
  'service_name',
  'provider_name',
  'appointment_date',
  'appointment_time',
  'place_note',
  'cancel_note',
];

// key -> label, when it is sent, default button link
export const TEMPLATE_META = {
  welcome: { label: 'Welcome', when: 'A customer creates an account', link: '/shop', order: false },
  password_reset: {
    label: 'Password reset',
    when: 'Someone asks for a new password (shoppers and staff). Always sent, the link works once for an hour',
    link: '/reset-password',
    order: false,
  },
  staff_invite: {
    label: 'Staff invitation',
    when: 'The owner adds a staff member (or sends the invitation again). Always sent, the link works for 48 hours',
    link: '/admin/reset-password',
    order: false,
  },
  order_placed: {
    label: 'Order placed',
    when: 'An order is placed (guest or logged in)',
    link: '/account',
    order: true,
  },
  status_confirmed: {
    label: 'Order confirmed',
    when: 'Status changes to Confirmed',
    link: '/account',
    order: true,
  },
  status_shipped: {
    label: 'Order shipped',
    when: 'Status changes to Shipped',
    link: '/account',
    order: true,
  },
  tracking_update: {
    label: 'Tracking update',
    when: 'You add or correct the tracking of a shipped order and choose to tell the customer',
    link: '/account',
    order: false,
  },
  return_requested: {
    label: 'Return requested',
    when: 'A customer asks to return items',
    link: '/account',
    order: false,
  },
  return_approved: {
    label: 'Return approved',
    when: 'You approve a return request',
    link: '/account',
    order: false,
  },
  return_rejected: {
    label: 'Return refused',
    when: 'You refuse a return request',
    link: '/account',
    order: false,
  },
  return_received: {
    label: 'Return received',
    when: 'You mark a return as received (refund)',
    link: '/shop',
    order: false,
  },
  product_available: {
    label: 'Product now available',
    when: 'You mark an upcoming product as available (sent to the people who asked to be told)',
    link: '/product',
    order: false,
  },
  product_restocked: {
    label: 'Product back in stock',
    when: 'A sold-out product has stock again (sent to the people who asked to be told)',
    link: '/product',
    order: false,
  },
  product_price_announced: {
    label: 'Product price announced',
    when: 'You set the price of an upcoming product whose price was to be announced',
    link: '/product',
    order: false,
  },
  status_delivered: {
    label: 'Order delivered',
    when: 'Status changes to Delivered',
    link: '/shop',
    order: true,
  },
  status_cancelled: {
    label: 'Order cancelled',
    when: 'Status changes to Cancelled',
    link: '/shop',
    order: true,
  },
  appointment_booked: {
    label: 'Appointment booked',
    when: 'A customer books an appointment, or you book one for them',
    link: '/appointments',
    order: false,
  },
  appointment_rescheduled: {
    label: 'Appointment moved',
    when: 'An appointment is moved to another time (by the customer or by you)',
    link: '/appointments',
    order: false,
  },
  appointment_cancelled: {
    label: 'Appointment cancelled',
    when: 'An appointment is cancelled (by the customer or by you)',
    link: '/appointments',
    order: false,
  },
  appointment_reminder: {
    label: 'Appointment reminder',
    when: 'Shortly before an appointment, if you turned reminders on (Admin → Appointments → Settings)',
    link: '/appointments',
    order: false,
  },
};
export const TEMPLATE_KEYS = Object.keys(TEMPLATE_META);

const callback = (
  key,
  subject,
  heading,
  body,
  button_text,
  show_order = TEMPLATE_META[key].order,
) => ({
  enabled: true,
  subject,
  heading,
  body,
  button_text,
  button_link: TEMPLATE_META[key].link,
  show_order,
});

export const DEFAULT_EMAIL = {
  enabled: true,
  from_name: '', // blank = store name
  from_email: 'onboarding@resend.dev', // must be on a domain verified in Resend (this one only works for testing)
  reply_to: '',
  admin_copy: '', // optional: also email each new order to this address
  design: {
    layout: 'classic', // classic | minimal | bold | card
    use_theme: true, // true = colours, corners and logo follow the store's Appearance
    colors: { primary: '#4a2160', accent: '#d9466f', background: '#f6f3f1', text: '#2a1a33' }, // used when use_theme is false
    show_logo: true,
    footer_text: '', // blank = store address / contact details
  },
  templates: {
    welcome: callback(
      'welcome',
      'Welcome to {{store_name}}, {{name}}!',
      'Welcome, {{name}} 👋',
      'Your account is ready. You can now check out faster, track your orders and keep your addresses saved.\n\nWe are happy to have you with us.',
      'Start shopping',
    ),
    password_reset: callback(
      'password_reset',
      'Reset your {{store_name}} password',
      'Choose a new password',
      'Hi {{name}}, we got a request to reset the password of your account. The button below opens a page where you can choose a new one. It works once and expires in one hour.\n\nIf this was not you, ignore this email: your password stays as it is.',
      'Reset my password',
    ),
    staff_invite: callback(
      'staff_invite',
      'You have been added to the {{store_name}} team',
      'Your staff login is ready',
      'Hi {{name}}, {{store_name}} has added you to its team. Your sign-in email is {{email}}.\n\nThe button below opens a page where you choose your own password. It works once and expires in 48 hours. After that, sign in on the Admin page of the store.',
      'Choose my password',
    ),
    order_placed: callback(
      'order_placed',
      'We got your order {{order_number}}',
      'Thank you for your order!',
      'Hi {{name}}, we have received your order {{order_number}} and will confirm it shortly. Here is a summary.',
      'View my orders',
    ),
    status_confirmed: callback(
      'status_confirmed',
      'Order {{order_number}} is confirmed',
      'Your order is confirmed',
      'Good news, {{name}}! Your order {{order_number}} is confirmed and is being prepared.',
      'View my orders',
    ),
    status_shipped: callback(
      'status_shipped',
      'Order {{order_number}} is on its way',
      'Your order is on its way 🚚',
      'Hi {{name}}, your order {{order_number}} has been shipped to {{address}}, {{city}}. Please keep your phone nearby for the delivery call.',
      'View my orders',
    ),
    tracking_update: callback(
      'tracking_update',
      'Tracking for order {{order_number}}',
      'Track your parcel',
      'Hi {{name}}, here are the tracking details for your order {{order_number}}.',
      'View my orders',
    ),
    return_requested: callback(
      'return_requested',
      'We got your return request for {{order_number}}',
      'Return request received',
      'Hi {{name}}, we have received your return request for order {{order_number}}. We will review it and get back to you shortly.',
      'View my orders',
    ),
    return_approved: callback(
      'return_approved',
      'Your return for {{order_number}} is approved',
      'Return approved',
      'Hi {{name}}, your return for order {{order_number}} is approved. Please send the items back to us the way we agreed. We will refund you as soon as they reach us.\n\n{{seller_note}}',
      'View my orders',
    ),
    return_rejected: callback(
      'return_rejected',
      'About your return for {{order_number}}',
      'We could not accept this return',
      'Hi {{name}}, we are sorry, but we cannot accept the return for order {{order_number}}.\n\n{{seller_note}}\n\nIf you have questions, just reply to this email.',
      'View my orders',
    ),
    return_received: callback(
      'return_received',
      'We received your return for {{order_number}}',
      'Return received',
      'Hi {{name}}, your return for order {{order_number}} has reached us. Your refund of {{refund}} is on its way to you.\n\n{{seller_note}}',
      'Shop again',
    ),
    product_available: callback(
      'product_available',
      '{{product_name}} is now available',
      'It is here!',
      'Good news! {{product_name}} is now on sale at {{store_name}}. You asked us to tell you when it launches.',
      'View product',
    ),
    product_restocked: callback(
      'product_restocked',
      '{{product_name}} is back in stock',
      'Back in stock',
      '{{product_name}} is back in stock at {{store_name}}. You asked us to tell you. Popular items sell out fast, so do not wait too long.',
      'View product',
    ),
    product_price_announced: callback(
      'product_price_announced',
      'The price of {{product_name}} is announced',
      'The price is announced',
      'The price of {{product_name}} is {{product_price}}. It is not on sale yet. We will email you again when it launches.',
      'View product',
    ),
    status_delivered: callback(
      'status_delivered',
      'Order {{order_number}} was delivered',
      'Delivered. Enjoy!',
      'Hi {{name}}, your order {{order_number}} has been delivered. We hope you love it.\n\nThanks for shopping with {{store_name}}.',
      'Shop again',
    ),
    status_cancelled: callback(
      'status_cancelled',
      'Order {{order_number}} was cancelled',
      'Your order was cancelled',
      'Hi {{name}}, your order {{order_number}} has been cancelled. If you did not ask for this, please reply to this email or contact us.',
      'Continue shopping',
    ),
    appointment_booked: callback(
      'appointment_booked',
      'Your appointment on {{appointment_date}} is booked',
      'You are booked in',
      'Hi {{name}}, we have your appointment for {{service_name}} with {{provider_name}} on {{appointment_date}} at {{appointment_time}}. Your booking number is {{order_number}}.\n\n{{place_note}}',
      'Manage my appointment',
    ),
    appointment_rescheduled: callback(
      'appointment_rescheduled',
      'Your appointment moved to {{appointment_date}}',
      'Your appointment has a new time',
      'Hi {{name}}, your appointment for {{service_name}} with {{provider_name}} is now on {{appointment_date}} at {{appointment_time}}. Booking number {{order_number}}.\n\n{{place_note}}',
      'Manage my appointment',
    ),
    appointment_cancelled: callback(
      'appointment_cancelled',
      'Your appointment on {{appointment_date}} was cancelled',
      'Your appointment was cancelled',
      'Hi {{name}}, your appointment for {{service_name}} with {{provider_name}} on {{appointment_date}} at {{appointment_time}} has been cancelled.\n\n{{cancel_note}}\n\nYou are welcome to book another time whenever you like.',
      'Book again',
    ),
    appointment_reminder: callback(
      'appointment_reminder',
      'Reminder: {{service_name}} on {{appointment_date}} at {{appointment_time}}',
      'See you soon',
      'Hi {{name}}, a reminder of your appointment for {{service_name}} with {{provider_name}} on {{appointment_date}} at {{appointment_time}}.\n\n{{place_note}}\n\nIf you cannot make it, please cancel or change the time so someone else can have it.',
      'Manage my appointment',
    ),
  },
};
