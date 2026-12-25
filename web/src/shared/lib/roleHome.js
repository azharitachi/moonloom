// Which part of the site each kind of sign-in belongs to, and where to send someone after they sign in.
// Staff areas are one per role. A saved "next" address (set when the previous person's session ended on that screen)
// is only followed when THIS person may open it; otherwise they go to their own home. Without this, a cashier signing in
// on a machine a warehouse worker just left was sent to /warehouse, refused there, and bounced back to the login page.
const HOME = {
  admin: '/admin',
  staff: '/admin', // the owner's team: the same admin, with only what they were allowed
  branch: '/branch',
  warehouse: '/warehouse',
  cashier: '/pos',
  pharmacist: '/pharmacist',
};
export const homeFor = (role) => HOME[role] || '/shopper';

// Every area that only one role may open.
const AREAS = [
  ['/admin', ['admin', 'staff']],
  ['/branch', ['branch']],
  ['/warehouse', ['warehouse']],
  ['/pos', ['cashier']],
  ['/pharmacist', ['pharmacist']],
];
const inside = (path, base) => path === base || path.startsWith(`${base}/`);

// The roles an address is reserved for, or null when anyone may open it.
export const areaRoles = (path) => AREAS.find(([base]) => inside(path, base))?.[1] || null;

// Where to go after signing in. `next` comes from the address bar, so it is untrusted: only paths on this site count.
export function afterLogin(user, next) {
  const own = homeFor(user?.role);
  if (
    typeof next !== 'string' ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\')
  )
    return own;
  const path = next.split(/[?#]/)[0];
  if (path === '/login' || path === '/admin/login') return own;
  const owners = areaRoles(path);
  if (owners) return owners.includes(user?.role) ? next : own; // a staff screen: only for its own role
  if (path === '/shopper' || path.startsWith('/shopper/') || path === '/account') return next; // any signed-in person
  return user?.role === 'customer' || !user?.role ? next : own; // shop pages (checkout, wishlist...) are for shoppers; staff go home
}

// For the staff screens: where a visitor who may not be here should go (null when they may stay).
// Signed out -> the login page, remembering this screen; signed in as another role -> their own home, not the login page.
export function staffRedirect(user, role, area) {
  if (!user) return `/login?next=${encodeURIComponent(area)}`;
  return user.role === role ? null : homeFor(user.role);
}
