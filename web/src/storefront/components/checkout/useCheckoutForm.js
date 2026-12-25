import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { postForm } from '../../../shared/lib/postForm.js';
import { accountApi } from '../../api/accountApi.js';
import { ordersApi } from '../../../shared/api/ordersApi.js';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useSettings } from '../../../shared/hooks/useSettings.js';
import { getFulfilment, useFulfilment } from '../../lib/fulfilmentStore.js';

const EMPTY = {
  name: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  notes: '',
  paymentMethod: 'cod',
  createAccount: false,
  password: '',
  saveAddress: true,
  whatsappUpdates: false, // "Send me order updates on WhatsApp": the shopper must tick it
};

// Holds checkout state and sends the order (guest / logged-in / new account).
export function useCheckoutForm() {
  const { user, setSession } = useAuth();
  const cart = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { turnstileSiteKey, branches: branchMode, slotsLive: slotsOn } = useSettings();
  const fulfil = useFulfilment();
  const [branchList, setBranchList] = useState([]);
  const [captcha, setCaptcha] = useState(''); // Cloudflare Turnstile token (only when enabled)
  const [captchaKey, setCaptchaKey] = useState(0);
  const [addresses, setAddresses] = useState(null); // logged in: saved addresses (null = still loading)
  const [rxState, setRxState] = useState({ required: false, refs: [] }); // prescription-only items in the cart
  const [slot, setSlot] = useState(null); // the chosen delivery or pickup time { day, start } (stores with time slots)
  const [slotRequired, setSlotRequired] = useState(true);
  const [points, setPoints] = useState(''); // loyalty points the shopper wants to use
  const [addressId, setAddressId] = useState('new'); // id of the chosen saved address, or 'new' = type one in

  useEffect(() => {
    if (user)
      setForm((previousForm) => ({
        ...previousForm,
        name: previousForm.name || user.name,
        email: previousForm.email || user.email,
        phone: previousForm.phone || user.phone || '',
      }));
  }, [user]);

  // Logged-in shoppers: the preferred saved address is chosen for them and no form is shown.
  useEffect(() => {
    if (!user) {
      setAddresses(null);
      setAddressId('new');
      return;
    }
    accountApi
      .get()
      .then(({ addresses: list, prefs }) => {
        setAddresses(list);
        const value = list.find((item) => item.is_default) || list[0];
        if (value) setAddressId(value.id);
        setForm((previousForm) => ({
          ...previousForm,
          ...(value
            ? { name: value.name, phone: value.phone, address: value.address, city: value.city }
            : {}),
          paymentMethod: prefs.payment || previousForm.paymentMethod,
        }));
      })
      .catch(() => setAddresses([]));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickAddress = (id) => {
    setAddressId(id);
    const value = (addresses || []).find((address) => address.id === id);
    setForm((previousForm) =>
      value
        ? {
            ...previousForm,
            name: value.name,
            phone: value.phone,
            address: value.address,
            city: value.city,
          }
        : { ...previousForm, name: user.name, phone: user.phone || '', address: '', city: '' },
    );
  };

  const set = (patch) => setForm((previousForm) => ({ ...previousForm, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (turnstileSiteKey && !captcha) {
      setError('Please complete the security check below.');
      return;
    }
    const pickup = branchMode && fulfil.method === 'pickup';
    if (branchMode && !fulfil.ready) {
      setError(
        pickup
          ? 'Choose the branch where you will pick up your order.'
          : 'We need your location to find the nearest branch. Use your location or drop a pin on the map.',
      );
      return;
    }
    if (slotsOn && slotRequired && !slot) {
      setError(`Choose a ${pickup ? 'pickup' : 'delivery'} time.`);
      document
        .getElementById('slot-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (rxState.required && !rxState.refs.length) {
      setError('Upload your prescription (or choose a saved one) to continue.');
      document
        .getElementById('rx-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const branch = pickup
      ? branchList.find((currentBranch) => currentBranch.id === fulfil.branchId)
      : null;
    setSubmitting(true);
    try {
      const res = await ordersApi.place({
        customer: { name: form.name, email: form.email, phone: form.phone },
        shipping:
          pickup && branch
            ? {
                address: `Pickup: ${branch.name}, ${branch.address}`,
                city: branch.city || form.city || '-',
                notes: form.notes,
              }
            : { address: form.address, city: form.city, notes: form.notes },
        fulfilment: branchMode
          ? {
              method: fulfil.method,
              ...(pickup
                ? { branchId: fulfil.branchId }
                : { lat: getFulfilment().lat, lng: getFulfilment().lng }),
            }
          : undefined,
        slot: slotsOn && slot ? slot : undefined,
        paymentMethod: form.paymentMethod,
        whatsappUpdates: form.whatsappUpdates || undefined,
        items: cart.items.map((item) => ({ variantId: item.variantId, qty: item.qty })),
        couponCode: cart.code || undefined,
        account: user ? undefined : { create: form.createAccount, password: form.password },
        saveAddress: user ? !pickup && addressId === 'new' && form.saveAddress : undefined,
        points: Number(points) > 0 ? Number(points) : undefined,
        turnstileToken: captcha || undefined,
        prescriptions: rxState.required ? rxState.refs : undefined,
      });
      if (res.token) setSession(res.token, res.user); // account was created at checkout
      cart.clear();
      navigate(`/order/${res.order.order_number}`, {
        state: { order: res.order, accountCreated: !!res.token, payment: res.payment },
      });
      // paying online: the order page stays behind us, so "back" from the payment page lands on it
      if (res.payment?.form) {
        // JazzCash sends the shopper back to a fresh page load: remember whose order this is so the page can show it again
        try {
          sessionStorage.setItem(
            'last-online-order',
            JSON.stringify({ number: res.order.order_number, phone: res.order.phone }),
          );
        } catch {
          // private mode: the page then asks for the phone on the Track page instead
        }
        postForm(res.payment.form);
      }
    } catch (err) {
      setError(err.message);
      setCaptchaKey((previousCaptchaKey) => previousCaptchaKey + 1); // the check can only be used once
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  return {
    form,
    set,
    submit,
    submitting,
    error,
    user,
    setCaptcha,
    captchaKey,
    addresses,
    addressId,
    pickAddress,
    points,
    setPoints,
    branchMode,
    pickup: !!branchMode && fulfil.method === 'pickup',
    setBranchList,
    setRxState,
    slotsOn: !!slotsOn,
    slot,
    setSlot,
    setSlotRequired: (rules) => setSlotRequired(rules.required),
  };
}
